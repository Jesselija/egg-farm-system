import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../../core/db.js';
import { day, eggBody, makeFlock, makeHouse } from '../../test/fixtures.js';
import { as, farmWithTeam, resetDb } from '../../test/helpers.js';

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

/** A farm with a team and one laying flock placed 60 days ago. */
async function layingFarm() {
  const team = await farmWithTeam();
  const houseId = await makeHouse(team.owner.token);
  const flock = await makeFlock(team.owner.token, { houseId, code: 'Layers 2026-A' });
  return { team, houseId, flock };
}

describe('egg collections — saving', () => {
  it('lets a worker record today’s morning eggs', async () => {
    const { team, flock } = await layingFarm();
    const body = eggBody(flock.id);
    const res = await as(team.worker.token).post('/api/v1/egg-collections').send(body);
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      id: body.id,
      flockId: flock.id,
      collectionDate: day(0),
      session: 'MORNING',
      healthyEggs: 1574,
      damagedEggs: 9,
      notes: null,
      createdBy: team.worker.id,
      deletedAt: null,
    });
  });

  it('accepts the same record sent twice (lost reply) and saves it once', async () => {
    const { team, flock } = await layingFarm();
    const body = eggBody(flock.id);
    expect((await as(team.worker.token).post('/api/v1/egg-collections').send(body)).status).toBe(
      201,
    );
    const again = await as(team.worker.token).post('/api/v1/egg-collections').send(body);
    expect(again.status).toBe(200);
    expect(again.body.data.id).toBe(body.id);
    expect(await prisma.eggCollection.count()).toBe(1);
  });

  it('refuses a different record that re-uses an existing ID', async () => {
    const { team, flock } = await layingFarm();
    const body = eggBody(flock.id);
    await as(team.worker.token).post('/api/v1/egg-collections').send(body);
    const res = await as(team.worker.token)
      .post('/api/v1/egg-collections')
      .send({ ...body, healthyEggs: 1 });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ALREADY_EXISTS');
  });

  it('allows only one record per flock, date and session, and says which one exists', async () => {
    const { team, flock } = await layingFarm();
    const first = eggBody(flock.id);
    await as(team.worker.token).post('/api/v1/egg-collections').send(first);

    const dup = await as(team.manager.token)
      .post('/api/v1/egg-collections')
      .send(eggBody(flock.id));
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('DUPLICATE_SESSION');
    expect(dup.body.error.details.existingId).toBe(first.id);
    expect(dup.body.error.message).toContain('Morning');

    const evening = await as(team.worker.token)
      .post('/api/v1/egg-collections')
      .send(eggBody(flock.id, { session: 'EVENING' }));
    expect(evening.status).toBe(201);
  });

  it('only accepts eggs for laying flocks', async () => {
    const { team, houseId } = await layingFarm();
    const chicks = await makeFlock(team.owner.token, {
      houseId,
      code: 'Chicks',
      stage: 'REARING',
      ageAtPlacementWeeks: 0,
    });
    const rearing = await as(team.worker.token)
      .post('/api/v1/egg-collections')
      .send(eggBody(chicks.id));
    expect(rearing.status).toBe(422);
    expect(rearing.body.error.code).toBe('FLOCK_NOT_LAYING');

    await as(team.owner.token)
      .post(`/api/v1/flocks/${chicks.id}/stage`)
      .send({ stage: 'CLOSED', closedReason: 'All sold' });
    const closed = await as(team.worker.token)
      .post('/api/v1/egg-collections')
      .send(eggBody(chicks.id));
    expect(closed.status).toBe(422);
    expect(closed.body.error.code).toBe('FLOCK_CLOSED');

    const missing = await as(team.worker.token)
      .post('/api/v1/egg-collections')
      .send(eggBody(randomUUID()));
    expect(missing.status).toBe(404);
  });

  it('applies the date rules: no future dates, workers up to 3 days back, managers further', async () => {
    const { team, flock } = await layingFarm();
    const worker = as(team.worker.token);

    const future = await worker
      .post('/api/v1/egg-collections')
      .send(eggBody(flock.id, { collectionDate: day(1) }));
    expect(future.status).toBe(422);
    expect(future.body.error.code).toBe('DATE_OUT_OF_RANGE');

    expect(
      (
        await worker
          .post('/api/v1/egg-collections')
          .send(eggBody(flock.id, { collectionDate: day(-3) }))
      ).status,
    ).toBe(201);
    const tooOld = await worker
      .post('/api/v1/egg-collections')
      .send(eggBody(flock.id, { collectionDate: day(-4) }));
    expect(tooOld.status).toBe(422);
    expect(tooOld.body.error.code).toBe('DATE_OUT_OF_RANGE');

    expect(
      (
        await as(team.manager.token)
          .post('/api/v1/egg-collections')
          .send(eggBody(flock.id, { collectionDate: day(-10) }))
      ).status,
    ).toBe(201);

    const beforePlacement = await as(team.manager.token)
      .post('/api/v1/egg-collections')
      .send(eggBody(flock.id, { collectionDate: day(-61) }));
    expect(beforePlacement.status).toBe(422);
  });

  it('rejects invalid bodies', async () => {
    const { team, flock } = await layingFarm();
    const worker = as(team.worker.token);
    const post = (body: object) => worker.post('/api/v1/egg-collections').send(body);
    expect((await post(eggBody(flock.id, { healthyEggs: -1 }))).status).toBe(400);
    expect((await post(eggBody(flock.id, { damagedEggs: 1.5 }))).status).toBe(400);
    expect((await post(eggBody(flock.id, { session: 'NOON' }))).status).toBe(400);
    expect((await post(eggBody(flock.id, { collectionDate: '2026-02-30' }))).status).toBe(400);
    expect((await post(eggBody(flock.id, { createdBy: team.owner.id }))).status).toBe(400);
    const { id: _id, ...noId } = eggBody(flock.id);
    expect((await post(noId)).status).toBe(400);
  });
});

