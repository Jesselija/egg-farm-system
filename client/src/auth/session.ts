import {
  ApiError,
  NetworkError,
  http,
  onSessionExpired,
  refreshAccessToken,
  setAccessToken,
} from '../api/client';
import { clearFarmData, db, deleteMeta, getDeviceId, getMeta, setMeta } from '../db/db';
import type { CurrentUser, Farm } from '../db/types';
import { setLanguage } from '../i18n';
import { createStore, useStore } from '../lib/store';

/**
 * The login session. After one online login the user's profile is kept on the
 * phone, so the app opens straight to Home even with no internet (API design 2.3).
 */

export interface StoredUser extends CurrentUser {
  farmId: string;
}

export type SessionState =
  | { status: 'loading' }
  | { status: 'needsSetup' }
  | { status: 'loggedOut'; message?: string }
  | { status: 'loggedIn'; user: StoredUser };

export const session = createStore<SessionState>({ status: 'loading' });

export function useSession(): SessionState {
  return useStore(session);
}

/** The logged-in user; only call from screens shown after login. */
export function useCurrentUser(): StoredUser {
  const state = useSession();
  if (state.status !== 'loggedIn') throw new Error('Not logged in');
  return state.user;
}

interface LoginAnswer {
  accessToken: string;
  user: CurrentUser;
  farm: Farm;
}

/** Listeners told after every login (the sync engine starts a sync). */
const loginListeners = new Set<() => void>();
export function onLogin(listener: () => void): () => void {
  loginListeners.add(listener);
  return () => loginListeners.delete(listener);
}

async function storeLogin(answer: LoginAnswer): Promise<void> {
  const stored: StoredUser = { ...answer.user, farmId: answer.farm.id };
  setAccessToken(answer.accessToken);
  await setMeta('user', stored);
  await setMeta('lastUser', { id: stored.id, fullName: stored.fullName });
  await db.farms.put(answer.farm);
  setLanguage(stored.language);
  session.set({ status: 'loggedIn', user: stored });
  for (const listener of loginListeners) listener();
}

/**
 * Before keeping a new login: if a different person used this phone, their data is
 * removed — unless they still have unsent entries, which must never be lost (NFR-6).
 * Returns the name of that person when the new login has to be refused.
 */
async function prepareForUser(userId: string): Promise<string | null> {
  const last = await getMeta<{ id: string; fullName: string }>('lastUser');
  if (!last || last.id === userId) return null;
  if ((await db.outbox.count()) > 0) return last.fullName;
  await clearFarmData();
  return null;
}

export class OtherUserPendingError extends Error {
  constructor(readonly previousUserName: string) {
    super('Another user has unsent entries on this phone');
    this.name = 'OtherUserPendingError';
  }
}

async function finishLogin(answer: LoginAnswer): Promise<void> {
  const blockedBy = await prepareForUser(answer.user.id);
  if (blockedBy) {
    setAccessToken(answer.accessToken);
    await http.post('/auth/logout').catch(() => undefined);
    setAccessToken(null);
    throw new OtherUserPendingError(blockedBy);
  }
  await storeLogin(answer);
}

export async function login(phone: string, pin: string): Promise<void> {
  const answer = await http.post<LoginAnswer>(
    '/auth/login',
    { phone, pin, deviceId: await getDeviceId() },
    { auth: false },
  );
  await finishLogin(answer);
}

export async function setupFarm(input: {
  farmName: string;
  fullName: string;
  phone: string;
  pin: string;
}): Promise<void> {
  const answer = await http.post<LoginAnswer>(
    '/setup',
    {
      farm: { name: input.farmName },
      owner: { fullName: input.fullName, phone: input.phone, pin: input.pin },
      deviceId: await getDeviceId(),
    },
    { auth: false },
  );
  await finishLogin(answer);
}

export async function changePin(currentPin: string, newPin: string): Promise<void> {
  await http.post('/auth/change-pin', { currentPin, newPin });
  const state = session.get();
  if (state.status !== 'loggedIn') return;
  const user = { ...state.user, mustChangePin: false };
  await setMeta('user', user);
  session.set({ status: 'loggedIn', user });
}

/** Updates the stored profile from the server (role or name may have changed). */
async function refreshProfile(): Promise<void> {
  const me = await http.get<{ user: CurrentUser; farm: Farm }>('/auth/me');
  const user: StoredUser = { ...me.user, farmId: me.farm.id };
  await setMeta('user', user);
  await db.farms.put(me.farm);
  if (session.get().status === 'loggedIn') session.set({ status: 'loggedIn', user });
}

/**
 * Logs out. Unsent entries would be lost, so the caller must pass `discardUnsent`
 * after asking the user. Needs internet, so this phone's login is really ended on
 * the server.
 */
export async function logout(options: { discardUnsent?: boolean } = {}): Promise<void> {
  const unsent = await db.outbox.count();
  if (unsent > 0 && !options.discardUnsent) {
    throw new Error('Unsent entries — ask before logging out');
  }
  await http.post('/auth/logout', undefined, { auth: false });
  if (unsent > 0) await db.outbox.clear();
  setAccessToken(null);
  await deleteMeta('user');
  session.set({ status: 'loggedOut' });
}

/** Asks the server whether the farm still needs its first-time setup. */
async function checkSetup(): Promise<SessionState> {
  try {
    const { needsSetup } = await http.get<{ needsSetup: boolean }>('/setup/status', {
      auth: false,
    });
    return needsSetup ? { status: 'needsSetup' } : { status: 'loggedOut' };
  } catch {
    return { status: 'loggedOut' };
  }
}

/**
 * Asks again whether the farm needs setup. Called by the login screen, because when
 * the app opened the server may have been asleep or the phone offline.
 */
export async function recheckSetup(): Promise<void> {
  if (session.get().status !== 'loggedOut') return;
  const state = await checkSetup();
  if (state.status === 'needsSetup' && session.get().status === 'loggedOut') session.set(state);
}

/**
 * Starts the session when the app opens. With a stored profile the app opens
 * straight away (offline-first); the token and profile are refreshed in the
 * background when there is internet.
 */
export async function initSession(): Promise<void> {
  onSessionExpired(() => {
    // Keep the outbox: entries are sent after the next login (API design 2.3).
    void deleteMeta('user');
    setAccessToken(null);
    session.set({ status: 'loggedOut', message: 'errors.sessionExpired' });
  });

  const stored = await getMeta<StoredUser>('user');
  if (!stored) {
    session.set(await checkSetup());
    return;
  }
  setLanguage(stored.language);
  session.set({ status: 'loggedIn', user: stored });
  try {
    if (await refreshAccessToken()) await refreshProfile();
  } catch (error) {
    // Offline or server asleep: keep working from the phone's data.
    if (!(error instanceof NetworkError) && !(error instanceof ApiError)) throw error;
  }
}
