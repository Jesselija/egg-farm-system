import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAccessToken } from '../api/client';
import { session, type StoredUser } from '../auth/session';
import { db } from '../db/db';
import type { Flock } from '../db/types';
import { queueCreate } from '../sync/outbox';
import { syncStatus } from '../sync/status';
import { HomeScreen } from './HomeScreen';
import { ChangePinScreen } from './ChangePinScreen';
import { LoginScreen } from './LoginScreen';
import { SetupScreen } from './SetupScreen';
import { SyncScreen } from './SyncScreen';

const owner: StoredUser = {
  id: 'owner-1',
  farmId: 'farm-1',
  fullName: 'Joseph Mukasa',
  phone: '+256772000001',
  role: 'OWNER',
  isActive: true,
  mustChangePin: false,
  language: 'en',
  lastLoginAt: null,
};
const worker: StoredUser = { ...owner, id: 'worker-1', fullName: 'Grace Nakato', role: 'WORKER' };

function flock(overrides: Partial<Flock>): Flock {
  return {
    id: 'flock-1',
    houseId: 'house-1',
    code: 'Layers 2026-A',
    breed: null,
    source: null,
    placementDate: '2026-06-01',
    ageAtPlacementWeeks: 18,
    initialCount: 1750,
    stage: 'LAYING',
    stageChangedAt: null,
    closedReason: null,
    notes: null,
    liveCount: 1700,
    ageWeeks: 45,
    withdrawalUntil: null,
    createdAt: '2026-06-01T08:00:00.000Z',
    updatedAt: '2026-06-01T08:00:00.000Z',
    deletedAt: null,
    ...overrides,
  };
}

type Reply = { status: number; body: unknown };

/** A fake server: each request to a path gets the next reply in its list. */
function serve(routes: Record<string, Reply[]>) {
  const calls: Array<{ path: string; body: unknown }> = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const path = url.replace('/api/v1', '');
      calls.push({ path, body: init?.body ? JSON.parse(init.body as string) : undefined });
      const reply = routes[path]?.shift() ?? { status: 200, body: { data: {} } };
      return Response.json(reply.body, { status: reply.status });
    }),
  );
  return calls;
}

function renderAt(path: string, routes: Array<{ path: string; element: ReactNode }>) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return router;
}

