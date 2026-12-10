import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAccessToken } from '../api/client';
import { session, type StoredUser } from '../auth/session';
import { loadFlocks } from '../data/flocks';
import { loadToday, nextSession } from '../data/today';
import { db } from '../db/db';
import type { EggCollection, Flock, MortalityLog } from '../db/types';
import { SETTLE_MS, pruneOldRecords, syncNow } from './engine';
import { discardEntry, queueCreate, queueDelete, queueUpdate } from './outbox';

const TODAY = '2026-12-09';
const USER = 'user-1';

const worker: StoredUser = {
  id: USER,
  farmId: 'farm-1',
  fullName: 'Grace Nakato',
  phone: '+256772123456',
  role: 'WORKER',
  isActive: true,
  mustChangePin: false,
  language: 'en',
  lastLoginAt: null,
};

function flock(overrides: Partial<Flock> = {}): Flock {
  return {
    id: 'flock-1',
    houseId: 'house-1',
    code: 'F-2026-01',
    breed: null,
    source: null,
    placementDate: '2026-08-01',
    ageAtPlacementWeeks: 18,
    initialCount: 1700,
    stage: 'LAYING',
    stageChangedAt: null,
    closedReason: null,
    notes: null,
    liveCount: 1690,
    ageWeeks: 36,
    withdrawalUntil: null,
    createdAt: '2026-08-01T08:00:00.000Z',
    updatedAt: '2026-08-01T08:00:00.000Z',
    deletedAt: null,
    ...overrides,
  };
}

function eggs(id: string, overrides: Partial<EggCollection> = {}) {
  return {
    id,
    flockId: 'flock-1',
    collectionDate: TODAY,
    session: 'MORNING' as const,
    healthyEggs: 1500,
    damagedEggs: 12,
    notes: null,
    ...overrides,
  };
}

function deaths(id: string, count: number, logDate = TODAY) {
  return {
    id,
    flockId: 'flock-1',
    logDate,
    count,
    type: 'DEATH' as const,
    cause: 'HEAT' as const,
    notes: null,
  };
}

/** A fake server: each call to fetch is answered by the next function in the list. */
function serve(...handlers: Array<(url: string, body: unknown) => unknown>) {
  const calls: Array<{ url: string; body: unknown }> = [];
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(init.body as string) : undefined;
    calls.push({ url, body });
    const handler = handlers.shift();
    if (!handler) throw new Error(`Unexpected request ${url}`);
    return new Response(JSON.stringify({ data: handler(url, body) }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  });
  vi.stubGlobal('fetch', fetchMock);
  return calls;
}

const emptyPull = () => ({
  changes: {},
  nextSince: 10,
  hasMore: false,
});

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
  session.set({ status: 'loggedIn', user: worker });
  setAccessToken('test-token');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  setAccessToken(null);
});

describe('outbox', () => {
  it('saves the record and queues it in one step', async () => {
    await queueCreate('egg_collections', eggs('e1'), USER);
    expect(await db.eggCollections.get('e1')).toMatchObject({ healthyEggs: 1500, createdBy: USER });
    const [entry] = await db.outbox.toArray();
    expect(entry).toMatchObject({
      entity: 'egg_collections',
      op: 'create',
      recordId: 'e1',
      status: 'pending',
    });
  });

  it('discarding a refused new record removes it from the phone', async () => {
    await queueCreate('egg_collections', eggs('e1'), USER);
    const [entry] = await db.outbox.toArray();
    await discardEntry(entry!.seq!);
    expect(await db.eggCollections.get('e1')).toBeUndefined();
    expect(await db.outbox.count()).toBe(0);
  });

  it('discarding a refused correction or delete puts the old copy back', async () => {
    await db.eggCollections.put({
      ...eggs('e1'),
      createdBy: USER,
      createdAt: '',
      updatedAt: '',
      deletedAt: null,
    });
    await queueUpdate('egg_collections', 'e1', { healthyEggs: 900 }, 'Miscounted', USER);
    expect((await db.eggCollections.get('e1'))?.healthyEggs).toBe(900);
    await queueDelete('egg_collections', 'e1', 'Entered twice', USER);
    expect(await db.eggCollections.get('e1')).toBeUndefined();

    const [update, remove] = await db.outbox.orderBy('seq').toArray();
    await discardEntry(remove!.seq!);
    expect((await db.eggCollections.get('e1'))?.healthyEggs).toBe(900);
    await discardEntry(update!.seq!);
    expect((await db.eggCollections.get('e1'))?.healthyEggs).toBe(1500);
  });
});

