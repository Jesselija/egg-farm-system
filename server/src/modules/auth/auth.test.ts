import { randomUUID } from 'node:crypto';
import express from 'express';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { requireAuth, requireRole } from '../../core/auth.js';
import { prisma } from '../../core/db.js';
import { errorHandler } from '../../core/errors.js';
import {
  OWNER_PHONE,
  OWNER_PIN,
  app,
  createUser,
  login,
  refreshCookieFrom,
  resetDb,
  setupFarm,
} from '../../test/helpers.js';
import { LOCKOUT_WINDOW_MS, REFRESH_REUSE_GRACE_MS } from './auth.service.js';

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

const WORKER_PHONE = '0701555222';
const WORKER_PIN = '105938';

async function farmWithWorker(overrides: { isActive?: boolean; mustChangePin?: boolean } = {}) {
  const owner = await setupFarm();
  const worker = await createUser({
    farmId: owner.farmId,
    role: 'WORKER',
    phone: '+256701555222',
    pin: WORKER_PIN,
    createdById: owner.userId,
    ...overrides,
  });
  return { owner, worker };
}

function refreshWith(cookie: string, deviceId?: string) {
  const req = request(app).post('/api/v1/auth/refresh').set('Cookie', cookie);
  return deviceId ? req.set('X-Device-Id', deviceId) : req;
}

describe('POST /api/v1/auth/login', () => {
  it('logs in with phone and PIN in any common phone format', async () => {
    await farmWithWorker();
    for (const phone of ['0701555222', '+256 701 555 222', '256701555222']) {
      const res = await login(phone, WORKER_PIN);
      expect(res.status).toBe(200);
      expect(res.body.data.user.role).toBe('WORKER');
      expect(res.body.data.farm.name).toBe('Test Farm');
      expect(refreshCookieFrom(res)).toMatch(/^rt=/);
    }
  });

  it('gives the same answer for a wrong PIN and an unknown phone', async () => {
    await farmWithWorker();
    const wrongPin = await login(WORKER_PHONE, '999999');
    const unknownPhone = await login('0788000000', WORKER_PIN);
    const badPhone = await login('hello', WORKER_PIN);
    for (const res of [wrongPin, unknownPhone, badPhone]) {
      expect(res.status).toBe(401);
      expect(res.body.error).toEqual({
        code: 'INVALID_CREDENTIALS',
        message: 'Phone number or PIN is wrong.',
      });
    }
  });

  it('locks the phone number after 5 wrong PINs, even if the 6th is right', async () => {
    await farmWithWorker();
    for (let i = 0; i < 5; i += 1) {
      expect((await login(WORKER_PHONE, '999999')).status).toBe(401);
    }
    const res = await login(WORKER_PHONE, WORKER_PIN);
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('TOO_MANY_ATTEMPTS');
    expect(res.body.error.details.retryAfterSeconds).toBeGreaterThan(800);
  });

  it('unlocks once the 15-minute window has passed', async () => {
    await farmWithWorker();
    for (let i = 0; i < 5; i += 1) await login(WORKER_PHONE, '999999');
    await prisma.loginAttempt.updateMany({
      data: { createdAt: new Date(Date.now() - LOCKOUT_WINDOW_MS - 1000) },
    });
    expect((await login(WORKER_PHONE, WORKER_PIN)).status).toBe(200);
  });

  it('resets the count after a successful login', async () => {
    await farmWithWorker();
    for (let i = 0; i < 4; i += 1) await login(WORKER_PHONE, '999999');
    expect((await login(WORKER_PHONE, WORKER_PIN)).status).toBe(200);
    for (let i = 0; i < 4; i += 1) await login(WORKER_PHONE, '999999');
    expect((await login(WORKER_PHONE, WORKER_PIN)).status).toBe(200);
  });

  it('refuses a deactivated user', async () => {
    await farmWithWorker({ isActive: false });
    const res = await login(WORKER_PHONE, WORKER_PIN);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_INACTIVE');
  });

  it('rejects a missing device ID', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ phone: OWNER_PHONE, pin: OWNER_PIN });
    expect(res.status).toBe(400);
  });
});

describe('POST /api/v1/auth/refresh', () => {
  it('issues a new access token and rotates the cookie', async () => {
    const owner = await setupFarm();
    const res = await refreshWith(owner.cookie, owner.deviceId);
    expect(res.status).toBe(200);
    expect(res.body.data.accessToken).toEqual(expect.any(String));
    const newCookie = refreshCookieFrom(res);
    expect(newCookie).toMatch(/^rt=/);
    expect(newCookie).not.toBe(owner.cookie);
    expect((await refreshWith(newCookie)).status).toBe(200);
  });

  it('rejects a missing cookie', async () => {
    const res = await request(app).post('/api/v1/auth/refresh');
    expect(res.status).toBe(401);
  });

  it('rejects a cookie used from a different device', async () => {
    const owner = await setupFarm();
    const res = await refreshWith(owner.cookie, randomUUID());
    expect(res.status).toBe(401);
  });

  it('treats quick re-use of an old cookie as a race and keeps the new login', async () => {
    const owner = await setupFarm();
    const newCookie = refreshCookieFrom(await refreshWith(owner.cookie));
    expect((await refreshWith(owner.cookie)).status).toBe(401);
    expect((await refreshWith(newCookie)).status).toBe(200);
  });

  it('treats later re-use of an old cookie as theft and logs the device out', async () => {
    const owner = await setupFarm();
    const newCookie = refreshCookieFrom(await refreshWith(owner.cookie));
    await prisma.refreshToken.updateMany({
      where: { revokedAt: { not: null } },
      data: { revokedAt: new Date(Date.now() - REFRESH_REUSE_GRACE_MS - 1000) },
    });
    expect((await refreshWith(owner.cookie)).status).toBe(401);
    expect((await refreshWith(newCookie)).status).toBe(401);
  });

  it('rejects an expired cookie', async () => {
    const owner = await setupFarm();
    await prisma.refreshToken.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await refreshWith(owner.cookie)).status).toBe(401);
  });

  it('refuses and clears the cookie for a deactivated user', async () => {
    const { worker } = await farmWithWorker();
    const cookie = refreshCookieFrom(await login(WORKER_PHONE, WORKER_PIN));
    await prisma.user.update({ where: { id: worker.id }, data: { isActive: false } });
    const res = await refreshWith(cookie);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_INACTIVE');
    expect(refreshCookieFrom(res)).toBe('rt=');
  });
});