async function tapKeys(user: ReturnType<typeof userEvent.setup>, keys: string) {
  for (const key of keys) await user.click(screen.getByRole('button', { name: key }));
}

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
  setAccessToken(null);
  await db.farms.put({
    id: 'farm-1',
    name: 'Mukasa Farm',
    currency: 'UGX',
    eggsPerTray: 30,
    timezone: 'Africa/Kampala',
    defaultLanguage: 'en',
    feedTrackingEnabled: false,
  });
  await db.houses.put({
    id: 'house-1',
    name: 'House 1',
    capacity: null,
    notes: null,
    createdAt: '',
    updatedAt: '',
    deletedAt: null,
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('login screen (FR-1.2, FR-1.7)', () => {
  const loginRoutes = [{ path: '/login', element: <LoginScreen /> }];
  const error = (status: number, code: string): Reply => ({
    status,
    body: { error: { code, message: code } },
  });

  beforeEach(() => session.set({ status: 'loggedOut' }));

  it('logs in when the 4th PIN digit is tapped', async () => {
    const calls = serve({
      '/setup/status': [{ status: 200, body: { data: { needsSetup: false } } }],
      '/auth/login': [
        {
          status: 200,
          body: {
            data: {
              accessToken: 't',
              user: { ...worker, farmId: undefined },
              farm: { id: 'farm-1', name: 'Mukasa Farm', eggsPerTray: 30 },
            },
          },
        },
      ],
    });
    const user = userEvent.setup();
    renderAt('/login', loginRoutes);
    await user.type(screen.getByLabelText('Phone number'), '0772123456');
    await tapKeys(user, '2580');
    await vi.waitFor(() => expect(session.get().status).toBe('loggedIn'));
    expect(calls.find((c) => c.path === '/auth/login')?.body).toMatchObject({
      phone: '+256772123456',
      pin: '2580',
    });
  });

  it('says when the PIN is wrong, and when there were too many tries', async () => {
    serve({
      '/setup/status': [{ status: 200, body: { data: { needsSetup: false } } }],
      '/auth/login': [error(401, 'INVALID_CREDENTIALS'), error(429, 'TOO_MANY_ATTEMPTS')],
    });
    const user = userEvent.setup();
    renderAt('/login', loginRoutes);
    await user.type(screen.getByLabelText('Phone number'), '0772123456');
    await tapKeys(user, '1357');
    expect(await screen.findByText('Phone number or PIN is wrong.')).toBeTruthy();
    await tapKeys(user, '1357');
    expect(await screen.findByText('Too many tries. Try again in a few minutes.')).toBeTruthy();
    expect(session.get().status).toBe('loggedOut');
  });

  it('explains that the first login needs internet', async () => {
    serve({});
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const user = userEvent.setup();
    renderAt('/login', loginRoutes);
    await user.type(screen.getByLabelText('Phone number'), '0772123456');
    await tapKeys(user, '2580');
    expect(await screen.findByText('Logging in the first time needs internet.')).toBeTruthy();
  });
});

describe('home screen', () => {
  const homeRoutes = [
    { path: '/', element: <HomeScreen /> },
    { path: '*', element: <p>Other screen</p> },
  ];

  it('gives workers their big buttons', async () => {
    session.set({ status: 'loggedIn', user: worker });
    await db.flocks.put(flock({}));
    renderAt('/', homeRoutes);
    expect(await screen.findByRole('button', { name: /Record deaths/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Report a problem/ })).toBeTruthy();
    expect(screen.getByText(/^Good (morning|afternoon|evening), Grace$/)).toBeTruthy();
  });

  it('shows managers what needs attention (FR-3.5, FR-6.3, FR-8.7)', async () => {
    session.set({ status: 'loggedIn', user: owner });
    await db.flocks.bulkPut([
      flock({ id: 'flock-1', withdrawalUntil: '2026-12-20' }),
      flock({
        id: 'chicks',
        code: 'Chicks 2026-08',
        stage: 'REARING',
        placementDate: '2026-07-01',
        ageAtPlacementWeeks: 1,
        ageWeeks: 24,
      }),
    ]);
    await db.syncConflicts.put({
      id: 'c1',
      entity: 'egg_collections',
      reason: 'DUPLICATE_SESSION',
      status: 'PENDING',
      existingRecord: null,
      incoming: {
        id: 'e2',
        flockId: 'flock-1',
        collectionDate: '2026-12-10',
        session: 'MORNING',
        healthyEggs: 1,
        damagedEggs: 0,
        createdBy: 'worker-1',
        createdByName: 'Grace Nakato',
      },
      resolvedBy: null,
      resolvedByName: null,
      resolvedAt: null,
      createdAt: '',
      updatedAt: '',
    });
    renderAt('/', homeRoutes);
    const ready = await screen.findByText(/Chicks 2026-08 is \d+ weeks — move to Laying\?/);
    expect(ready.closest('a')?.getAttribute('href')).toBe('/flocks/chicks');
    expect(
      screen
        .getByText(/conflict/i)
        .closest('a')
        ?.getAttribute('href'),
    ).toBe('/conflicts');
    expect(screen.getByText(/Layers 2026-A: no egg sales until/)).toBeTruthy();
  });

  it('starts a new farm with a button to add the first flock', async () => {
    session.set({ status: 'loggedIn', user: owner });
    const user = userEvent.setup();
    renderAt('/', homeRoutes);
    await user.click(await screen.findByRole('button', { name: 'Add flock' }));
    expect(await screen.findByText('Other screen')).toBeTruthy();
  });
});

describe('sync screen (FR-8.5)', () => {
  it('explains why entries are still waiting when the server cannot be reached', async () => {
    session.set({ status: 'loggedIn', user: worker });
    syncStatus.set((s) => ({ ...s, online: true, syncing: false, lastError: 'network' }));
    renderAt('/sync', [{ path: '/sync', element: <SyncScreen /> }]);
    expect(
      await screen.findByText('The server could not be reached. It will try again soon.'),
    ).toBeTruthy();
    syncStatus.set((s) => ({ ...s, lastError: null }));
  });

  it('lists what is waiting and lets a refused entry be discarded', async () => {
    session.set({ status: 'loggedIn', user: worker });
    await queueCreate(
      'mortality_logs',
      {
        id: 'm1',
        flockId: 'flock-1',
        logDate: '2026-12-10',
        count: 5000,
        type: 'DEATH',
        cause: 'HEAT',
        notes: null,
      },
      'worker-1',
    );
    const [entry] = await db.outbox.toArray();
    await db.outbox.update(entry!.seq!, {
      status: 'rejected',
      error: { code: 'LIVE_COUNT_EXCEEDED', message: 'Only 1,700 birds are alive in this flock.' },
    });
    const user = userEvent.setup();
    renderAt('/sync', [{ path: '/sync', element: <SyncScreen /> }]);
    expect(await screen.findByText('Only 1,700 birds are alive in this flock.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Discard' }));
    await user.click(screen.getByRole('button', { name: 'OK, discard' }));
    expect(await screen.findByText('Everything on this phone has been sent.')).toBeTruthy();
    expect(await db.mortalityLogs.get('m1')).toBeUndefined();
  });
});

describe('first-time setup (FR-1.1)', () => {
  it('creates the farm and owner in 3 steps, refusing an easy PIN', async () => {
    session.set({ status: 'needsSetup' });
    const calls = serve({
      '/setup': [
        {
          status: 201,
          body: {
            data: {
              accessToken: 't',
              user: { ...owner, farmId: undefined },
              farm: { id: 'farm-1', name: 'Mukasa Farm', eggsPerTray: 30 },
            },
          },
        },
      ],
    });
    const user = userEvent.setup();
    renderAt('/setup', [{ path: '/setup', element: <SetupScreen /> }]);
    await user.type(screen.getByLabelText('Farm name'), 'Mukasa Farm');
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await user.type(await screen.findByLabelText('Your full name'), 'Joseph Mukasa');
    await user.type(screen.getByLabelText('Your phone number'), '0772000001');
    await user.click(screen.getByRole('button', { name: 'Next' }));

    await tapKeys(user, '1234');
    expect(await screen.findByText('This PIN is too easy to guess. Choose another.')).toBeTruthy();
    await tapKeys(user, '2580');
    expect(await screen.findByText('Enter the same PIN again')).toBeTruthy();
    await tapKeys(user, '2580');
    await vi.waitFor(() => expect(session.get().status).toBe('loggedIn'));
    expect(calls.find((c) => c.path === '/setup')?.body).toMatchObject({
      farm: { name: 'Mukasa Farm' },
      owner: { fullName: 'Joseph Mukasa', phone: '+256772000001', pin: '2580' },
    });
  });
});

describe('changing a temporary PIN (FR-1.5)', () => {
  const pinRoutes = [
    { path: '/change-pin', element: <ChangePinScreen /> },
    { path: '/', element: <p>Home screen</p> },
  ];

  it('asks for the current PIN, then the new one twice, then goes Home', async () => {
    session.set({ status: 'loggedIn', user: { ...worker, mustChangePin: true } });
    setAccessToken('t');
    const calls = serve({ '/auth/change-pin': [{ status: 200, body: { data: { ok: true } } }] });
    const user = userEvent.setup();
    renderAt('/change-pin', pinRoutes);
    expect(screen.getByText('Choose your own PIN before you start.')).toBeTruthy();
    await tapKeys(user, '8698');
    await tapKeys(user, '3691');
    await tapKeys(user, '3692');
    expect(
      await screen.findByText('The two PINs are not the same. Choose your PIN again.'),
    ).toBeTruthy();
    await tapKeys(user, '3691');
    await tapKeys(user, '3691');
    expect(await screen.findByText('Home screen')).toBeTruthy();
    expect(calls.find((c) => c.path === '/auth/change-pin')?.body).toEqual({
      currentPin: '8698',
      newPin: '3691',
    });
    expect(session.get()).toMatchObject({ user: { mustChangePin: false } });
  });

  it('starts again when the current PIN was wrong', async () => {
    session.set({ status: 'loggedIn', user: { ...worker, mustChangePin: true } });
    setAccessToken('t');
    serve({
      '/auth/change-pin': [
        { status: 401, body: { error: { code: 'INVALID_CREDENTIALS', message: 'Wrong PIN' } } },
      ],
    });
    const user = userEvent.setup();
    renderAt('/change-pin', pinRoutes);
    await tapKeys(user, '1357');
    await tapKeys(user, '3691');
    await tapKeys(user, '3691');
    expect(await screen.findByText('The current PIN is wrong.')).toBeTruthy();
    expect(screen.getByText('Enter your current PIN')).toBeTruthy();
  });
});
