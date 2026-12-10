import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAccessToken } from '../api/client';
import { session, type StoredUser } from '../auth/session';
import type { FarmUser } from '../data/users';
import { db } from '../db/db';
import { isWeakPin } from '../lib/validation';
import { FarmSettingsScreen } from './FarmSettingsScreen';
import { FeedTypesScreen } from './FeedTypesScreen';
import { AddUserScreen, UserDetailScreen, UsersScreen } from './UsersScreen';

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
const manager: StoredUser = {
  ...owner,
  id: 'manager-1',
  fullName: 'Peter Okello',
  role: 'MANAGER',
};

const worker: FarmUser = {
  id: 'worker-1',
  fullName: 'Grace Nakato',
  phone: '+256772123456',
  role: 'WORKER',
  isActive: true,
  mustChangePin: false,
  language: 'en',
  lastLoginAt: null,
  lastSyncedAt: '2026-12-10T06:30:00.000Z',
  createdAt: '2026-12-01T08:00:00.000Z',
};

type Request = { method: string; url: string; body: Record<string, unknown> };

/** A fake server answering each request with `answer(request)`. */
function serve(answer: (request: Request) => unknown) {
  const requests: Request[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const request = {
        method: init?.method ?? 'GET',
        url,
        body: init?.body ? JSON.parse(init.body as string) : {},
      };
      requests.push(request);
      if (url.includes('/sync/')) {
        return Response.json({ data: { changes: {}, nextSince: 0, hasMore: false, results: [] } });
      }
      return Response.json({ data: answer(request) });
    }),
  );
  return requests;
}

function renderRoutes(path: string, routes: Array<{ path: string; element: ReactNode }>) {
  const router = createMemoryRouter([...routes, { path: '/', element: <p>Home screen</p> }], {
    initialEntries: ['/', path],
    initialIndex: 1,
  });
  render(<RouterProvider router={router} />);
  return router;
}

const userRoutes = [
  { path: '/users', element: <UsersScreen /> },
  { path: '/users/new', element: <AddUserScreen /> },
  { path: '/users/:id', element: <UserDetailScreen /> },
];

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
  session.set({ status: 'loggedIn', user: owner });
  setAccessToken('test-token');
  await db.farms.put({
    id: 'farm-1',
    name: 'Mukasa Farm',
    currency: 'UGX',
    eggsPerTray: 30,
    timezone: 'Africa/Kampala',
    defaultLanguage: 'en',
    feedTrackingEnabled: false,
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setAccessToken(null);
});

