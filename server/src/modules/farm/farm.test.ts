import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../../core/db.js';
import { as, farmWithTeam, resetDb } from '../../test/helpers.js';

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

describe('GET /api/v1/farm', () => {
  it('is readable by every role', async () => {
    const team = await farmWithTeam();
    for (const user of [team.owner, team.manager, team.worker]) {
      const res = await as(user.token).get('/api/v1/farm');
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({
        name: 'Test Farm',
        eggsPerTray: 30,
        feedTrackingEnabled: false,
      });
    }
  });
});

describe('PATCH /api/v1/farm', () => {
  it('lets the owner turn on feed tracking and rename the farm', async () => {
    const team = await farmWithTeam();
    const res = await as(team.owner.token)
      .patch('/api/v1/farm')
      .send({ feedTrackingEnabled: true, name: 'Sunrise Layers' });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ feedTrackingEnabled: true, name: 'Sunrise Layers' });
  });

  it('is refused for managers and workers', async () => {
    const team = await farmWithTeam();
    for (const user of [team.manager, team.worker]) {
      const res = await as(user.token).patch('/api/v1/farm').send({ feedTrackingEnabled: true });
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    }
  });

  it('rejects empty, unknown or invalid changes', async () => {
    const team = await farmWithTeam();
    const owner = as(team.owner.token);
    expect((await owner.patch('/api/v1/farm').send({})).status).toBe(400);
    expect((await owner.patch('/api/v1/farm').send({ currency: 'USD' })).status).toBe(400);
    expect((await owner.patch('/api/v1/farm').send({ eggsPerTray: 0 })).status).toBe(400);
    expect((await owner.patch('/api/v1/farm').send({ defaultLanguage: 'lg' })).status).toBe(400);
  });

  it('gives the farm a new sync number so phones download the change', async () => {
    const team = await farmWithTeam();
    const before = await prisma.farm.findFirstOrThrow();
    await as(team.owner.token).patch('/api/v1/farm').send({ feedTrackingEnabled: true });
    const after = await prisma.farm.findFirstOrThrow();
    expect(after.syncSeq).toBeGreaterThan(before.syncSeq);
  });
});