describe('POST /api/v1/auth/logout', () => {
  it('revokes the login so the cookie no longer works', async () => {
    const owner = await setupFarm();
    const res = await request(app).post('/api/v1/auth/logout').set('Cookie', owner.cookie);
    expect(res.status).toBe(204);
    expect((await refreshWith(owner.cookie)).status).toBe(401);
  });

  it('succeeds even without a cookie', async () => {
    expect((await request(app).post('/api/v1/auth/logout')).status).toBe(204);
  });
});

describe('GET /api/v1/auth/me', () => {
  it('returns the user and farm', async () => {
    const owner = await setupFarm();
    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.user.role).toBe('OWNER');
    expect(res.body.data.farm.id).toBe(owner.farmId);
  });

  it.each([
    ['no header', undefined],
    ['a malformed token', 'Bearer not-a-token'],
    ['the wrong scheme', 'Basic abc'],
  ])('rejects %s', async (_label, header) => {
    const req = request(app).get('/api/v1/auth/me');
    const res = await (header ? req.set('Authorization', header) : req);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('is allowed for a user who still has a temporary PIN', async () => {
    await farmWithWorker({ mustChangePin: true });
    const token = (await login(WORKER_PHONE, WORKER_PIN)).body.data.accessToken;
    const res = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.user.mustChangePin).toBe(true);
  });
});

describe('POST /api/v1/auth/change-pin', () => {
  async function workerSession(mustChangePin = true) {
    await farmWithWorker({ mustChangePin });
    const res = await login(WORKER_PHONE, WORKER_PIN);
    return { token: res.body.data.accessToken as string, cookie: refreshCookieFrom(res) };
  }

  function changePin(session: { token: string; cookie: string }, body: object) {
    return request(app)
      .post('/api/v1/auth/change-pin')
      .set('Authorization', `Bearer ${session.token}`)
      .set('Cookie', session.cookie)
      .send(body);
  }

  it('changes the PIN, clears the temporary flag and keeps this phone logged in', async () => {
    const session = await workerSession();
    const otherPhone = refreshCookieFrom(await login(WORKER_PHONE, WORKER_PIN));

    const res = await changePin(session, { currentPin: WORKER_PIN, newPin: '731508' });
    expect(res.status).toBe(200);

    const user = await prisma.user.findFirstOrThrow({ where: { role: 'WORKER' } });
    expect(user.mustChangePin).toBe(false);
    expect((await login(WORKER_PHONE, '731508')).status).toBe(200);
    expect((await refreshWith(session.cookie)).status).toBe(200);
    expect((await refreshWith(otherPhone)).status).toBe(401);
  });

  it('rejects a wrong current PIN', async () => {
    const session = await workerSession();
    const res = await changePin(session, { currentPin: '000001', newPin: '731508' });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('rejects a weak new PIN', async () => {
    const session = await workerSession();
    const res = await changePin(session, { currentPin: WORKER_PIN, newPin: '123456' });
    expect(res.status).toBe(400);
  });

  it('rejects re-using the current PIN', async () => {
    const session = await workerSession();
    const res = await changePin(session, { currentPin: WORKER_PIN, newPin: WORKER_PIN });
    expect(res.status).toBe(400);
    expect(res.body.error.details[0].path).toBe('newPin');
  });
});

describe('requireAuth and requireRole', () => {
  // A small app with protected routes, standing in for the feature modules.
  const probe = express();
  probe.get('/any', requireAuth(), (_req, res) => {
    res.json({ ok: true });
  });
  probe.get('/managers', requireAuth(), requireRole('OWNER', 'MANAGER'), (_req, res) => {
    res.json({ ok: true });
  });
  probe.use(errorHandler);

  it('blocks users with a temporary PIN from normal routes', async () => {
    await farmWithWorker({ mustChangePin: true });
    const token = (await login(WORKER_PHONE, WORKER_PIN)).body.data.accessToken;
    const res = await request(probe).get('/any').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('PIN_CHANGE_REQUIRED');
  });

  it('blocks a deactivated user immediately, even with a valid token', async () => {
    const { worker } = await farmWithWorker();
    const token = (await login(WORKER_PHONE, WORKER_PIN)).body.data.accessToken;
    await prisma.user.update({ where: { id: worker.id }, data: { isActive: false } });
    const res = await request(probe).get('/any').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_INACTIVE');
  });

  it('enforces roles on the server', async () => {
    const { owner } = await farmWithWorker();
    const workerToken = (await login(WORKER_PHONE, WORKER_PIN)).body.data.accessToken;

    const asWorker = await request(probe)
      .get('/managers')
      .set('Authorization', `Bearer ${workerToken}`);
    expect(asWorker.status).toBe(403);
    expect(asWorker.body.error.code).toBe('FORBIDDEN');

    const asOwner = await request(probe)
      .get('/managers')
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(asOwner.status).toBe(200);
  });
});
