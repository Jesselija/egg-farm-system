import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../../core/db.js';
import { app, resetDb, setupFarm } from '../../test/helpers.js';

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

const validBody = () => ({
  farm: { name: 'Sunrise Layers' },
  owner: { fullName: 'Farm Owner', phone: '0772 123 456', pin: '4829' },
  deviceId: randomUUID(),
});

describe('GET /api/v1/setup/status', () => {
  it('needs setup when no owner exists', async () => {
    const res = await request(app).get('/api/v1/setup/status');
    expect(res.status).toBe(200);
    expect(res.body.data.needsSetup).toBe(true);
  });

  it('does not need setup after it has run', async () => {
    await setupFarm();
    const res = await request(app).get('/api/v1/setup/status');
    expect(res.body.data.needsSetup).toBe(false);
  });
});

describe('POST /api/v1/setup', () => {
  it('creates the farm, the owner and default feed types, and logs in', async () => {
    const res = await request(app).post('/api/v1/setup').send(validBody());

    expect(res.status).toBe(201);
    expect(res.body.data.accessToken).toEqual(expect.any(String));
    expect(res.body.data.expiresIn).toBe(900);
    expect(res.body.data.user).toMatchObject({
      fullName: 'Farm Owner',
      phone: '+256772123456',
      role: 'OWNER',
      mustChangePin: false,
    });
    expect(res.body.data.user.pinHash).toBeUndefined();
    expect(res.body.data.farm).toMatchObject({
      name: 'Sunrise Layers',
      currency: 'UGX',
      eggsPerTray: 30,
      timezone: 'Africa/Kampala',
      feedTrackingEnabled: false,
    });

    const cookie = (res.headers['set-cookie'] as unknown as string[]).find((c) =>
      c.startsWith('rt='),
    );
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Strict');
    expect(cookie).toContain('Path=/api/v1/auth');

    const feedTypes = await prisma.feedType.findMany({ orderBy: { name: 'asc' } });
    expect(feedTypes.map((f) => f.name)).toEqual(['Chick Mash', 'Growers Mash', 'Layers Mash']);

    const farm = await prisma.farm.findFirstOrThrow();
    expect(farm.createdById).toBe(res.body.data.user.id);
  });

  it('refuses to run a second time', async () => {
    await setupFarm();
    const res = await request(app).post('/api/v1/setup').send(validBody());
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('SETUP_ALREADY_DONE');
  });

  it('only creates one owner when two setups arrive at once', async () => {
    const [a, b] = await Promise.all([
      request(app).post('/api/v1/setup').send(validBody()),
      request(app)
        .post('/api/v1/setup')
        .send({ ...validBody(), owner: { ...validBody().owner, phone: '0701555222' } }),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    expect(await prisma.user.count({ where: { role: 'OWNER' } })).toBe(1);
  });

  it('rejects an invalid phone number', async () => {
    const body = validBody();
    body.owner.phone = '12345';
    const res = await request(app).post('/api/v1/setup').send(body);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    expect(res.body.error.details[0].path).toBe('owner.phone');
  });

  it.each(['1234', '1111', '9876', '123', '12345', 'abcd'])(
    'rejects the weak or invalid PIN %s',
    async (pin) => {
      const body = validBody();
      body.owner.pin = pin;
      const res = await request(app).post('/api/v1/setup').send(body);
      expect(res.status).toBe(400);
      expect(res.body.error.details[0].path).toBe('owner.pin');
    },
  );

  it('rejects unknown fields', async () => {
    const res = await request(app)
      .post('/api/v1/setup')
      .send({ ...validBody(), role: 'OWNER' });
    expect(res.status).toBe(400);
  });
});
