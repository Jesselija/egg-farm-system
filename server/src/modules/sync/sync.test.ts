import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../../core/db.js';
import { env } from '../../core/env.js';
import { day, eggBody, makeFlock, makeHouse } from '../../test/fixtures.js';
import { as, farmWithTeam, resetDb } from '../../test/helpers.js';

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

/** A farm with a team and one laying flock. */
async function syncFarm() {
  const team = await farmWithTeam();
  const houseId = await makeHouse(team.owner.token);
  const flock = await makeFlock(team.owner.token, { houseId, initialCount: 100 });
  return { team, houseId, flock };
}

let opCounter = 0;
function change(
  entity: string,
  op: 'create' | 'update' | 'delete',
  record: Record<string, unknown>,
  reason?: string,
) {
  opCounter += 1;
  return { opId: `op-${opCounter}`, entity, op, record, ...(reason ? { reason } : {}) };
}

function push(token: string, changes: object[], deviceId: string = randomUUID()) {
  return as(token).post('/api/v1/sync/push').send({ deviceId, changes });
}

describe('sync push', () => {
  it('saves new records and treats a resend as a duplicate', async () => {
    const { team, flock } = await syncFarm();
    const egg = eggBody(flock.id);
    const first = await push(team.worker.token, [change('egg_collections', 'create', egg)]);
    expect(first.status).toBe(200);
    expect(first.body.data.results).toEqual([
      expect.objectContaining({
        status: 'applied',
        record: expect.objectContaining({ id: egg.id }),
      }),
    ]);
    expect(first.body.data.serverTime).toEqual(expect.any(String));

    const again = await push(team.worker.token, [change('egg_collections', 'create', egg)]);
    expect(again.body.data.results[0].status).toBe('duplicate');
    expect(await prisma.eggCollection.count()).toBe(1);
  });

  it('processes every change on its own: one bad entry never blocks the others', async () => {
    const { team, flock } = await syncFarm();
    const changes = [
      change('egg_collections', 'create', eggBody(flock.id)),
      change(
        'egg_collections',
        'create',
        eggBody(flock.id, { session: 'EVENING', healthyEggs: -1 }),
      ),
      change('mortality_logs', 'create', {
        id: randomUUID(),
        flockId: flock.id,
        logDate: day(0),
        count: 500,
        type: 'DEATH',
        cause: 'HEAT',
      }),
      change('health_logs', 'create', {
        id: randomUUID(),
        flockId: flock.id,
        logDate: day(0),
        type: 'OBSERVATION',
        notes: 'Birds look healthy today',
      }),
    ];
    const res = await push(team.worker.token, changes);
    const results = res.body.data.results;
    expect(results.map((r: { opId: string }) => r.opId)).toEqual(changes.map((c) => c.opId));
    expect(results.map((r: { status: string }) => r.status)).toEqual([
      'applied',
      'rejected',
      'rejected',
      'applied',
    ]);
    expect(results[1].error.code).toBe('VALIDATION_FAILED');
    expect(results[2].error.code).toBe('LIVE_COUNT_EXCEEDED');
  });

  it('applies the same rules as the normal routes (feed switch, worker health types)', async () => {
    const { team, flock } = await syncFarm();
    const res = await push(team.worker.token, [
      change('feed_logs', 'create', {
        id: randomUUID(),
        flockId: flock.id,
        feedTypeId: randomUUID(),
        logDate: day(0),
        quantityKg: 10,
      }),
      change('health_logs', 'create', {
        id: randomUUID(),
        flockId: flock.id,
        logDate: day(0),
        type: 'TREATMENT',
        product: 'Medicine',
      }),
    ]);
    expect(res.body.data.results.map((r: { error: { code: string } }) => r.error.code)).toEqual([
      'FEED_TRACKING_DISABLED',
      'FORBIDDEN',
    ]);
  });

  it('turns a second entry for the same flock, date and session into a conflict', async () => {
    const { team, flock } = await syncFarm();
    const first = eggBody(flock.id, { healthyEggs: 1574 });
    await push(team.worker.token, [change('egg_collections', 'create', first)]);

    const second = eggBody(flock.id, { healthyEggs: 1590, damagedEggs: 6 });
    const res = await push(team.manager.token, [change('egg_collections', 'create', second)]);
    const [result] = res.body.data.results;
    expect(result.status).toBe('conflict');
    expect(result.conflictId).toEqual(expect.any(String));
    expect(result.existingRecord).toMatchObject({ id: first.id, healthyEggs: 1574 });

    const resend = await push(team.manager.token, [change('egg_collections', 'create', second)]);
    expect(resend.body.data.results[0]).toMatchObject({
      status: 'conflict',
      conflictId: result.conflictId,
    });
    expect(await prisma.syncConflict.count()).toBe(1);
    expect(await prisma.eggCollection.count()).toBe(1);
  });

  it('rejects updates and deletes from workers (entries are final)', async () => {
    const { team, flock } = await syncFarm();
    const egg = eggBody(flock.id);
    await push(team.worker.token, [change('egg_collections', 'create', egg)]);
    const res = await push(team.worker.token, [
      change('egg_collections', 'update', { id: egg.id, healthyEggs: 2000 }, 'Recounted it'),
      change('egg_collections', 'delete', { id: egg.id }, 'Wrong entry'),
    ]);
    for (const result of res.body.data.results) {
      expect(result.status).toBe('rejected');
      expect(result.error.code).toBe('FORBIDDEN');
    }
    expect(
      (await prisma.eggCollection.findUniqueOrThrow({ where: { id: egg.id } })).healthyEggs,
    ).toBe(1574);
  });

  it('lets a manager correct and delete offline, with a reason', async () => {
    const { team, flock } = await syncFarm();
    const egg = eggBody(flock.id);
    await push(team.worker.token, [change('egg_collections', 'create', egg)]);

    const res = await push(team.manager.token, [
      change('egg_collections', 'update', { id: egg.id, healthyEggs: 1604 }),
      change('egg_collections', 'update', { id: egg.id, healthyEggs: 1604 }, 'Miscounted a tray'),
      change('egg_collections', 'update', { id: 'not-an-id', healthyEggs: 1 }, 'Broken entry'),
    ]);
    const [noReason, ok, badId] = res.body.data.results;
    expect(noReason.error.code).toBe('REASON_REQUIRED');
    expect(ok).toMatchObject({ status: 'applied', record: { healthyEggs: 1604 } });
    expect(badId.error.code).toBe('VALIDATION_FAILED');
    expect(await prisma.recordCorrection.count()).toBe(1);

    const del = change('egg_collections', 'delete', { id: egg.id }, 'Entered on the wrong flock');
    expect((await push(team.manager.token, [del])).body.data.results[0].status).toBe('applied');
    const delAgain = await push(team.manager.token, [{ ...del, opId: 'op-resend' }]);
    expect(delAgain.body.data.results[0].status).toBe('duplicate');
  });

  it('corrects and deletes deaths, health and feed records the same way, keeping history', async () => {
    const { team, flock } = await syncFarm();
    await as(team.owner.token).patch('/api/v1/farm').send({ feedTrackingEnabled: true });
    const types = await as(team.owner.token).get('/api/v1/feed-types');
    const [chickMash, growersMash] = types.body.data as Array<{ id: string }>;

    const deathsId = randomUUID();
    const healthId = randomUUID();
    const feedId = randomUUID();
    const created = await push(team.worker.token, [
      change('mortality_logs', 'create', {
        id: deathsId,
        flockId: flock.id,
        logDate: day(0),
        count: 4,
        type: 'DEATH',
        cause: 'HEAT',
      }),
      change('health_logs', 'create', {
        id: healthId,
        flockId: flock.id,
        logDate: day(0),
        type: 'OBSERVATION',
        notes: 'Birds sneezing',
      }),
      change('feed_logs', 'create', {
        id: feedId,
        flockId: flock.id,
        feedTypeId: chickMash!.id,
        logDate: day(0),
        quantityKg: 12.5,
      }),
    ]);
    expect(created.body.data.results.map((r: { status: string }) => r.status)).toEqual([
      'applied',
      'applied',
      'applied',
    ]);

    // Corrections, shaped as the phone sends them: the id and only the changed fields.
    const corrected = await push(team.manager.token, [
      change(
        'mortality_logs',
        'update',
        { id: deathsId, count: 6, cause: 'DISEASE' },
        'Two more found',
      ),
      change(
        'health_logs',
        'update',
        { id: healthId, type: 'TREATMENT', product: 'Oxytetracycline', withdrawalUntil: day(5) },
        'Vet gave treatment',
      ),
      change(
        'feed_logs',
        'update',
        { id: feedId, feedTypeId: growersMash!.id, quantityKg: 13 },
        'Wrong bag',
      ),
    ]);
    const [deaths, health, feed] = corrected.body.data.results;
    expect(deaths).toMatchObject({ status: 'applied', record: { count: 6, cause: 'DISEASE' } });
    expect(health).toMatchObject({
      status: 'applied',
      record: { type: 'TREATMENT', product: 'Oxytetracycline' },
    });
    expect(feed).toMatchObject({ status: 'applied', record: { quantityKg: 13 } });

    // A correction above the live count is refused like on the normal route.
    const tooMany = await push(team.manager.token, [
      change('mortality_logs', 'update', { id: deathsId, count: 500 }, 'Typo test'),
    ]);
    expect(tooMany.body.data.results[0].status).toBe('rejected');

    const deleted = await push(team.manager.token, [
      change('mortality_logs', 'delete', { id: deathsId }, 'Entered on the wrong flock'),
      change('health_logs', 'delete', { id: healthId }, 'Entered twice by mistake'),
      change('feed_logs', 'delete', { id: feedId }, 'Entered twice by mistake'),
    ]);
    expect(deleted.body.data.results.map((r: { status: string }) => r.status)).toEqual([
      'applied',
      'applied',
      'applied',
    ]);

    // Every change is in the history with its reason, and the birds are back.
    const history = await prisma.recordCorrection.findMany({ orderBy: { createdAt: 'asc' } });
    expect(history.map((h) => `${h.entity}:${h.action}`)).toEqual([
      'mortality_logs:UPDATE',
      'health_logs:UPDATE',
      'feed_logs:UPDATE',
      'mortality_logs:DELETE',
      'health_logs:DELETE',
      'feed_logs:DELETE',
    ]);
    expect(history.every((h) => h.reason.length >= 5)).toBe(true);
    const flockNow = await as(team.manager.token).get(`/api/v1/flocks/${flock.id}`);
    expect(flockNow.body.data.liveCount).toBe(100);
    expect(await prisma.mortalityLog.count({ where: { deletedAt: null } })).toBe(0);
  });

  it('validates the request as a whole', async () => {
    const { team, flock } = await syncFarm();
    const one = change('egg_collections', 'create', eggBody(flock.id));
    expect((await push(team.worker.token, [])).status).toBe(400);
    expect((await push(team.worker.token, [one, one])).status).toBe(400);
    expect((await push(team.worker.token, [{ ...one, entity: 'users' }])).status).toBe(400);
    const tooMany = Array.from({ length: 101 }, () => change('egg_collections', 'create', {}));
    expect((await push(team.worker.token, tooMany)).status).toBe(400);
    expect(
      (
        await as(team.worker.token)
          .post('/api/v1/sync/push')
          .send({ deviceId: 'x', changes: [one] })
      ).status,
    ).toBe(400);
  });
});