describe('users', () => {
  it('lists users with role and last sync', async () => {
    serve(() => [worker]);
    renderRoutes('/users', userRoutes);
    expect(await screen.findByText('Grace Nakato')).toBeTruthy();
    expect(screen.getByText('Worker')).toBeTruthy();
    expect(screen.getByText(/Last synced/)).toBeTruthy();
  });

  it('adds a worker with a generated PIN and shows it to tell them', async () => {
    const requests = serve(() => ({ ...worker, id: 'worker-2' }));
    const user = userEvent.setup();
    renderRoutes('/users/new', userRoutes);
    await user.type(screen.getByLabelText('Full name'), 'Sarah Achieng');
    await user.type(screen.getByLabelText('Phone number'), '0701234567');
    await user.click(screen.getByRole('radio', { name: 'Worker' }));
    await user.click(screen.getByRole('button', { name: 'Generate' }));
    const pin = (screen.getByLabelText('Temporary PIN') as HTMLInputElement).value;
    expect(pin).toMatch(/^\d{4}$/);
    expect(isWeakPin(pin)).toBe(false);

    await user.click(screen.getByRole('button', { name: 'Add user' }));
    expect(await screen.findByText('Tell Sarah Achieng this PIN:')).toBeTruthy();
    expect(screen.getByText(pin)).toBeTruthy();
    expect(requests[0]).toMatchObject({
      method: 'POST',
      url: '/api/v1/users',
      body: {
        fullName: 'Sarah Achieng',
        phone: '+256701234567',
        role: 'WORKER',
        temporaryPin: pin,
      },
    });
  });

  it('refuses an easy temporary PIN', async () => {
    const requests = serve(() => ({}));
    const user = userEvent.setup();
    renderRoutes('/users/new', userRoutes);
    await user.type(screen.getByLabelText('Full name'), 'Sarah Achieng');
    await user.type(screen.getByLabelText('Phone number'), '0701234567');
    await user.click(screen.getByRole('radio', { name: 'Worker' }));
    await user.type(screen.getByLabelText('Temporary PIN'), '1234');
    await user.click(screen.getByRole('button', { name: 'Add user' }));
    expect(screen.getByText('That PIN is too easy to guess. Tap Generate.')).toBeTruthy();
    expect(requests).toHaveLength(0);
  });

  it('lets managers add workers only', async () => {
    session.set({ status: 'loggedIn', user: manager });
    serve(() => ({}));
    renderRoutes('/users/new', userRoutes);
    expect(await screen.findByText(/You can add workers/)).toBeTruthy();
    expect(screen.queryByRole('radio', { name: 'Manager' })).toBeNull();
  });

  it('resets a forgotten PIN', async () => {
    const requests = serve(({ url }) => (url.includes('reset-pin') ? { ok: true } : [worker]));
    const user = userEvent.setup();
    renderRoutes('/users/worker-1', userRoutes);
    await user.click(await screen.findByRole('button', { name: 'Reset PIN' }));
    const sheet = screen.getByRole('dialog');
    await user.click(within(sheet).getByRole('button', { name: 'Generate' }));
    const pin = (within(sheet).getByLabelText('Temporary PIN') as HTMLInputElement).value;
    await user.click(within(sheet).getByRole('button', { name: 'Reset PIN' }));
    expect(await within(sheet).findByText('Tell Grace Nakato this PIN:')).toBeTruthy();
    expect(requests.find((r) => r.url.includes('reset-pin'))).toMatchObject({
      method: 'POST',
      url: '/api/v1/users/worker-1/reset-pin',
      body: { temporaryPin: pin },
    });
  });

  it('deactivates a user after confirming', async () => {
    const requests = serve(({ method }) => (method === 'PATCH' ? worker : [worker]));
    const user = userEvent.setup();
    renderRoutes('/users/worker-1', userRoutes);
    await user.click(await screen.findByRole('button', { name: 'Deactivate' }));
    const sheet = screen.getByRole('dialog');
    expect(within(sheet).getByText(/Everything they recorded stays/)).toBeTruthy();
    await user.click(within(sheet).getByRole('button', { name: 'Deactivate' }));
    await vi.waitFor(() =>
      expect(requests.find((r) => r.method === 'PATCH')).toMatchObject({
        url: '/api/v1/users/worker-1',
        body: { isActive: false },
      }),
    );
  });

  it('gives no buttons for your own account', async () => {
    serve(() => [{ ...worker, id: 'owner-1', fullName: 'Joseph Mukasa', role: 'OWNER' }]);
    renderRoutes('/users/owner-1', userRoutes);
    expect(await screen.findByText(/This is you/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Reset PIN' })).toBeNull();
  });

  it('sends workers away', async () => {
    session.set({ status: 'loggedIn', user: { ...owner, role: 'WORKER' } });
    serve(() => []);
    renderRoutes('/users', userRoutes);
    expect(await screen.findByText('Home screen')).toBeTruthy();
  });
});

describe('farm settings and feed types', () => {
  it('turns feed tracking on and stores the new settings', async () => {
    const requests = serve(({ body }) => ({
      id: 'farm-1',
      name: 'Mukasa Farm',
      currency: 'UGX',
      eggsPerTray: 30,
      timezone: 'Africa/Kampala',
      defaultLanguage: 'en',
      feedTrackingEnabled: false,
      ...body,
    }));
    const user = userEvent.setup();
    renderRoutes('/settings', [{ path: '/settings', element: <FarmSettingsScreen /> }]);
    await user.click(await screen.findByRole('switch', { name: 'Feed tracking' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await vi.waitFor(async () =>
      expect((await db.farms.get('farm-1'))?.feedTrackingEnabled).toBe(true),
    );
    expect(requests[0]).toMatchObject({
      method: 'PATCH',
      url: '/api/v1/farm',
      body: { feedTrackingEnabled: true },
    });
  });

  it('is for the owner only', async () => {
    session.set({ status: 'loggedIn', user: manager });
    renderRoutes('/settings', [{ path: '/settings', element: <FarmSettingsScreen /> }]);
    expect(await screen.findByText('Home screen')).toBeTruthy();
  });

  it('adds a feed type', async () => {
    const requests = serve(({ body }) => ({
      id: body.id,
      name: body.name,
      isActive: true,
      createdAt: '',
      updatedAt: '',
    }));
    const user = userEvent.setup();
    renderRoutes('/feed-types', [{ path: '/feed-types', element: <FeedTypesScreen /> }]);
    expect(await screen.findByText(/Feed tracking is off/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Add feed type' }));
    await user.type(screen.getByLabelText('Feed name'), 'Layers mash');
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Layers mash')).toBeTruthy();
    expect(requests[0]).toMatchObject({
      method: 'POST',
      url: '/api/v1/feed-types',
      body: { name: 'Layers mash' },
    });
  });
});
