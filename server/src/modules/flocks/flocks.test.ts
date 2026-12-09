import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { toDbDate } from '../../core/dates.js';
import { prisma } from '../../core/db.js';
import { day, makeFlock, makeHouse } from '../../test/fixtures.js';
import { as, farmWithTeam, resetDb } from '../../test/helpers.js';
import { ageInWeeks } from './flocks.service.js';

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

async function addMortality(
  farmId: string,
  flockId: string,
  userId: string,
  count: number,
  deleted = false,
) {
  await prisma.mortalityLog.create({
    data: {
      farmId,
      flockId,
      logDate: toDbDate(day(0)),
      count,
      type: 'DEATH',
      cause: 'UNKNOWN',
      createdById: userId,
      deletedAt: deleted ? new Date() : null,
    },
  });
}

describe('flock age calculation', () => {
  it('adds full weeks since placement to the age at placement', () => {
    const flock = { placementDate: toDbDate('2026-12-01'), ageAtPlacementWeeks: 16 };
    expect(ageInWeeks(flock, '2026-12-01')).toBe(16);
    expect(ageInWeeks(flock, '2026-12-07')).toBe(16);
    expect(ageInWeeks(flock, '2026-12-08')).toBe(17);
    expect(ageInWeeks(flock, '2026-11-20')).toBe(16);
  });
});