describe('sync pull', () => {
  afterEach(() => {
    env.SYNC_SETTLE_SECONDS = 0;
  });

  it('sends everything on first sync and nothing new on the next one', async () => {
    const { team, flock } = await syncFarm();
    await push(team.worker.token, [change('egg_collections', 'create', eggBody(flock.id))]);

    const first = await as(team.manager.token).get('/api/v1/sync/pull?since=0');
    expect(first.status).toBe(200);
    const { changes, nextSince, hasMore } = first.body.data;
    expect(hasMore).toBe(false);
    expect(nextSince).toBeGreaterThan(0);
    expect(changes.farms).toHaveLength(1);
    expect(changes.users).toHaveLength(3);
    expect(changes.houses).toHaveLength(1);
    expect(changes.flocks).toHaveLength(1);
    expect(changes.feedTypes).toHaveLength(3);
    expect(changes.eggCollections).toHaveLength(1);
    expect(changes.flocks[0]).toMatchObject({ liveCount: 100, withdrawalUntil: null });

    const next = await as(team.manager.token).get(`/api/v1/sync/pull?since=${nextSince}`);
    const total = Object.values(next.body.data.changes as Record<string, unknown[]>).flat();
    expect(total).toHaveLength(0);
    expect(next.body.data.nextSince).toBe(nextSince);
  });

  it('sends the flock again with its new live count when deaths are recorded', async () => {
    const { team, flock } = await syncFarm();
    const first = await as(team.worker.token).get('/api/v1/sync/pull');
    await push(team.worker.token, [
      change('mortality_logs', 'create', {
        id: randomUUID(),
        flockId: flock.id,
        logDate: day(0),
        count: 4,
        type: 'DEATH',
        cause: 'HEAT',
      }),
    ]);
    const next = await as(team.worker.token).get(
      `/api/v1/sync/pull?since=${first.body.data.nextSince}`,
    );
    expect(next.body.data.changes.flocks).toEqual([
      expect.objectContaining({ id: flock.id, liveCount: 96 }),
    ]);
    expect(next.body.data.changes.mortalityLogs).toHaveLength(1);
  });

  it('never sends phone numbers or PIN hashes', async () => {
    const { team } = await syncFarm();
    const res = await as(team.worker.token).get('/api/v1/sync/pull');
    for (const user of res.body.data.changes.users) {
      expect(Object.keys(user).sort()).toEqual(
        ['deletedAt', 'fullName', 'id', 'isActive', 'role', 'updatedAt'].sort(),
      );
    }
  });

  it('pages through changes in order without missing or repeating any', async () => {
    const { team, flock } = await syncFarm();
    for (let i = 0; i < 4; i += 1) {
      await as(team.manager.token)
        .post('/api/v1/egg-collections')
        .send(eggBody(flock.id, { collectionDate: day(-i) }));
    }
    const all = await as(team.manager.token).get('/api/v1/sync/pull?since=0&limit=1000');
    const expected = Object.values(all.body.data.changes as Record<string, { id: string }[]>)
      .flat()
      .map((r) => r.id)
      .sort();

    const seen: string[] = [];
    let since = 0;
    let pages = 0;
    for (;;) {
      const res = await as(team.manager.token).get(`/api/v1/sync/pull?since=${since}&limit=3`);
      const rows = Object.values(res.body.data.changes as Record<string, { id: string }[]>).flat();
      expect(rows.length).toBeLessThanOrEqual(3);
      seen.push(...rows.map((r) => r.id));
      since = res.body.data.nextSince;
      pages += 1;
      if (!res.body.data.hasMore || pages > 20) break;
    }
    expect(seen.sort()).toEqual(expected);
    expect(new Set(seen).size).toBe(seen.length);
  });

  it('sends deleted rows so phones can remove them', async () => {
    const { team, flock } = await syncFarm();
    const egg = eggBody(flock.id);
    await push(team.worker.token, [change('egg_collections', 'create', egg)]);
    const first = await as(team.worker.token).get('/api/v1/sync/pull');
    await as(team.manager.token)
      .delete(`/api/v1/egg-collections/${egg.id}`)
      .send({ reason: 'Entered by mistake' });

    const res = await as(team.worker.token).get(
      `/api/v1/sync/pull?since=${first.body.data.nextSince}`,
    );
    expect(res.body.data.changes.eggCollections).toEqual([
      expect.objectContaining({ id: egg.id, deletedAt: expect.any(String) }),
    ]);
  });

  it('keeps the review data and older records off workers’ phones', async () => {
    const { team, flock } = await syncFarm();
    const egg = eggBody(flock.id);
    await push(team.worker.token, [change('egg_collections', 'create', egg)]);
    await as(team.manager.token)
      .patch(`/api/v1/egg-collections/${egg.id}`)
      .send({ healthyEggs: 1600, reason: 'Recounted trays' });
    await push(team.manager.token, [change('egg_collections', 'create', eggBody(flock.id))]);
    await as(team.manager.token)
      .post('/api/v1/egg-collections')
      .send(eggBody(flock.id, { collectionDate: day(-20) }));

    const worker = (await as(team.worker.token).get('/api/v1/sync/pull')).body.data.changes;
    expect(worker.syncConflicts).toHaveLength(0);
    expect(worker.recordCorrections).toHaveLength(0);
    expect(worker.eggCollections).toHaveLength(1);

    const manager = (await as(team.manager.token).get('/api/v1/sync/pull')).body.data.changes;
    expect(manager.syncConflicts).toHaveLength(1);
    expect(manager.recordCorrections).toHaveLength(1);
    expect(manager.recordCorrections[0].createdByName).toBe('Manager Person');
    expect(manager.eggCollections).toHaveLength(2);
  });

  it('holds back changes younger than the settle delay', async () => {
    const { team, flock } = await syncFarm();
    env.SYNC_SETTLE_SECONDS = 10;
    await push(team.worker.token, [change('egg_collections', 'create', eggBody(flock.id))]);
    const res = await as(team.manager.token).get('/api/v1/sync/pull');
    expect(res.body.data.changes.eggCollections).toHaveLength(0);
    expect(res.body.data.nextSince).toBe(0);
  });

  it('records when each phone last synced', async () => {
    const { team } = await syncFarm();
    const deviceId = randomUUID();
    await as(team.worker.token).get('/api/v1/sync/pull').set('X-Device-Id', deviceId);
    const cursor = await prisma.syncCursor.findFirstOrThrow({ where: { userId: team.worker.id } });
    expect(cursor.deviceId).toBe(deviceId);
    expect(Number(cursor.lastPulledSeq)).toBeGreaterThan(0);

    const users = await as(team.owner.token).get('/api/v1/users');
    const worker = users.body.data.find((u: { id: string }) => u.id === team.worker.id);
    expect(worker.lastSyncedAt).toEqual(expect.any(String));
  });
});

