import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, NetworkError, http, setAccessToken } from '../api/client';
import { db, getMeta, setMeta } from '../db/db';
import { queueCreate } from '../sync/outbox';
import {
  OtherUserPendingError,
  initSession,
  login,
  logout,
  recheckSetup,
  session,
  type StoredUser,
} from './session';

const farm = {
  id: 'farm-1',
  name: 'Mukasa Farm',
  currency: 'UGX',
  eggsPerTray: 30,
  timezone: 'Africa/Kampala',
  defaultLanguage: 'en',
  feedTrackingEnabled: false,
};

function userAnswer(id: string, fullName: string) {
  return {
    accessToken: `token-${id}`,
    user: {
      id,
      fullName,
      phone: '+256772123456',
      role: 'WORKER',
      isActive: true,
      mustChangePin: false,
      language: 'en',
      lastLoginAt: null,
    },
    farm,
  };
}

type Reply = { status: number; body?: unknown; html?: string } | Error;

/** A fake server: `routes` maps "METHOD /path" to replies, used in order. */
function serve(routes: Record<string, Reply[]>) {
  const calls: Array<{ key: string; auth: string | null; body: unknown }> = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const key = `${init?.method ?? 'GET'} ${url.replace('/api/v1', '')}`;
      const headers = (init?.headers ?? {}) as Record<string, string>;
      calls.push({
        key,
        auth: headers.Authorization ?? null,
        body: init?.body ? JSON.parse(init.body as string) : undefined,
      });
      const reply = routes[key]?.shift();
      if (!reply) throw new Error(`Unexpected request ${key}`);
      if (reply instanceof Error) throw reply;
      if (reply.status === 204) return new Response(null, { status: 204 });
      if (reply.html) return new Response(reply.html, { status: reply.status });
      return Response.json(reply.body ?? {}, { status: reply.status });
    }),
  );
  return calls;
}

const ok = (data: unknown): Reply => ({ status: 200, body: { data } });
const fail = (status: number, code: string): Reply => ({
  status,
  body: { error: { code, message: code } },
});

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
  session.set({ status: 'loading' });
  setAccessToken(null);
});

afterEach(() => {
  vi.unstubAllGlobals();
  setAccessToken(null);
});

describe('login and staying logged in (FR-1.2, FR-1.3)', () => {
  it('logs in and keeps the profile on the phone', async () => {
    serve({ 'POST /auth/login': [ok(userAnswer('u1', 'Grace Nakato'))] });
    await login('+256772123456', '2580');
    expect(session.get()).toMatchObject({
      status: 'loggedIn',
      user: { id: 'u1', farmId: 'farm-1' },
    });
    expect(await getMeta<StoredUser>('user')).toMatchObject({ fullName: 'Grace Nakato' });
    expect(await db.farms.get('farm-1')).toMatchObject({ name: 'Mukasa Farm' });
  });

  it('opens straight to Home with no internet after one login', async () => {
    await setMeta('user', { ...userAnswer('u1', 'Grace Nakato').user, farmId: 'farm-1' });
    serve({ 'POST /auth/refresh': [new TypeError('Failed to fetch')] });
    await initSession();
    expect(session.get()).toMatchObject({ status: 'loggedIn', user: { id: 'u1' } });
  });

  it('asks to log in again when the 30-day login has ended, keeping unsent entries', async () => {
    await setMeta('user', { ...userAnswer('u1', 'Grace Nakato').user, farmId: 'farm-1' });
    await queueCreate(
      'mortality_logs',
      {
        id: 'm1',
        flockId: 'f1',
        logDate: '2026-12-10',
        count: 2,
        type: 'DEATH',
        cause: 'HEAT',
        notes: null,
      },
      'u1',
    );
    serve({ 'POST /auth/refresh': [fail(401, 'UNAUTHENTICATED')] });
    await initSession();
    expect(session.get()).toEqual({ status: 'loggedOut', message: 'errors.sessionExpired' });
    expect(await db.outbox.count()).toBe(1);
  });

  it('offers setup on a new server, and checks again later if the server was asleep', async () => {
    serve({
      'GET /setup/status': [new TypeError('Failed to fetch'), ok({ needsSetup: true })],
    });
    await initSession();
    expect(session.get().status).toBe('loggedOut');
    await recheckSetup();
    expect(session.get().status).toBe('needsSetup');
  });
});

