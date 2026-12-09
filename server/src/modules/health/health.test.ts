import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../../core/db.js';
import { day, makeFlock, makeHouse } from '../../test/fixtures.js';
import { as, farmWithTeam, resetDb } from '../../test/helpers.js';

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

async function farmWithFlock() {
  const team = await farmWithTeam();
  const houseId = await makeHouse(team.owner.token);
  const flock = await makeFlock(team.owner.token, { houseId });
  return { team, flock };
}

function observation(flockId: string, overrides: Record<string, unknown> = {}) {
  return {
    id: randomUUID(),
    flockId,
    logDate: day(0),
    type: 'OBSERVATION',
    notes: 'Some birds are sneezing in the corner',
    ...overrides,
  };
}

function treatment(flockId: string, overrides: Record<string, unknown> = {}) {
  return {
    id: randomUUID(),
    flockId,
    logDate: day(0),
    type: 'TREATMENT',
    product: 'Oxytetracycline',
    dose: '1 g per litre',
    method: 'DRINKING_WATER',
    withdrawalUntil: day(7),
    notes: null,
    ...overrides,
  };
}

describe('health logs', () => {
  it('lets a worker record an observation', async () => {
    const { team, flock } = await farmWithFlock();
    const b = observation(flock.id);
    const res = await as(team.worker.token).post('/api/v1/health-logs').send(b);
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      id: b.id,
      type: 'OBSERVATION',
      notes: b.notes,
      product: null,
      method: null,
      withdrawalUntil: null,
      createdBy: team.worker.id,
    });
    expect((await as(team.worker.token).post('/api/v1/health-logs').send(b)).status).toBe(200);
  });

  it('only lets workers record observations', async () => {
    const { team, flock } = await farmWithFlock();
    const res = await as(team.worker.token).post('/api/v1/health-logs').send(treatment(flock.id));
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
    expect(await prisma.healthLog.count()).toBe(0);
  });

  it('requires notes on observations and a product on vaccinations and treatments', async () => {
    const { team, flock } = await farmWithFlock();
    const noNotes = await as(team.worker.token)
      .post('/api/v1/health-logs')
      .send(observation(flock.id, { notes: '' }));
    expect(noNotes.status).toBe(400);
    expect(noNotes.body.error.details[0].path).toBe('notes');

    const manager = as(team.manager.token);
    const noProduct = await manager
      .post('/api/v1/health-logs')
      .send(treatment(flock.id, { type: 'VACCINATION', product: null }));
    expect(noProduct.status).toBe(400);
    expect(noProduct.body.error.details[0].path).toBe('product');

    const vetVisit = await manager
      .post('/api/v1/health-logs')
      .send({ id: randomUUID(), flockId: flock.id, logDate: day(0), type: 'VET_VISIT' });
    expect(vetVisit.status).toBe(201);
  });

  it('checks the withdrawal date and shows it on the flock', async () => {
    const { team, flock } = await farmWithFlock();
    const manager = as(team.manager.token);
    const early = await manager
      .post('/api/v1/health-logs')
      .send(treatment(flock.id, { withdrawalUntil: day(-1) }));
    expect(early.status).toBe(400);
    const onObservation = await manager
      .post('/api/v1/health-logs')
      .send(observation(flock.id, { withdrawalUntil: day(3) }));
    expect(onObservation.status).toBe(400);

    expect((await manager.post('/api/v1/health-logs').send(treatment(flock.id))).status).toBe(201);
    const flockRes = await as(team.worker.token).get(`/api/v1/flocks/${flock.id}`);
    expect(flockRes.body.data.withdrawalUntil).toBe(day(7));
  });

  it('applies the date rules and refuses closed flocks', async () => {
    const { team, flock } = await farmWithFlock();
    const worker = as(team.worker.token);
    expect(
      (await worker.post('/api/v1/health-logs').send(observation(flock.id, { logDate: day(1) })))
        .status,
    ).toBe(422);
    expect(
      (await worker.post('/api/v1/health-logs').send(observation(flock.id, { logDate: day(-5) })))
        .status,
    ).toBe(422);
    await as(team.owner.token)
      .post(`/api/v1/flocks/${flock.id}/stage`)
      .send({ stage: 'CLOSED', closedReason: 'Sold as spent hens' });
    expect(
      (await worker.post('/api/v1/health-logs').send(observation(flock.id))).body.error.code,
    ).toBe('FLOCK_CLOSED');
  });

  it('keeps worker entries final and lets a manager correct with a reason', async () => {
    const { team, flock } = await farmWithFlock();
    const b = observation(flock.id);
    await as(team.worker.token).post('/api/v1/health-logs').send(b);
    expect(
      (
        await as(team.worker.token)
          .patch(`/api/v1/health-logs/${b.id}`)
          .send({ notes: 'Changed it', reason: 'My mistake' })
      ).status,
    ).toBe(403);

    const manager = as(team.manager.token);
    expect(
      (await manager.patch(`/api/v1/health-logs/${b.id}`).send({ notes: 'x y z' })).body.error.code,
    ).toBe('REASON_REQUIRED');

    // Turning the observation into a treatment must still follow the treatment rules.
    const missingProduct = await manager
      .patch(`/api/v1/health-logs/${b.id}`)
      .send({ type: 'TREATMENT', reason: 'Vet started treatment' });
    expect(missingProduct.status).toBe(400);

    const ok = await manager.patch(`/api/v1/health-logs/${b.id}`).send({
      type: 'TREATMENT',
      product: 'Tylosin',
      withdrawalUntil: day(5),
      reason: 'Vet started treatment',
    });
    expect(ok.status).toBe(200);
    expect(ok.body.data).toMatchObject({
      type: 'TREATMENT',
      product: 'Tylosin',
      withdrawalUntil: day(5),
    });

    const history = await prisma.recordCorrection.findFirstOrThrow();
    expect(history).toMatchObject({
      entity: 'health_logs',
      oldValues: { type: 'OBSERVATION', product: null, withdrawalUntil: null },
      newValues: { type: 'TREATMENT', product: 'Tylosin', withdrawalUntil: day(5) },
    });

    const del = await manager
      .delete(`/api/v1/health-logs/${b.id}`)
      .send({ reason: 'Wrong flock chosen' });
    expect(del.status).toBe(204);
    expect(
      (await as(team.worker.token).get(`/api/v1/flocks/${flock.id}`)).body.data.withdrawalUntil,
    ).toBeNull();
  });

  it('lists records for every role', async () => {
    const { team, flock } = await farmWithFlock();
    await as(team.worker.token).post('/api/v1/health-logs').send(observation(flock.id));
    await as(team.manager.token)
      .post('/api/v1/health-logs')
      .send(treatment(flock.id, { logDate: day(-1) }));
    const res = await as(team.worker.token).get('/api/v1/health-logs');
    expect(res.status).toBe(200);
    expect(res.body.data.map((r: { type: string }) => r.type)).toEqual([
      'OBSERVATION',
      'TREATMENT',
    ]);
  });
});
