import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../../core/db.js';
import { as, farmWithTeam, login, resetDb } from '../../test/helpers.js';

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

const newWorker = {
  fullName: 'New Worker',
  phone: '0703333333',
  role: 'WORKER',
  temporaryPin: '662017',
};

describe('GET /api/v1/users', () => {
  it('lists active users for owner and manager, without PIN hashes', async () => {
    const team = await farmWithTeam();
    for (const user of [team.owner, team.manager]) {
      const res = await as(user.token).get('/api/v1/users');
      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(3);
      expect(res.body.data[0].pinHash).toBeUndefined();
      expect(res.body.data[0]).toHaveProperty('lastSyncedAt');
    }
  });

  it('hides inactive users unless asked', async () => {
    const team = await farmWithTeam();
    await prisma.user.update({ where: { id: team.worker.id }, data: { isActive: false } });
    expect((await as(team.owner.token).get('/api/v1/users')).body.data).toHaveLength(2);
    expect(
      (await as(team.owner.token).get('/api/v1/users?includeInactive=true')).body.data,
    ).toHaveLength(3);
  });

  it('is refused for workers', async () => {
    const team = await farmWithTeam();
    expect((await as(team.worker.token).get('/api/v1/users')).status).toBe(403);
  });
});

describe('POST /api/v1/users', () => {
  it('lets the owner add a worker who must change the PIN at first login', async () => {
    const team = await farmWithTeam();
    const res = await as(team.owner.token).post('/api/v1/users').send(newWorker);
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      fullName: 'New Worker',
      phone: '+256703333333',
      role: 'WORKER',
      mustChangePin: true,
      isActive: true,
    });
    expect(res.body.data.temporaryPin).toBeUndefined();

    const loginRes = await login('0703333333', '662017');
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.user.mustChangePin).toBe(true);

    const saved = await prisma.user.findFirstOrThrow({ where: { phone: '+256703333333' } });
    expect(saved.createdById).toBe(team.owner.id);
  });

  it('lets the owner add a manager', async () => {
    const team = await farmWithTeam();
    const res = await as(team.owner.token)
      .post('/api/v1/users')
      .send({ ...newWorker, role: 'MANAGER' });
    expect(res.status).toBe(201);
    expect(res.body.data.role).toBe('MANAGER');
  });

  it('lets a manager add workers but not managers', async () => {
    const team = await farmWithTeam();
    const manager = as(team.manager.token);
    expect((await manager.post('/api/v1/users').send(newWorker)).status).toBe(201);
    const res = await manager
      .post('/api/v1/users')
      .send({ ...newWorker, phone: '0704444444', role: 'MANAGER' });
    expect(res.status).toBe(403);
  });

  it('never creates a second owner', async () => {
    const team = await farmWithTeam();
    const res = await as(team.owner.token)
      .post('/api/v1/users')
      .send({ ...newWorker, role: 'OWNER' });
    expect(res.status).toBe(400);
  });

  it('refuses a phone number already in use', async () => {
    const team = await farmWithTeam();
    const res = await as(team.owner.token)
      .post('/api/v1/users')
      .send({ ...newWorker, phone: '0702 222 222' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ALREADY_EXISTS');
  });

  it('refuses a weak temporary PIN', async () => {
    const team = await farmWithTeam();
    const res = await as(team.owner.token)
      .post('/api/v1/users')
      .send({ ...newWorker, temporaryPin: '000000' });
    expect(res.status).toBe(400);
  });

  it('is refused for workers', async () => {
    const team = await farmWithTeam();
    expect((await as(team.worker.token).post('/api/v1/users').send(newWorker)).status).toBe(403);
  });
});

describe('PATCH /api/v1/users/:id', () => {
  it('deactivating a worker logs them out at once', async () => {
    const team = await farmWithTeam();
    const res = await as(team.manager.token)
      .patch(`/api/v1/users/${team.worker.id}`)
      .send({ isActive: false });
    expect(res.status).toBe(200);
    expect(res.body.data.isActive).toBe(false);

    expect((await as(team.worker.token).get('/api/v1/farm')).status).toBe(403);
    const activeTokens = await prisma.refreshToken.count({
      where: { userId: team.worker.id, revokedAt: null },
    });
    expect(activeTokens).toBe(0);
    expect((await login('0702222222', '105938')).status).toBe(403);
  });

  it('lets the owner promote a worker to manager', async () => {
    const team = await farmWithTeam();
    const res = await as(team.owner.token)
      .patch(`/api/v1/users/${team.worker.id}`)
      .send({ role: 'MANAGER' });
    expect(res.status).toBe(200);
    expect(res.body.data.role).toBe('MANAGER');
  });

  it('stops a manager from changing another manager or promoting a worker', async () => {
    const team = await farmWithTeam();
    const otherManager = await prisma.user.create({
      data: {
        farmId: team.farmId,
        role: 'MANAGER',
        phone: '+256705555555',
        pinHash: 'x',
        fullName: 'Other Manager',
        createdById: team.owner.id,
      },
    });
    const manager = as(team.manager.token);
    expect(
      (await manager.patch(`/api/v1/users/${otherManager.id}`).send({ isActive: false })).status,
    ).toBe(403);
    expect(
      (await manager.patch(`/api/v1/users/${team.worker.id}`).send({ role: 'MANAGER' })).status,
    ).toBe(403);
  });

  it('protects the owner and stops people changing themselves here', async () => {
    const team = await farmWithTeam();
    expect(
      (
        await as(team.manager.token)
          .patch(`/api/v1/users/${team.owner.id}`)
          .send({ isActive: false })
      ).status,
    ).toBe(403);
    expect(
      (await as(team.owner.token).patch(`/api/v1/users/${team.owner.id}`).send({ isActive: false }))
        .status,
    ).toBe(403);
  });

  it('returns 404 for an unknown user', async () => {
    const team = await farmWithTeam();
    const res = await as(team.owner.token)
      .patch(`/api/v1/users/${randomUUID()}`)
      .send({ fullName: 'Nobody Here' });
    expect(res.status).toBe(404);
  });
});

describe('POST /api/v1/users/:id/reset-pin', () => {
  it('sets a temporary PIN, forces a change and logs the user out', async () => {
    const team = await farmWithTeam();
    const res = await as(team.manager.token)
      .post(`/api/v1/users/${team.worker.id}/reset-pin`)
      .send({ temporaryPin: '539102' });
    expect(res.status).toBe(200);

    expect((await login('0702222222', '105938')).status).toBe(401);
    const loginRes = await login('0702222222', '539102');
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.user.mustChangePin).toBe(true);
  });

  it('is refused for a worker and for managers resetting the owner', async () => {
    const team = await farmWithTeam();
    expect(
      (
        await as(team.worker.token)
          .post(`/api/v1/users/${team.manager.id}/reset-pin`)
          .send({ temporaryPin: '539102' })
      ).status,
    ).toBe(403);
    expect(
      (
        await as(team.manager.token)
          .post(`/api/v1/users/${team.owner.id}/reset-pin`)
          .send({ temporaryPin: '539102' })
      ).status,
    ).toBe(403);
  });
});
