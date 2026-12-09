import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../../core/db.js';
import { day, makeFlock, makeHouse } from '../../test/fixtures.js';
import { as, farmWithTeam, resetDb } from '../../test/helpers.js';

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

async function farmWithFlock(initialCount = 100) {
  const team = await farmWithTeam();
  const houseId = await makeHouse(team.owner.token);
  const flock = await makeFlock(team.owner.token, { houseId, initialCount });
  return { team, houseId, flock };
}

function body(flockId: string, overrides: Record<string, unknown> = {}) {
  return {
    id: randomUUID(),
    flockId,
    logDate: day(0),
    count: 3,
    type: 'DEATH',
    cause: 'HEAT',
    ...overrides,
  };
}

const liveCount = async (token: string, flockId: string) =>
  (await as(token).get(`/api/v1/flocks/${flockId}`)).body.data.liveCount as number;

describe('mortality logs', () => {
  it('lets a worker record deaths and lowers the live count', async () => {
    const { team, flock } = await farmWithFlock(100);
    const b = body(flock.id);
    const res = await as(team.worker.token).post('/api/v1/mortality-logs').send(b);
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      id: b.id,
      count: 3,
      type: 'DEATH',
      cause: 'HEAT',
      logDate: day(0),
      createdBy: team.worker.id,
    });
    expect(await liveCount(team.worker.token, flock.id)).toBe(97);

    expect((await as(team.worker.token).post('/api/v1/mortality-logs').send(b)).status).toBe(200);
    expect(await liveCount(team.worker.token, flock.id)).toBe(97);
  });

  it('works for rearing flocks too, and allows several records a day', async () => {
    const { team, houseId } = await farmWithFlock();
    const chicks = await makeFlock(team.owner.token, {
      houseId,
      code: 'Chicks',
      stage: 'REARING',
      ageAtPlacementWeeks: 0,
      initialCount: 2000,
    });
    const worker = as(team.worker.token);
    expect(
      (await worker.post('/api/v1/mortality-logs').send(body(chicks.id, { count: 5 }))).status,
    ).toBe(201);
    expect(
      (
        await worker
          .post('/api/v1/mortality-logs')
          .send(body(chicks.id, { count: 2, type: 'CULL', cause: 'INJURY' }))
      ).status,
    ).toBe(201);
    expect(await liveCount(team.worker.token, chicks.id)).toBe(1993);
  });

  it('refuses more birds than are alive, even when sent at the same moment', async () => {
    const { team, flock } = await farmWithFlock(10);
    const worker = as(team.worker.token);
    const tooMany = await worker.post('/api/v1/mortality-logs').send(body(flock.id, { count: 11 }));
    expect(tooMany.status).toBe(422);
    expect(tooMany.body.error.code).toBe('LIVE_COUNT_EXCEEDED');

    // Two records of 6 sent together: only one can fit into 10 birds.
    const results = await Promise.all([
      worker.post('/api/v1/mortality-logs').send(body(flock.id, { count: 6 })),
      as(team.manager.token)
        .post('/api/v1/mortality-logs')
        .send(body(flock.id, { count: 6 })),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 422]);
    expect(await liveCount(team.owner.token, flock.id)).toBe(4);
  });

  it('applies the date rules and refuses closed flocks', async () => {
    const { team, flock } = await farmWithFlock();
    const worker = as(team.worker.token);
    expect(
      (await worker.post('/api/v1/mortality-logs').send(body(flock.id, { logDate: day(1) })))
        .status,
    ).toBe(422);
    expect(
      (await worker.post('/api/v1/mortality-logs').send(body(flock.id, { logDate: day(-4) })))
        .status,
    ).toBe(422);
    expect(
      (
        await as(team.manager.token)
          .post('/api/v1/mortality-logs')
          .send(body(flock.id, { logDate: day(-4) }))
      ).status,
    ).toBe(201);

    await as(team.owner.token)
      .post(`/api/v1/flocks/${flock.id}/stage`)
      .send({ stage: 'CLOSED', closedReason: 'Sold as spent hens' });
    const closed = await worker.post('/api/v1/mortality-logs').send(body(flock.id));
    expect(closed.body.error.code).toBe('FLOCK_CLOSED');
  });

  it('rejects invalid bodies', async () => {
    const { team, flock } = await farmWithFlock();
    const post = (b: object) => as(team.worker.token).post('/api/v1/mortality-logs').send(b);
    expect((await post(body(flock.id, { count: 0 }))).status).toBe(400);
    expect((await post(body(flock.id, { type: 'SOLD' }))).status).toBe(400);
    expect((await post(body(flock.id, { cause: 'ALIENS' }))).status).toBe(400);
  });

  it('keeps worker entries final and lets a manager correct with a reason', async () => {
    const { team, flock } = await farmWithFlock(100);
    const b = body(flock.id, { count: 3 });
    await as(team.worker.token).post('/api/v1/mortality-logs').send(b);

    expect(
      (
        await as(team.worker.token)
          .patch(`/api/v1/mortality-logs/${b.id}`)
          .send({ count: 1, reason: 'Mistake here' })
      ).status,
    ).toBe(403);
    expect(
      (
        await as(team.worker.token)
          .delete(`/api/v1/mortality-logs/${b.id}`)
          .send({ reason: 'Mistake here' })
      ).status,
    ).toBe(403);

    const manager = as(team.manager.token);
    expect(
      (await manager.patch(`/api/v1/mortality-logs/${b.id}`).send({ count: 5 })).body.error.code,
    ).toBe('REASON_REQUIRED');

    const ok = await manager
      .patch(`/api/v1/mortality-logs/${b.id}`)
      .send({ count: 5, reason: 'Two more found later' });
    expect(ok.status).toBe(200);
    expect(await liveCount(team.owner.token, flock.id)).toBe(95);

    const tooMany = await manager
      .patch(`/api/v1/mortality-logs/${b.id}`)
      .send({ count: 101, reason: 'Testing the limit' });
    expect(tooMany.body.error.code).toBe('LIVE_COUNT_EXCEEDED');
    // All 100 birds: the 95 alive plus the 5 already on this record.
    expect(
      (
        await manager
          .patch(`/api/v1/mortality-logs/${b.id}`)
          .send({ count: 100, reason: 'Whole flock lost' })
      ).status,
    ).toBe(200);

    const history = await prisma.recordCorrection.findMany({ orderBy: { createdAt: 'asc' } });
    expect(history.map((h) => [h.entity, h.oldValues, h.newValues])).toEqual([
      ['mortality_logs', { count: 3 }, { count: 5 }],
      ['mortality_logs', { count: 5 }, { count: 100 }],
    ]);
  });

  it('soft-deletes with a reason and gives the birds back to the live count', async () => {
    const { team, flock } = await farmWithFlock(100);
    const b = body(flock.id, { count: 10 });
    await as(team.worker.token).post('/api/v1/mortality-logs').send(b);
    expect(await liveCount(team.owner.token, flock.id)).toBe(90);

    expect(
      (await as(team.owner.token).delete(`/api/v1/mortality-logs/${b.id}`)).body.error.code,
    ).toBe('REASON_REQUIRED');
    const del = await as(team.owner.token)
      .delete(`/api/v1/mortality-logs/${b.id}`)
      .send({ reason: 'Entered under the wrong flock' });
    expect(del.status).toBe(204);
    expect(await liveCount(team.owner.token, flock.id)).toBe(100);
    expect((await prisma.recordCorrection.findFirstOrThrow()).action).toBe('DELETE');
  });

  it('lists records newest first, workers only for the last 7 days', async () => {
    const { team, flock } = await farmWithFlock(100);
    const manager = as(team.manager.token);
    await manager.post('/api/v1/mortality-logs').send(body(flock.id, { logDate: day(-9) }));
    await manager.post('/api/v1/mortality-logs').send(body(flock.id, { logDate: day(-1) }));
    await manager.post('/api/v1/mortality-logs').send(body(flock.id, { logDate: day(0) }));

    const all = await manager.get(`/api/v1/mortality-logs?flockId=${flock.id}`);
    expect(all.body.data.map((r: { logDate: string }) => r.logDate)).toEqual([
      day(0),
      day(-1),
      day(-9),
    ]);
    expect((await as(team.worker.token).get('/api/v1/mortality-logs')).body.data).toHaveLength(2);
    const paged = await manager.get('/api/v1/mortality-logs?limit=2');
    expect(paged.body.page.hasMore).toBe(true);
  });
});
