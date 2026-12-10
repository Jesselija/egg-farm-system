import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAccessToken } from '../api/client';
import { session, type StoredUser } from '../auth/session';
import { db } from '../db/db';
import type { EggCollection, Flock, SyncConflict } from '../db/types';
import { todayInFarmTz } from '../lib/dates';
import { ConflictReviewScreen } from './ConflictsScreen';
import { CorrectRecordScreen } from './CorrectRecordScreen';
import { FlockDetailScreen } from './FlockDetailScreen';
import { FlockFormScreen } from './FlockFormScreen';
import { RecordDetailScreen } from './RecordDetailScreen';

const TODAY = todayInFarmTz();

const manager: StoredUser = {
  id: 'manager-1',
  farmId: 'farm-1',
  fullName: 'Peter Okello',
  phone: '+256772000111',
  role: 'MANAGER',
  isActive: true,
  mustChangePin: false,
  language: 'en',
  lastLoginAt: null,
};

const flock: Flock = {
  id: 'flock-1',
  houseId: 'house-1',
  code: 'Layers 2026-A',
  breed: 'Lohmann Brown',
  source: null,
  placementDate: '2026-06-01',
  ageAtPlacementWeeks: 18,
  initialCount: 1750,
  stage: 'REARING',
  stageChangedAt: null,
  closedReason: null,
  notes: null,
  liveCount: 1700,
  ageWeeks: 45,
  withdrawalUntil: null,
  createdAt: '2026-06-01T08:00:00.000Z',
  updatedAt: '2026-06-01T08:00:00.000Z',
  deletedAt: null,
};

const eggs: EggCollection = {
  id: 'egg-1',
  flockId: 'flock-1',
  collectionDate: TODAY,
  session: 'MORNING',
  healthyEggs: 1574,
  damagedEggs: 9,
  notes: null,
  createdBy: 'worker-1',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  deletedAt: null,
};

/** A fake server answering each request with `answer(url, body)`. */
function serve(answer: (url: string, body: Record<string, unknown>) => unknown) {
  const requests: Array<{ url: string; body: Record<string, unknown> }> = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(init.body as string) : {};
      requests.push({ url, body });
      if (url.includes('/sync/pull')) {
        return Response.json({ data: { changes: {}, nextSince: 0, hasMore: false } });
      }
      return Response.json({ data: answer(url, body) });
    }),
  );
  return requests;
}