describe('sharing a phone (NFR-6)', () => {
  it('clears the last person’s data when someone else logs in', async () => {
    serve({
      'POST /auth/login': [
        ok(userAnswer('u1', 'Grace Nakato')),
        ok(userAnswer('u2', 'Sarah Achieng')),
      ],
    });
    await login('+256772123456', '2580');
    await db.houses.put({
      id: 'h1',
      name: 'House 1',
      capacity: null,
      notes: null,
      createdAt: '',
      updatedAt: '',
      deletedAt: null,
    });
    await login('+256701234567', '3691');
    expect(await db.houses.count()).toBe(0);
    expect(session.get()).toMatchObject({ user: { id: 'u2' } });
  });

  it('refuses another person’s login while unsent entries are waiting', async () => {
    serve({
      'POST /auth/login': [
        ok(userAnswer('u1', 'Grace Nakato')),
        ok(userAnswer('u2', 'Sarah Achieng')),
      ],
      'POST /auth/logout': [{ status: 204 }],
    });
    await login('+256772123456', '2580');
    await queueCreate(
      'mortality_logs',
      {
        id: 'm1',
        flockId: 'f1',
        logDate: '2026-12-10',
        count: 2,
        type: 'DEATH',
        cause: 'HEAT',
        notes: null,
      },
      'u1',
    );
    const second = login('+256701234567', '3691');
    await expect(second).rejects.toBeInstanceOf(OtherUserPendingError);
    await expect(second).rejects.toMatchObject({ previousUserName: 'Grace Nakato' });
    expect(await db.outbox.count()).toBe(1);
    expect(session.get()).toMatchObject({ user: { id: 'u1' } });
  });

  it('will not log out over unsent entries unless told to discard them', async () => {
    serve({
      'POST /auth/login': [ok(userAnswer('u1', 'Grace Nakato'))],
      'POST /auth/logout': [{ status: 204 }],
    });
    await login('+256772123456', '2580');
    await queueCreate(
      'mortality_logs',
      {
        id: 'm1',
        flockId: 'f1',
        logDate: '2026-12-10',
        count: 2,
        type: 'DEATH',
        cause: 'HEAT',
        notes: null,
      },
      'u1',
    );
    await expect(logout()).rejects.toThrow(/Unsent/);
    expect(session.get().status).toBe('loggedIn');
    await logout({ discardUnsent: true });
    expect(session.get().status).toBe('loggedOut');
    expect(await db.outbox.count()).toBe(0);
    expect(await getMeta('user')).toBeUndefined();
  });
});

describe('talking to the server', () => {
  it('gets a new access token once when it expires, then repeats the request', async () => {
    setAccessToken('old');
    const calls = serve({
      'GET /flocks': [fail(401, 'UNAUTHENTICATED'), ok([{ id: 'f1' }])],
      'POST /auth/refresh': [ok({ accessToken: 'new' })],
    });
    expect(await http.get('/flocks')).toEqual([{ id: 'f1' }]);
    expect(calls.map((c) => `${c.key} ${c.auth}`)).toEqual([
      'GET /flocks Bearer old',
      'POST /auth/refresh null',
      'GET /flocks Bearer new',
    ]);
  });

  it('shares one refresh between requests made at the same time', async () => {
    const calls = serve({
      'POST /auth/refresh': [ok({ accessToken: 'new' })],
      'GET /flocks': [ok([])],
      'GET /houses': [ok([])],
    });
    await Promise.all([http.get('/flocks'), http.get('/houses')]);
    expect(calls.filter((c) => c.key === 'POST /auth/refresh')).toHaveLength(1);
  });

  it('reports no internet and a sleeping server as network problems', async () => {
    setAccessToken('t');
    serve({
      'GET /flocks': [
        new TypeError('Failed to fetch'),
        { status: 503, html: '<html>Waking up…</html>' },
      ],
    });
    await expect(http.get('/flocks')).rejects.toBeInstanceOf(NetworkError);
    await expect(http.get('/flocks')).rejects.toBeInstanceOf(NetworkError);
  });

  it('passes on the server’s error code and message', async () => {
    setAccessToken('t');
    serve({ 'POST /houses': [fail(409, 'ALREADY_EXISTS')] });
    const error = await http.post('/houses', { name: 'House 1' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 409, code: 'ALREADY_EXISTS' });
  });
});