describe('egg collections — worker entries are final (BR-6)', () => {
  it('does not let a worker edit or delete any record, even their own', async () => {
    const { team, flock } = await layingFarm();
    const body = eggBody(flock.id);
    await as(team.worker.token).post('/api/v1/egg-collections').send(body);
    const edit = await as(team.worker.token)
      .patch(`/api/v1/egg-collections/${body.id}`)
      .send({ healthyEggs: 2000, reason: 'Changing my count' });
    expect(edit.status).toBe(403);
    const del = await as(team.worker.token)
      .delete(`/api/v1/egg-collections/${body.id}`)
      .send({ reason: 'Removing my count' });
    expect(del.status).toBe(403);
    expect(
      (await prisma.eggCollection.findUniqueOrThrow({ where: { id: body.id } })).healthyEggs,
    ).toBe(1574);
  });
});

describe('egg collections — manager corrections', () => {
  it('requires a reason and keeps the old and new values in the history', async () => {
    const { team, flock } = await layingFarm();
    const body = eggBody(flock.id);
    await as(team.worker.token).post('/api/v1/egg-collections').send(body);
    const manager = as(team.manager.token);

    const noReason = await manager
      .patch(`/api/v1/egg-collections/${body.id}`)
      .send({ healthyEggs: 1604 });
    expect(noReason.status).toBe(400);
    expect(noReason.body.error.code).toBe('REASON_REQUIRED');

    const short = await manager
      .patch(`/api/v1/egg-collections/${body.id}`)
      .send({ healthyEggs: 1604, reason: 'oops' });
    expect(short.body.error.code).toBe('REASON_REQUIRED');

    const ok = await manager
      .patch(`/api/v1/egg-collections/${body.id}`)
      .send({ healthyEggs: 1604, damagedEggs: 9, reason: 'Worker miscounted one tray' });
    expect(ok.status).toBe(200);
    expect(ok.body.data).toMatchObject({
      healthyEggs: 1604,
      damagedEggs: 9,
      createdBy: team.worker.id,
    });

    const history = await as(team.owner.token).get('/api/v1/egg-collections');
    expect(history.body.data[0].healthyEggs).toBe(1604);

    const rows = await prisma.recordCorrection.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      entity: 'egg_collections',
      recordId: body.id,
      action: 'UPDATE',
      oldValues: { healthyEggs: 1574 },
      newValues: { healthyEggs: 1604 },
      reason: 'Worker miscounted one tray',
      createdById: team.manager.id,
    });
  });

  it('writes no history when nothing actually changed', async () => {
    const { team, flock } = await layingFarm();
    const body = eggBody(flock.id);
    await as(team.worker.token).post('/api/v1/egg-collections').send(body);
    const res = await as(team.manager.token)
      .patch(`/api/v1/egg-collections/${body.id}`)
      .send({ healthyEggs: 1574, reason: 'Checked again, same' });
    expect(res.status).toBe(200);
    expect(await prisma.recordCorrection.count()).toBe(0);
  });

  it('can move a record to another session, but not onto one that is already recorded', async () => {
    const { team, flock } = await layingFarm();
    const morning = eggBody(flock.id);
    const evening = eggBody(flock.id, { session: 'EVENING' });
    await as(team.worker.token).post('/api/v1/egg-collections').send(morning);
    await as(team.worker.token).post('/api/v1/egg-collections').send(evening);
    const manager = as(team.manager.token);

    const clash = await manager
      .patch(`/api/v1/egg-collections/${evening.id}`)
      .send({ session: 'MORNING', reason: 'Wrong session chosen' });
    expect(clash.status).toBe(409);
    expect(clash.body.error.details.existingId).toBe(morning.id);

    const moved = await manager
      .patch(`/api/v1/egg-collections/${evening.id}`)
      .send({ collectionDate: day(-1), reason: 'Was yesterday evening' });
    expect(moved.status).toBe(200);
    expect(moved.body.data.collectionDate).toBe(day(-1));

    const future = await manager
      .patch(`/api/v1/egg-collections/${evening.id}`)
      .send({ collectionDate: day(2), reason: 'Testing the future' });
    expect(future.status).toBe(422);
  });

  it('soft-deletes with a reason, keeps the history and frees the session', async () => {
    const { team, flock } = await layingFarm();
    const body = eggBody(flock.id);
    await as(team.worker.token).post('/api/v1/egg-collections').send(body);
    const owner = as(team.owner.token);

    const noReason = await owner.delete(`/api/v1/egg-collections/${body.id}`);
    expect(noReason.status).toBe(400);
    expect(noReason.body.error.code).toBe('REASON_REQUIRED');

    const del = await owner
      .delete(`/api/v1/egg-collections/${body.id}`)
      .send({ reason: 'Entered under the wrong flock' });
    expect(del.status).toBe(204);

    const saved = await prisma.eggCollection.findUniqueOrThrow({ where: { id: body.id } });
    expect(saved.deletedAt).not.toBeNull();
    const rows = await prisma.recordCorrection.findMany();
    expect(rows[0]).toMatchObject({
      action: 'DELETE',
      newValues: null,
      oldValues: expect.objectContaining({
        healthyEggs: 1574,
        session: 'MORNING',
        collectionDate: day(0),
      }),
    });

    expect((await owner.get('/api/v1/egg-collections')).body.data).toHaveLength(0);
    expect(
      (await owner.delete(`/api/v1/egg-collections/${body.id}`).send({ reason: 'Again please' }))
        .status,
    ).toBe(404);
    expect(
      (await as(team.worker.token).post('/api/v1/egg-collections').send(eggBody(flock.id))).status,
    ).toBe(201);
  });

  it('does not allow corrections on a closed flock', async () => {
    const { team, flock } = await layingFarm();
    const body = eggBody(flock.id);
    await as(team.worker.token).post('/api/v1/egg-collections').send(body);
    await as(team.owner.token)
      .post(`/api/v1/flocks/${flock.id}/stage`)
      .send({ stage: 'CLOSED', closedReason: 'Sold as spent hens' });
    const res = await as(team.owner.token)
      .patch(`/api/v1/egg-collections/${body.id}`)
      .send({ healthyEggs: 1, reason: 'Late correction' });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('FLOCK_CLOSED');
  });
});