describe('sync engine', () => {
  it('sends waiting entries and stores the server copy', async () => {
    await queueCreate('egg_collections', eggs('e1'), USER);
    const calls = serve(
      (_url, body) => ({
        results: [
          {
            opId: (body as { changes: Array<{ opId: string }> }).changes[0]!.opId,
            status: 'applied',
            record: {
              ...eggs('e1'),
              createdBy: USER,
              createdAt: 'server',
              updatedAt: 'server',
              deletedAt: null,
            },
          },
        ],
        serverTime: new Date().toISOString(),
      }),
      emptyPull,
    );
    await syncNow();
    expect(calls.map((c) => c.url)).toEqual([
      '/api/v1/sync/push',
      '/api/v1/sync/pull?since=0&limit=500',
    ]);
    expect(await db.outbox.count()).toBe(0);
    expect((await db.eggCollections.get('e1'))?.createdAt).toBe('server');
    expect(await db.meta.get('lastPulledSeq')).toMatchObject({ value: 10 });
  });

  it('pulls again once the server has settled what was sent', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await queueCreate('egg_collections', eggs('e1'), USER);
    const calls = serve(
      (_url, body) => ({
        results: [
          {
            opId: (body as { changes: Array<{ opId: string }> }).changes[0]!.opId,
            status: 'applied',
          },
        ],
        serverTime: new Date().toISOString(),
      }),
      emptyPull,
      () => ({ changes: {}, nextSince: 11, hasMore: false }),
    );
    await syncNow();
    expect(calls).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(SETTLE_MS);
    await vi.waitFor(() => expect(calls).toHaveLength(3));
    expect(calls[2]!.url).toBe('/api/v1/sync/pull?since=10&limit=500');
  });

  it('does not pull again when nothing was sent', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const calls = serve(emptyPull);
    await syncNow();
    await vi.advanceTimersByTimeAsync(SETTLE_MS);
    expect(calls).toHaveLength(1);
  });

  it('keeps refused entries with the reason, for the Sync screen', async () => {
    await queueCreate('mortality_logs', deaths('m1', 5000), USER);
    serve(
      (_url, body) => ({
        results: [
          {
            opId: (body as { changes: Array<{ opId: string }> }).changes[0]!.opId,
            status: 'rejected',
            error: { code: 'LIVE_COUNT_EXCEEDED', message: 'Too many birds' },
          },
        ],
        serverTime: '',
      }),
      emptyPull,
    );
    await syncNow();
    const [entry] = await db.outbox.toArray();
    expect(entry).toMatchObject({ status: 'rejected', error: { code: 'LIVE_COUNT_EXCEEDED' } });
  });

  it('on a clash, shows the entry the server kept instead of ours', async () => {
    await queueCreate('egg_collections', eggs('mine'), USER);
    const theirs = {
      ...eggs('theirs', { healthyEggs: 1400 }),
      createdBy: 'user-2',
      createdAt: '',
      updatedAt: '',
      deletedAt: null,
    };
    serve(
      (_url, body) => ({
        results: [
          {
            opId: (body as { changes: Array<{ opId: string }> }).changes[0]!.opId,
            status: 'conflict',
            conflictId: 'c1',
            existingRecord: theirs,
          },
        ],
        serverTime: '',
      }),
      emptyPull,
    );
    await syncNow();
    expect(await db.eggCollections.get('mine')).toBeUndefined();
    expect((await db.eggCollections.get('theirs'))?.healthyEggs).toBe(1400);
    expect(await db.outbox.count()).toBe(0);
  });

  it('pull stores changes, removes deleted rows and leaves unsent changes alone', async () => {
    await db.eggCollections.put({
      ...eggs('gone'),
      createdBy: USER,
      createdAt: '',
      updatedAt: '',
      deletedAt: null,
    });
    await queueCreate(
      'egg_collections',
      eggs('local', { session: 'EVENING', healthyEggs: 1 }),
      USER,
    );
    serve(
      // The local entry is refused, so it stays on the phone with its own values.
      (_url, body) => ({
        results: [
          {
            opId: (body as { changes: Array<{ opId: string }> }).changes[0]!.opId,
            status: 'rejected',
            error: { code: 'DATE_OUT_OF_RANGE', message: 'Too old' },
          },
        ],
        serverTime: '',
      }),
      () => ({
        changes: {
          flocks: [flock()],
          eggCollections: [
            { ...eggs('gone'), deletedAt: '2026-12-09T10:00:00.000Z' },
            { ...eggs('local', { healthyEggs: 999 }) },
          ],
        },
        nextSince: 5,
        hasMore: true,
      }),
      () => ({ changes: {}, nextSince: 6, hasMore: false }),
    );
    await syncNow();
    expect(await db.flocks.get('flock-1')).toBeDefined();
    expect(await db.eggCollections.get('gone')).toBeUndefined();
    expect((await db.eggCollections.get('local'))?.healthyEggs).toBe(1);
    expect(await db.meta.get('lastPulledSeq')).toMatchObject({ value: 6 });
  });

  it('stops after a partial push and keeps the unanswered entries', async () => {
    await queueCreate('egg_collections', eggs('e1'), USER);
    const calls = serve(() => ({ results: [], serverTime: '' }));
    await syncNow();
    expect(calls).toHaveLength(1);
    expect(await db.outbox.where('status').equals('pending').count()).toBe(1);
  });

  it('does nothing while logged out', async () => {
    session.set({ status: 'loggedOut' });
    const calls = serve();
    await syncNow();
    expect(calls).toHaveLength(0);
  });
});

