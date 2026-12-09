import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../../core/db.js';
import { as, farmWithTeam, resetDb } from '../../test/helpers.js';

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

describe('houses', () => {
  it('lets a manager add a house with the phone-generated ID', async () => {
    const team = await farmWithTeam();
    const id = randomUUID();
    const res = await as(team.manager.token)
      .post('/api/v1/houses')
      .send({ id, name: 'House 1', capacity: 2000 });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ id, name: 'House 1', capacity: 2000, notes: null });
  });

  it('returns the saved house if the same ID is sent again', async () => {
    const team = await farmWithTeam();
    const id = randomUUID();
    const body = { id, name: 'House 1' };
    await as(team.owner.token).post('/api/v1/houses').send(body);
    const again = await as(team.owner.token).post('/api/v1/houses').send(body);
    expect(again.status).toBe(201);
    expect(again.body.data.id).toBe(id);
    expect(await prisma.house.count()).toBe(1);
  });

  it('lists houses in name order for every role', async () => {
    const team = await farmWithTeam();
    await as(team.owner.token).post('/api/v1/houses').send({ name: 'House 2' });
    await as(team.owner.token).post('/api/v1/houses').send({ name: 'House 1' });
    const res = await as(team.worker.token).get('/api/v1/houses');
    expect(res.status).toBe(200);
    expect(res.body.data.map((h: { name: string }) => h.name)).toEqual(['House 1', 'House 2']);
  });

  it('refuses duplicate names, but allows re-using the name of a deleted house', async () => {
    const team = await farmWithTeam();
    const owner = as(team.owner.token);
    const first = await owner.post('/api/v1/houses').send({ name: 'House 1' });
    const dup = await owner.post('/api/v1/houses').send({ name: 'House 1' });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('ALREADY_EXISTS');

    await prisma.house.update({
      where: { id: first.body.data.id },
      data: { deletedAt: new Date() },
    });
    expect((await owner.post('/api/v1/houses').send({ name: 'House 1' })).status).toBe(201);
  });

  it('updates a house and refuses renaming onto an existing name', async () => {
    const team = await farmWithTeam();
    const owner = as(team.owner.token);
    const h1 = await owner.post('/api/v1/houses').send({ name: 'House 1' });
    await owner.post('/api/v1/houses').send({ name: 'House 2' });

    const ok = await owner
      .patch(`/api/v1/houses/${h1.body.data.id}`)
      .send({ capacity: 1800, notes: 'Near the store' });
    expect(ok.status).toBe(200);
    expect(ok.body.data).toMatchObject({ capacity: 1800, notes: 'Near the store' });

    const clash = await owner.patch(`/api/v1/houses/${h1.body.data.id}`).send({ name: 'House 2' });
    expect(clash.status).toBe(409);
  });

  it('is read-only for workers', async () => {
    const team = await farmWithTeam();
    expect(
      (await as(team.worker.token).post('/api/v1/houses').send({ name: 'House 9' })).status,
    ).toBe(403);
  });

  it('rejects invalid input', async () => {
    const team = await farmWithTeam();
    const owner = as(team.owner.token);
    expect((await owner.post('/api/v1/houses').send({ name: '' })).status).toBe(400);
    expect((await owner.post('/api/v1/houses').send({ name: 'H', capacity: -5 })).status).toBe(400);
    expect((await owner.patch(`/api/v1/houses/not-a-uuid`).send({ name: 'X' })).status).toBe(400);
  });
});