describe('egg collections — history and summary', () => {
  it('limits workers to the last 7 days of history', async () => {
    const { team, flock } = await layingFarm();
    const manager = as(team.manager.token);
    await manager
      .post('/api/v1/egg-collections')
      .send(eggBody(flock.id, { collectionDate: day(-10) }));
    await manager
      .post('/api/v1/egg-collections')
      .send(eggBody(flock.id, { collectionDate: day(-7) }));
    await manager
      .post('/api/v1/egg-collections')
      .send(eggBody(flock.id, { collectionDate: day(0) }));

    const workerList = await as(team.worker.token).get(`/api/v1/egg-collections?from=${day(-30)}`);
    expect(workerList.body.data.map((r: { collectionDate: string }) => r.collectionDate)).toEqual([
      day(0),
      day(-7),
    ]);

    const old = await as(team.worker.token).get(
      `/api/v1/egg-collections?from=${day(-30)}&to=${day(-9)}`,
    );
    expect(old.body.data).toHaveLength(0);

    const managerList = await manager.get('/api/v1/egg-collections');
    expect(managerList.body.data).toHaveLength(3);
  });

  it('pages through records newest first without repeats', async () => {
    const { team, flock } = await layingFarm();
    const manager = as(team.manager.token);
    for (let i = 0; i < 5; i += 1) {
      await manager
        .post('/api/v1/egg-collections')
        .send(eggBody(flock.id, { collectionDate: day(-i) }));
    }
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const url: string = `/api/v1/egg-collections?limit=2${cursor ? `&cursor=${cursor}` : ''}`;
      const res = await manager.get(url);
      expect(res.status).toBe(200);
      seen.push(...res.body.data.map((r: { collectionDate: string }) => r.collectionDate));
      cursor = res.body.page.nextCursor;
      expect(res.body.page.hasMore).toBe(cursor !== null);
      pages += 1;
    } while (cursor && pages < 10);
    expect(pages).toBe(3);
    expect(seen).toEqual([day(0), day(-1), day(-2), day(-3), day(-4)]);

    expect((await manager.get('/api/v1/egg-collections?cursor=not-a-cursor')).status).toBe(400);
    expect((await manager.get(`/api/v1/egg-collections?from=${day(0)}&to=${day(-1)}`)).status).toBe(
      400,
    );
  });

  it('filters by flock and date range', async () => {
    const { team, houseId, flock } = await layingFarm();
    const other = await makeFlock(team.owner.token, { houseId, code: 'Layers 2026-B' });
    const manager = as(team.manager.token);
    await manager.post('/api/v1/egg-collections').send(eggBody(flock.id));
    await manager.post('/api/v1/egg-collections').send(eggBody(other.id));
    await manager
      .post('/api/v1/egg-collections')
      .send(eggBody(other.id, { collectionDate: day(-5) }));

    const byFlock = await manager.get(`/api/v1/egg-collections?flockId=${other.id}`);
    expect(byFlock.body.data).toHaveLength(2);
    const byRange = await manager.get(
      `/api/v1/egg-collections?flockId=${other.id}&from=${day(-1)}&to=${day(0)}`,
    );
    expect(byRange.body.data).toHaveLength(1);
  });

  it('gives today’s totals per laying flock', async () => {
    const { team, houseId, flock } = await layingFarm();
    const other = await makeFlock(team.owner.token, { houseId, code: 'Layers 2026-B' });
    const worker = as(team.worker.token);
    await worker
      .post('/api/v1/egg-collections')
      .send(eggBody(flock.id, { healthyEggs: 1574, damagedEggs: 9 }));
    await worker
      .post('/api/v1/egg-collections')
      .send(eggBody(flock.id, { session: 'EVENING', healthyEggs: 400, damagedEggs: 3 }));

    const res = await worker.get('/api/v1/egg-collections/summary');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      date: day(0),
      flocks: [
        {
          flockId: flock.id,
          code: 'Layers 2026-A',
          morning: { healthyEggs: 1574, damagedEggs: 9 },
          evening: { healthyEggs: 400, damagedEggs: 3 },
          total: { healthyEggs: 1974, damagedEggs: 12 },
        },
        {
          flockId: other.id,
          code: 'Layers 2026-B',
          morning: null,
          evening: null,
          total: { healthyEggs: 0, damagedEggs: 0 },
        },
      ],
    });

    expect((await worker.get(`/api/v1/egg-collections/summary?date=${day(-8)}`)).status).toBe(422);
    expect(
      (await as(team.manager.token).get(`/api/v1/egg-collections/summary?date=${day(-8)}`)).status,
    ).toBe(200);
    expect((await worker.get(`/api/v1/egg-collections/summary?date=${day(1)}`)).status).toBe(422);
  });
});