describe('sync conflicts', () => {
  async function farmWithConflict() {
    const setup = await syncFarm();
    const first = eggBody(setup.flock.id, { healthyEggs: 1574, damagedEggs: 9 });
    await push(setup.team.worker.token, [change('egg_collections', 'create', first)]);
    const second = eggBody(setup.flock.id, { healthyEggs: 1590, damagedEggs: 6 });
    const res = await push(setup.team.manager.token, [change('egg_collections', 'create', second)]);
    return { ...setup, first, second, conflictId: res.body.data.results[0].conflictId as string };
  }

  it('shows both versions to managers, with who entered each', async () => {
    const { team, first, second, conflictId } = await farmWithConflict();
    const res = await as(team.owner.token).get('/api/v1/sync/conflicts');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([
      expect.objectContaining({
        id: conflictId,
        entity: 'egg_collections',
        reason: 'DUPLICATE_SESSION',
        status: 'PENDING',
        existingRecord: expect.objectContaining({
          id: first.id,
          healthyEggs: 1574,
          createdByName: 'Worker Person',
        }),
        incoming: expect.objectContaining({
          id: second.id,
          healthyEggs: 1590,
          createdByName: 'Manager Person',
        }),
      }),
    ]);
    expect((await as(team.worker.token).get('/api/v1/sync/conflicts')).status).toBe(403);
  });

  it('keeps the existing record when asked', async () => {
    const { team, first, conflictId } = await farmWithConflict();
    const res = await as(team.manager.token)
      .post(`/api/v1/sync/conflicts/${conflictId}/resolve`)
      .send({ resolution: 'KEEP_EXISTING' });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      status: 'KEPT_EXISTING',
      resolvedBy: team.manager.id,
      resolvedByName: 'Manager Person',
    });
    expect(
      (await prisma.eggCollection.findUniqueOrThrow({ where: { id: first.id } })).healthyEggs,
    ).toBe(1574);
    const again = await as(team.manager.token)
      .post(`/api/v1/sync/conflicts/${conflictId}/resolve`)
      .send({ resolution: 'REPLACE', reason: 'Changed my mind' });
    expect(again.status).toBe(400);
    expect((await as(team.manager.token).get('/api/v1/sync/conflicts')).body.data).toHaveLength(0);
  });

  it('replaces the existing numbers with a reason and keeps the history', async () => {
    const { team, first, conflictId } = await farmWithConflict();
    const owner = as(team.owner.token);
    const noReason = await owner
      .post(`/api/v1/sync/conflicts/${conflictId}/resolve`)
      .send({ resolution: 'REPLACE' });
    expect(noReason.body.error.code).toBe('REASON_REQUIRED');
    expect(
      (await prisma.syncConflict.findUniqueOrThrow({ where: { id: conflictId } })).status,
    ).toBe('PENDING');

    const res = await owner
      .post(`/api/v1/sync/conflicts/${conflictId}/resolve`)
      .send({ resolution: 'REPLACE', reason: 'Manager recount is correct' });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('REPLACED');

    const saved = await prisma.eggCollection.findUniqueOrThrow({ where: { id: first.id } });
    expect(saved).toMatchObject({ healthyEggs: 1590, damagedEggs: 6, createdById: team.worker.id });
    expect(await prisma.recordCorrection.findFirstOrThrow()).toMatchObject({
      recordId: first.id,
      oldValues: { healthyEggs: 1574, damagedEggs: 9 },
      newValues: { healthyEggs: 1590, damagedEggs: 6 },
      reason: 'Manager recount is correct',
    });
  });

  it('cannot replace a record that was deleted meanwhile, and leaves the conflict open', async () => {
    const { team, first, conflictId } = await farmWithConflict();
    await prisma.eggCollection.update({ where: { id: first.id }, data: { deletedAt: new Date() } });
    const res = await as(team.owner.token)
      .post(`/api/v1/sync/conflicts/${conflictId}/resolve`)
      .send({ resolution: 'REPLACE', reason: 'Manager recount is correct' });
    expect(res.status).toBe(400);
    expect(
      (await prisma.syncConflict.findUniqueOrThrow({ where: { id: conflictId } })).status,
    ).toBe('PENDING');
  });

  it('returns 404 for an unknown conflict', async () => {
    const { team } = await syncFarm();
    const res = await as(team.owner.token)
      .post(`/api/v1/sync/conflicts/${randomUUID()}/resolve`)
      .send({ resolution: 'KEEP_EXISTING' });
    expect(res.status).toBe(404);
  });
});