describe('flocks', () => {
  it('lets a manager add a flock and returns the calculated fields', async () => {
    const team = await farmWithTeam();
    const houseId = await makeHouse(team.manager.token);
    const id = randomUUID();
    const res = await as(team.manager.token)
      .post('/api/v1/flocks')
      .send({
        id,
        houseId,
        code: 'Chicks 2026-12',
        source: 'Hatchery',
        placementDate: day(-14),
        ageAtPlacementWeeks: 0,
        initialCount: 2000,
        notes: 'Day-old chicks',
      });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      id,
      houseId,
      code: 'Chicks 2026-12',
      breed: null,
      stage: 'REARING',
      placementDate: day(-14),
      initialCount: 2000,
      liveCount: 2000,
      ageWeeks: 2,
      withdrawalUntil: null,
      closedReason: null,
    });
    expect(res.body.data.stageChangedAt).toEqual(expect.any(String));
  });

  it('returns the saved flock if the same ID is sent again', async () => {
    const team = await farmWithTeam();
    const houseId = await makeHouse(team.owner.token);
    const body = { id: randomUUID(), houseId, code: 'A', placementDate: day(-1), initialCount: 10 };
    expect((await as(team.owner.token).post('/api/v1/flocks').send(body)).status).toBe(201);
    expect((await as(team.owner.token).post('/api/v1/flocks').send(body)).status).toBe(201);
    expect(await prisma.flock.count()).toBe(1);
  });

  it('refuses a duplicate batch name, a future placement date and an unknown house', async () => {
    const team = await farmWithTeam();
    const owner = as(team.owner.token);
    const houseId = await makeHouse(team.owner.token);
    await makeFlock(team.owner.token, { houseId, code: 'Layers 2026-A' });

    const dup = await owner
      .post('/api/v1/flocks')
      .send({ houseId, code: 'Layers 2026-A', placementDate: day(-1), initialCount: 5 });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('ALREADY_EXISTS');

    const future = await owner
      .post('/api/v1/flocks')
      .send({ houseId, code: 'B', placementDate: day(1), initialCount: 5 });
    expect(future.status).toBe(422);
    expect(future.body.error.code).toBe('DATE_OUT_OF_RANGE');

    const noHouse = await owner
      .post('/api/v1/flocks')
      .send({ houseId: randomUUID(), code: 'C', placementDate: day(-1), initialCount: 5 });
    expect(noHouse.status).toBe(404);
  });

  it('cannot be created as closed, or with invalid numbers', async () => {
    const team = await farmWithTeam();
    const owner = as(team.owner.token);
    const houseId = await makeHouse(team.owner.token);
    const base = { houseId, code: 'X', placementDate: day(-1) };
    expect(
      (await owner.post('/api/v1/flocks').send({ ...base, initialCount: 5, stage: 'CLOSED' }))
        .status,
    ).toBe(400);
    expect((await owner.post('/api/v1/flocks').send({ ...base, initialCount: 0 })).status).toBe(
      400,
    );
    expect((await owner.post('/api/v1/flocks').send({ ...base, initialCount: 2.5 })).status).toBe(
      400,
    );
    expect(
      (
        await owner
          .post('/api/v1/flocks')
          .send({ ...base, initialCount: 5, ageAtPlacementWeeks: 200 })
      ).status,
    ).toBe(400);
  });

  it('is read-only for workers', async () => {
    const team = await farmWithTeam();
    const houseId = await makeHouse(team.owner.token);
    const flock = await makeFlock(team.owner.token, { houseId });
    const worker = as(team.worker.token);
    expect((await worker.get('/api/v1/flocks')).status).toBe(200);
    expect((await worker.get(`/api/v1/flocks/${flock.id}`)).status).toBe(200);
    expect(
      (
        await worker
          .post('/api/v1/flocks')
          .send({ houseId, code: 'W', placementDate: day(0), initialCount: 1 })
      ).status,
    ).toBe(403);
    expect((await worker.patch(`/api/v1/flocks/${flock.id}`).send({ notes: 'x' })).status).toBe(
      403,
    );
    expect(
      (await worker.post(`/api/v1/flocks/${flock.id}/stage`).send({ stage: 'CLOSED' })).status,
    ).toBe(403);
  });

  it('calculates live birds from mortality records, ignoring deleted ones', async () => {
    const team = await farmWithTeam();
    const houseId = await makeHouse(team.owner.token);
    const flock = await makeFlock(team.owner.token, { houseId, initialCount: 1750 });
    await addMortality(team.farmId, flock.id, team.worker.id, 30);
    await addMortality(team.farmId, flock.id, team.worker.id, 20);
    await addMortality(team.farmId, flock.id, team.worker.id, 100, true);
    const res = await as(team.worker.token).get(`/api/v1/flocks/${flock.id}`);
    expect(res.body.data.liveCount).toBe(1700);
  });

  it('shows the egg-withdrawal date only while it has not passed', async () => {
    const team = await farmWithTeam();
    const houseId = await makeHouse(team.owner.token);
    const flock = await makeFlock(team.owner.token, { houseId });
    const base = {
      farmId: team.farmId,
      flockId: flock.id,
      logDate: toDbDate(day(-10)),
      type: 'TREATMENT' as const,
      product: 'Antibiotic',
      createdById: team.manager.id,
    };
    await prisma.healthLog.create({ data: { ...base, withdrawalUntil: toDbDate(day(-2)) } });
    expect(
      (await as(team.owner.token).get(`/api/v1/flocks/${flock.id}`)).body.data.withdrawalUntil,
    ).toBeNull();

    await prisma.healthLog.create({ data: { ...base, withdrawalUntil: toDbDate(day(4)) } });
    await prisma.healthLog.create({ data: { ...base, withdrawalUntil: toDbDate(day(2)) } });
    expect(
      (await as(team.owner.token).get(`/api/v1/flocks/${flock.id}`)).body.data.withdrawalUntil,
    ).toBe(day(4));
  });

  it('filters the list by stage', async () => {
    const team = await farmWithTeam();
    const houseId = await makeHouse(team.owner.token);
    await makeFlock(team.owner.token, { houseId, code: 'Layers', stage: 'LAYING' });
    await makeFlock(team.owner.token, {
      houseId,
      code: 'Chicks',
      stage: 'REARING',
      ageAtPlacementWeeks: 0,
    });
    const laying = await as(team.worker.token).get('/api/v1/flocks?stage=LAYING');
    expect(laying.body.data.map((f: { code: string }) => f.code)).toEqual(['Layers']);
    expect((await as(team.worker.token).get('/api/v1/flocks')).body.data).toHaveLength(2);
    expect((await as(team.worker.token).get('/api/v1/flocks?stage=SOLD')).status).toBe(400);
  });

  it('allows simple edits without a reason and keeps no history for them', async () => {
    const team = await farmWithTeam();
    const houseId = await makeHouse(team.owner.token);
    const flock = await makeFlock(team.owner.token, { houseId });
    const res = await as(team.manager.token)
      .patch(`/api/v1/flocks/${flock.id}`)
      .send({ breed: 'Lohmann Brown', notes: 'Good layers' });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ breed: 'Lohmann Brown', notes: 'Good layers' });
    expect(await prisma.recordCorrection.count()).toBe(0);
  });

  it('requires a reason to change the starting count or placement date, and keeps history', async () => {
    const team = await farmWithTeam();
    const houseId = await makeHouse(team.owner.token);
    const flock = await makeFlock(team.owner.token, { houseId, initialCount: 1700 });
    const manager = as(team.manager.token);

    const noReason = await manager.patch(`/api/v1/flocks/${flock.id}`).send({ initialCount: 1750 });
    expect(noReason.status).toBe(400);
    expect(noReason.body.error.code).toBe('REASON_REQUIRED');

    const ok = await manager
      .patch(`/api/v1/flocks/${flock.id}`)
      .send({ initialCount: 1750, reason: 'Recounted the birds' });
    expect(ok.status).toBe(200);
    expect(ok.body.data.liveCount).toBe(1750);

    const history = await prisma.recordCorrection.findMany();
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      entity: 'flocks',
      recordId: flock.id,
      action: 'UPDATE',
      oldValues: { initialCount: 1700 },
      newValues: { initialCount: 1750 },
      reason: 'Recounted the birds',
      createdById: team.manager.id,
    });
  });

  it('refuses a starting count lower than the birds already recorded as lost', async () => {
    const team = await farmWithTeam();
    const houseId = await makeHouse(team.owner.token);
    const flock = await makeFlock(team.owner.token, { houseId, initialCount: 100 });
    await addMortality(team.farmId, flock.id, team.worker.id, 60);
    const res = await as(team.owner.token)
      .patch(`/api/v1/flocks/${flock.id}`)
      .send({ initialCount: 50, reason: 'Typing mistake' });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('LIVE_COUNT_EXCEEDED');
  });

  it('moves stages only in the allowed order and makes a closed flock read-only', async () => {
    const team = await farmWithTeam();
    const houseId = await makeHouse(team.owner.token);
    const flock = await makeFlock(team.owner.token, {
      houseId,
      stage: 'REARING',
      ageAtPlacementWeeks: 0,
    });
    const manager = as(team.manager.token);
    const stage = (body: object) => manager.post(`/api/v1/flocks/${flock.id}/stage`).send(body);

    const laying = await stage({ stage: 'LAYING' });
    expect(laying.status).toBe(200);
    expect(laying.body.data.stage).toBe('LAYING');

    expect((await stage({ stage: 'REARING' })).status).toBe(400);
    expect((await stage({ stage: 'LAYING' })).status).toBe(400);

    const noReason = await stage({ stage: 'CLOSED' });
    expect(noReason.status).toBe(400);
    expect(noReason.body.error.details[0].path).toBe('closedReason');

    const closed = await stage({ stage: 'CLOSED', closedReason: 'Sold as spent hens' });
    expect(closed.status).toBe(200);
    expect(closed.body.data).toMatchObject({ stage: 'CLOSED', closedReason: 'Sold as spent hens' });

    const edit = await manager.patch(`/api/v1/flocks/${flock.id}`).send({ notes: 'x' });
    expect(edit.status).toBe(422);
    expect(edit.body.error.code).toBe('FLOCK_CLOSED');
    expect((await stage({ stage: 'LAYING' })).body.error.code).toBe('FLOCK_CLOSED');
  });

  it('returns 404 for a flock that does not exist', async () => {
    const team = await farmWithTeam();
    const res = await as(team.owner.token).get(`/api/v1/flocks/${randomUUID()}`);
    expect(res.status).toBe(404);
  });
});
