import { randomUUID } from 'node:crypto';
import type { Response } from 'supertest';
import request from 'supertest';
import { createApp } from '../app.js';
import { prisma } from '../core/db.js';
import { hashPin } from '../core/pin.js';
import type { UserRole } from '../generated/prisma/client.js';

export const app = createApp();

const ALL_TABLES = [
  'sync_cursors',
  'sync_conflicts',
  'record_corrections',
  'feed_logs',
  'feed_types',
  'health_logs',
  'mortality_logs',
  'egg_collections',
  'flocks',
  'houses',
  'login_attempts',
  'refresh_tokens',
  'users',
  'farms',
];

/**
 * Empties every table in the TEST database. TRUNCATE does not fire row triggers,
 * so the append-only rule on record_corrections does not block it.
 */
export async function resetDb(): Promise<void> {
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE ${ALL_TABLES.join(', ')} RESTART IDENTITY CASCADE`,
  );
}

export const OWNER_PHONE = '0772123456';
export const OWNER_PIN = '482913';

/** Runs first-time setup and returns the owner's session. */
export async function setupFarm(deviceId: string = randomUUID()) {
  const res = await request(app)
    .post('/api/v1/setup')
    .send({
      farm: { name: 'Test Farm' },
      owner: { fullName: 'Owner Person', phone: OWNER_PHONE, pin: OWNER_PIN },
      deviceId,
    });
  if (res.status !== 201) {
    throw new Error(`Setup failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return {
    accessToken: res.body.data.accessToken as string,
    cookie: refreshCookieFrom(res),
    farmId: res.body.data.farm.id as string,
    userId: res.body.data.user.id as string,
    deviceId,
  };
}

/** Creates a user directly in the database. */
export async function createUser(options: {
  farmId: string;
  role: UserRole;
  phone: string;
  pin: string;
  createdById: string;
  isActive?: boolean;
  mustChangePin?: boolean;
  fullName?: string;
}) {
  return prisma.user.create({
    data: {
      farmId: options.farmId,
      role: options.role,
      phone: options.phone,
      pinHash: await hashPin(options.pin),
      fullName: options.fullName ?? `${options.role} Person`,
      isActive: options.isActive ?? true,
      mustChangePin: options.mustChangePin ?? false,
      createdById: options.createdById,
    },
  });
}

/**
 * A farm with an owner, a manager and a worker, all logged in.
 * Phones: manager 0701111111, worker 0702222222. PINs: manager 248135, worker 105938.
 */
export async function farmWithTeam() {
  const owner = await setupFarm();
  const manager = await createUser({
    farmId: owner.farmId,
    role: 'MANAGER',
    phone: '+256701111111',
    pin: '248135',
    createdById: owner.userId,
    fullName: 'Manager Person',
  });
  const worker = await createUser({
    farmId: owner.farmId,
    role: 'WORKER',
    phone: '+256702222222',
    pin: '105938',
    createdById: owner.userId,
    fullName: 'Worker Person',
  });
  const managerLogin = await login('0701111111', '248135');
  const workerLogin = await login('0702222222', '105938');
  return {
    farmId: owner.farmId,
    owner: { id: owner.userId, token: owner.accessToken },
    manager: { id: manager.id, token: managerLogin.body.data.accessToken as string },
    worker: { id: worker.id, token: workerLogin.body.data.accessToken as string },
  };
}

/** Request builder with a Bearer token already set. */
export function as(token: string) {
  const auth = (r: request.Test) => r.set('Authorization', `Bearer ${token}`);
  return {
    get: (url: string) => auth(request(app).get(url)),
    post: (url: string) => auth(request(app).post(url)),
    patch: (url: string) => auth(request(app).patch(url)),
    delete: (url: string) => auth(request(app).delete(url)),
  };
}

/** Logs in through the API. */
export function login(phone: string, pin: string, deviceId: string = randomUUID()) {
  return request(app).post('/api/v1/auth/login').send({ phone, pin, deviceId });
}

/** Extracts "rt=..." from a response's Set-Cookie header (empty string if none). */
export function refreshCookieFrom(res: Response): string {
  const header = res.headers['set-cookie'] as unknown as string[] | undefined;
  const cookie = header?.find((c) => c.startsWith('rt='));
  return cookie ? cookie.split(';')[0]! : '';
}
