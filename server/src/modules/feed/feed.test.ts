import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../../core/db.js';
import { day, makeFlock, makeHouse } from '../../test/fixtures.js';
import { as, farmWithTeam, resetDb } from '../../test/helpers.js';

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

async function feedFarm(enabled = true) {
  const team = await farmWithTeam();
  if (enabled) await as(team.owner.token).patch('/api/v1/farm').send({ feedTrackingEnabled: true });
  const houseId = await makeHouse(team.owner.token);
  const flock = await makeFlock(team.owner.token, { houseId });
  const types = await as(team.owner.token).get('/api/v1/feed-types');
  const layersMash = types.body.data.find((t: { name: string }) => t.name === 'Layers Mash') as {
    id: string;
  };
  return { team, flock, layersMash };
}

function feedBody(flockId: string, feedTypeId: string, overrides: Record<string, unknown> = {}) {
  return { id: randomUUID(), flockId, feedTypeId, logDate: day(0), quantityKg: 12.5, ...overrides };
}

describe('feed types', () => {
  it('starts with the three default feeds, readable by everyone', async () => {
    const team = await farmWithTeam();
    const res = await as(team.worker.token).get('/api/v1/feed-types');
    expect(res.status).toBe(200);
    expect(res.body.data.map((t: { name: string }) => t.name)).toEqual([
      'Chick Mash',
      'Growers Mash',
      'Layers Mash',
    ]);
  });

  it('lets a manager add, rename and retire feed types, even while feed tracking is off', async () => {
    const team = await farmWithTeam();
    const manager = as(team.manager.token);
    const created = await manager.post('/api/v1/feed-types').send({ name: 'Broiler Starter' });
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({ name: 'Broiler Starter', isActive: true });

    const dup = await manager.post('/api/v1/feed-types').send({ name: 'Layers Mash' });
    expect(dup.status).toBe(409);
    // Capital letters do not make a different feed.
    const sameButCase = await manager.post('/api/v1/feed-types').send({ name: 'layers MASH' });
    expect(sameButCase.status).toBe(409);
    const renameClash = await manager
      .patch(`/api/v1/feed-types/${created.body.data.id}`)
      .send({ name: 'chick mash' });
    expect(renameClash.status).toBe(409);
    // Changing only the capitals of its own name is fine.
    const ownName = await manager
      .patch(`/api/v1/feed-types/${created.body.data.id}`)
      .send({ name: 'Broiler starter' });
    expect(ownName.status).toBe(200);

    const retired = await manager
      .patch(`/api/v1/feed-types/${created.body.data.id}`)
      .send({ isActive: false });
    expect(retired.body.data.isActive).toBe(false);

    const list = await manager.get('/api/v1/feed-types');
    expect(list.body.data.at(-1)).toMatchObject({ name: 'Broiler starter', isActive: false });

    expect(
      (await as(team.worker.token).post('/api/v1/feed-types').send({ name: 'Worker Feed' })).status,
    ).toBe(403);
  });
});