describe('records kept on the phone', () => {
  it('removes daily records older than the role keeps, except unsent ones', async () => {
    const old = { createdBy: USER, createdAt: '', updatedAt: '', deletedAt: null };
    await db.mortalityLogs.bulkPut([
      { ...deaths('recent', 1, '2026-12-05'), ...old },
      { ...deaths('old', 1, '2026-11-20'), ...old },
    ]);
    await queueCreate('mortality_logs', deaths('old-unsent', 1, '2026-11-20'), USER);
    await pruneOldRecords('WORKER', TODAY);
    const ids = (await db.mortalityLogs.toArray()).map((row: MortalityLog) => row.id).sort();
    expect(ids).toEqual(['old-unsent', 'recent']);
  });
});

describe('flocks and today on the phone', () => {
  it('lowers the live count for deaths not yet accepted by the server', async () => {
    await db.flocks.put(flock());
    await db.houses.put({
      id: 'house-1',
      name: 'House A',
      capacity: null,
      notes: null,
      createdAt: '',
      updatedAt: '',
      deletedAt: null,
    });
    await queueCreate('mortality_logs', deaths('m1', 4), USER);
    const [view] = await loadFlocks(TODAY);
    expect(view).toMatchObject({ liveCount: 1686, houseName: 'House A', ageWeeks: 36 });
  });

  it('shows a withdrawal date from a treatment entered on this phone', async () => {
    await db.flocks.put(flock());
    await db.healthLogs.put({
      id: 'h1',
      flockId: 'flock-1',
      logDate: TODAY,
      type: 'TREATMENT',
      product: 'Amprolium',
      dose: null,
      method: 'DRINKING_WATER',
      withdrawalUntil: '2026-12-14',
      notes: null,
      createdBy: USER,
      createdAt: '',
      updatedAt: '',
      deletedAt: null,
    });
    const [view] = await loadFlocks(TODAY);
    expect(view?.withdrawalUntil).toBe('2026-12-14');
    const [later] = await loadFlocks('2026-12-20');
    expect(later?.withdrawalUntil).toBeNull();
  });

  it('offers the collection that is still missing', async () => {
    await db.flocks.put(flock());
    await queueCreate('egg_collections', eggs('e1'), USER);
    const today = await loadToday(TODAY);
    const laying = await loadFlocks(TODAY);
    expect(today.healthyEggs).toBe(1500);
    expect(nextSession(today, laying, 'MORNING')).toBe('EVENING');
    expect(nextSession(today, laying, 'EVENING')).toBe('EVENING');
    await queueCreate('egg_collections', eggs('e2', { session: 'EVENING' }), USER);
    expect(nextSession(await loadToday(TODAY), laying, 'EVENING')).toBeNull();
  });
});