function renderRoutes(path: string, routes: Array<{ path: string; element: ReactNode }>) {
  const router = createMemoryRouter(
    [
      ...routes,
      { path: '/', element: <p>Home screen</p> },
      { path: '/sync', element: <p>Sync</p> },
    ],
    { initialEntries: ['/', path], initialIndex: 1 },
  );
  render(<RouterProvider router={router} />);
  return router;
}

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
  session.set({ status: 'loggedIn', user: manager });
  setAccessToken('test-token');
  await db.farms.put({
    id: 'farm-1',
    name: 'Test Farm',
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
  await db.flocks.put(flock);
  await db.users.put({
    id: 'worker-1',
    fullName: 'Sarah Achieng',
    role: 'WORKER',
    isActive: true,
    updatedAt: '',
    deletedAt: null,
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setAccessToken(null);
});

describe('record detail and corrections', () => {
  const detailRoutes = [
    { path: '/records/:entity/:id', element: <RecordDetailScreen /> },
    { path: '/records/:entity/:id/correct', element: <CorrectRecordScreen /> },
  ];

  it('shows who recorded it and the correction history', async () => {
    await db.eggCollections.put(eggs);
    await db.recordCorrections.put({
      id: 'c1',
      entity: 'egg_collections',
      recordId: 'egg-1',
      action: 'UPDATE',
      oldValues: { healthyEggs: 1544 },
      newValues: { healthyEggs: 1574 },
      reason: 'Worker miscounted one tray',
      createdBy: 'manager-1',
      createdByName: 'Peter Okello',
      createdAt: new Date().toISOString(),
    });
    renderRoutes('/records/egg_collections/egg-1', detailRoutes);
    expect(await screen.findByText(/Recorded by Sarah Achieng/)).toBeTruthy();
    expect(screen.getByText(/Corrected by Peter Okello/)).toBeTruthy();
    expect(screen.getByText('Healthy: 1,544 → 1,574')).toBeTruthy();
    expect(screen.getByText('“Worker miscounted one tray”')).toBeTruthy();
  });

  it('corrects an entry with a reason, queued for the server', async () => {
    await db.eggCollections.put(eggs);
    const user = userEvent.setup();
    renderRoutes('/records/egg_collections/egg-1', detailRoutes);
    await user.click(await screen.findByRole('button', { name: '✎ Correct' }));

    const trays = await screen.findByLabelText('Healthy — trays');
    await user.clear(trays);
    await user.type(trays, '53');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText('Give a reason of at least 5 letters.')).toBeTruthy();

    await user.type(screen.getByLabelText('Reason'), 'Worker miscounted one tray');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText(/Recorded by/);

    expect((await db.eggCollections.get('egg-1'))?.healthyEggs).toBe(1604);
    const [entry] = await db.outbox.toArray();
    expect(entry).toMatchObject({
      op: 'update',
      recordId: 'egg-1',
      record: { id: 'egg-1', healthyEggs: 1604 },
      reason: 'Worker miscounted one tray',
    });
  });

  it('deletes an entry only with a reason', async () => {
    await db.eggCollections.put(eggs);
    const user = userEvent.setup();
    renderRoutes('/records/egg_collections/egg-1', detailRoutes);
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    const sheet = await screen.findByRole('dialog');
    await user.click(within(sheet).getByRole('button', { name: 'Delete' }));
    expect(within(sheet).getByText('Give a reason of at least 5 letters.')).toBeTruthy();
    await user.type(within(sheet).getByLabelText('Reason'), 'Entered twice by mistake');
    await user.click(within(sheet).getByRole('button', { name: 'Delete' }));
    await screen.findByText('Home screen');
    expect(await db.eggCollections.get('egg-1')).toBeUndefined();
    expect(await db.outbox.toArray()).toEqual([
      expect.objectContaining({ op: 'delete', reason: 'Entered twice by mistake' }),
    ]);
  });

  it('shows workers the record but no buttons or history', async () => {
    session.set({ status: 'loggedIn', user: { ...manager, id: 'worker-1', role: 'WORKER' } });
    await db.eggCollections.put(eggs);
    renderRoutes('/records/egg_collections/egg-1', detailRoutes);
    await screen.findByText(/Recorded by/);
    expect(screen.queryByRole('button', { name: '✎ Correct' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
  });

  it('sends workers away from the correction screen', async () => {
    session.set({ status: 'loggedIn', user: { ...manager, id: 'worker-1', role: 'WORKER' } });
    await db.eggCollections.put(eggs);
    renderRoutes('/records/egg_collections/egg-1/correct', detailRoutes);
    expect(await screen.findByText('Home screen')).toBeTruthy();
  });
});

describe('flocks', () => {
  it('adds a flock through the server and opens it', async () => {
    const requests = serve((_url, body) => ({ ...flock, ...body, liveCount: body.initialCount }));
    const user = userEvent.setup();
    renderRoutes('/flocks/new', [
      { path: '/flocks/new', element: <FlockFormScreen /> },
      { path: '/flocks/:id', element: <FlockDetailScreen /> },
    ]);
    await user.type(await screen.findByLabelText('Batch name'), 'Chicks 2026-12');
    await user.type(screen.getByLabelText('Number of birds'), '2000');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('2,000')).toBeTruthy();
    expect(requests[0]).toMatchObject({
      url: '/api/v1/flocks',
      body: { code: 'Chicks 2026-12', houseId: 'house-1', initialCount: 2000, stage: 'REARING' },
    });
    expect(await db.flocks.count()).toBe(2);
  });

  it('moves a rearing flock to laying', async () => {
    const requests = serve(() => ({ ...flock, stage: 'LAYING' }));
    const user = userEvent.setup();
    renderRoutes('/flocks/flock-1', [{ path: '/flocks/:id', element: <FlockDetailScreen /> }]);
    await user.click(await screen.findByRole('button', { name: 'Change stage' }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Move to Laying' }),
    );
    await vi.waitFor(async () => expect((await db.flocks.get('flock-1'))?.stage).toBe('LAYING'));
    expect(requests[0]).toMatchObject({
      url: '/api/v1/flocks/flock-1/stage',
      body: { stage: 'LAYING' },
    });
  });
});

describe('conflicts', () => {
  const conflict: SyncConflict = {
    id: 'conflict-1',
    entity: 'egg_collections',
    reason: 'DUPLICATE_SESSION',
    status: 'PENDING',
    existingRecord: { ...eggs, createdByName: 'Sarah Achieng' },
    incoming: {
      id: 'egg-2',
      flockId: 'flock-1',
      collectionDate: TODAY,
      session: 'MORNING',
      healthyEggs: 1590,
      damagedEggs: 6,
      createdBy: 'manager-1',
      createdByName: 'Peter Okello',
    },
    resolvedBy: null,
    resolvedByName: null,
    resolvedAt: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  it('needs a reason to use the later entry, then resolves it', async () => {
    await db.syncConflicts.put(conflict);
    const requests = serve(() => ({ ...conflict, status: 'REPLACED' }));
    const user = userEvent.setup();
    renderRoutes('/conflicts/conflict-1', [
      { path: '/conflicts/:id', element: <ConflictReviewScreen /> },
      { path: '/conflicts', element: <p>Conflict list</p> },
    ]);
    expect(await screen.findByText(/SAVED FIRST · Sarah Achieng/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Use later' }));
    expect(screen.getByText('Give a reason of at least 5 letters.')).toBeTruthy();

    await user.type(screen.getByLabelText(/Reason/), 'Manager counted again');
    await user.click(screen.getByRole('button', { name: 'Use later' }));
    await screen.findByText('Conflict list');
    expect(requests[0]).toMatchObject({
      url: '/api/v1/sync/conflicts/conflict-1/resolve',
      body: { resolution: 'REPLACE', reason: 'Manager counted again' },
    });
    expect((await db.syncConflicts.get('conflict-1'))?.status).toBe('REPLACED');
  });
});