describe('feed logs', () => {
  it('are blocked on every route while feed tracking is switched off', async () => {
    const { team, flock, layersMash } = await feedFarm(false);
    const owner = as(team.owner.token);
    const id = randomUUID();
    const checks = [
      await owner.get('/api/v1/feed-logs'),
      await owner.post('/api/v1/feed-logs').send(feedBody(flock.id, layersMash.id)),
      await owner
        .patch(`/api/v1/feed-logs/${id}`)
        .send({ quantityKg: 1, reason: 'Testing switch' }),
      await owner.delete(`/api/v1/feed-logs/${id}`).send({ reason: 'Testing switch' }),
    ];
    for (const res of checks) {
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FEED_TRACKING_DISABLED');
    }
  });

  it('lets a worker record several feedings a day in kg with one decimal', async () => {
    const { team, flock, layersMash } = await feedFarm();
    const worker = as(team.worker.token);
    const first = feedBody(flock.id, layersMash.id);
    const res = await worker.post('/api/v1/feed-logs').send(first);
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      id: first.id,
      quantityKg: 12.5,
      feedTypeId: layersMash.id,
      logDate: day(0),
    });
    expect((await worker.post('/api/v1/feed-logs').send(first)).status).toBe(200);
    expect(
      (
        await worker
          .post('/api/v1/feed-logs')
          .send(feedBody(flock.id, layersMash.id, { quantityKg: 10 }))
      ).status,
    ).toBe(201);
    expect(await prisma.feedLog.count()).toBe(2);
  });

  it('rejects bad quantities, unknown or retired feed types, and closed flocks', async () => {
    const { team, flock, layersMash } = await feedFarm();
    const worker = as(team.worker.token);
    const post = (b: object) => worker.post('/api/v1/feed-logs').send(b);
    expect((await post(feedBody(flock.id, layersMash.id, { quantityKg: 0 }))).status).toBe(400);
    expect((await post(feedBody(flock.id, layersMash.id, { quantityKg: 12.55 }))).status).toBe(400);
    expect((await post(feedBody(flock.id, randomUUID()))).status).toBe(404);

    await as(team.owner.token)
      .patch(`/api/v1/feed-types/${layersMash.id}`)
      .send({ isActive: false });
    const retired = await post(feedBody(flock.id, layersMash.id));
    expect(retired.status).toBe(400);
    expect(retired.body.error.details[0].path).toBe('feedTypeId');

    await as(team.owner.token)
      .patch(`/api/v1/feed-types/${layersMash.id}`)
      .send({ isActive: true });
    await as(team.owner.token)
      .post(`/api/v1/flocks/${flock.id}/stage`)
      .send({ stage: 'CLOSED', closedReason: 'Sold as spent hens' });
    expect((await post(feedBody(flock.id, layersMash.id))).body.error.code).toBe('FLOCK_CLOSED');
  });

  it('keeps worker entries final and lets a manager correct or delete with a reason', async () => {
    const { team, flock, layersMash } = await feedFarm();
    const b = feedBody(flock.id, layersMash.id, { quantityKg: 12.5 });
    await as(team.worker.token).post('/api/v1/feed-logs').send(b);
    expect(
      (
        await as(team.worker.token)
          .patch(`/api/v1/feed-logs/${b.id}`)
          .send({ quantityKg: 2, reason: 'My mistake' })
      ).status,
    ).toBe(403);

    const manager = as(team.manager.token);
    expect(
      (await manager.patch(`/api/v1/feed-logs/${b.id}`).send({ quantityKg: 15 })).body.error.code,
    ).toBe('REASON_REQUIRED');
    const ok = await manager
      .patch(`/api/v1/feed-logs/${b.id}`)
      .send({ quantityKg: 15, reason: 'Scale was wrong' });
    expect(ok.status).toBe(200);
    expect(ok.body.data.quantityKg).toBe(15);
    expect(await prisma.recordCorrection.findFirstOrThrow()).toMatchObject({
      entity: 'feed_logs',
      oldValues: { quantityKg: 12.5 },
      newValues: { quantityKg: 15 },
    });

    expect(
      (await manager.delete(`/api/v1/feed-logs/${b.id}`).send({ reason: 'Double entry' })).status,
    ).toBe(204);
    expect((await manager.get('/api/v1/feed-logs')).body.data).toHaveLength(0);
  });

  it('keeps existing records when tracking is switched off and back on', async () => {
    const { team, flock, layersMash } = await feedFarm();
    await as(team.worker.token).post('/api/v1/feed-logs').send(feedBody(flock.id, layersMash.id));
    await as(team.owner.token).patch('/api/v1/farm').send({ feedTrackingEnabled: false });
    expect((await as(team.owner.token).get('/api/v1/feed-logs')).status).toBe(403);
    await as(team.owner.token).patch('/api/v1/farm').send({ feedTrackingEnabled: true });
    expect((await as(team.owner.token).get('/api/v1/feed-logs')).body.data).toHaveLength(1);
  });
});
