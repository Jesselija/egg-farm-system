import type { Farm, Prisma, User } from '../../generated/prisma/client.js';
import { prisma } from '../../core/db.js';
import { AppError } from '../../core/errors.js';
import { normalizeUgPhone } from '../../core/phone.js';
import { DUMMY_PIN_HASH, hashPin, verifyPin } from '../../core/pin.js';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  REFRESH_TOKEN_TTL_MS,
  generateRefreshToken,
  hashRefreshToken,
  signAccessToken,
} from '../../core/tokens.js';
import type { ChangePinBody, LoginBody } from './auth.schemas.js';

/** Login lockout: 5 wrong PINs within 15 minutes blocks the phone number for 15 minutes. */
export const MAX_FAILED_ATTEMPTS = 5;
export const LOCKOUT_WINDOW_MS = 15 * 60 * 1000;

/**
 * If a refresh token that was just rotated is used again within this time, it is
 * treated as two requests racing (e.g. two tabs) rather than theft.
 */
export const REFRESH_REUSE_GRACE_MS = 60 * 1000;

export interface RequestMeta {
  ipAddress: string | null;
  userAgent: string | null;
}

export interface Session {
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
}

type Db = Prisma.TransactionClient | typeof prisma;

/** Issues a new access token and a new refresh token for a user on a device. */
export async function createSession(
  db: Db,
  user: Pick<User, 'id' | 'farmId' | 'role'>,
  deviceId: string,
  userAgent: string | null,
): Promise<Session> {
  const refreshToken = generateRefreshToken();
  await db.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: hashRefreshToken(refreshToken),
      deviceId,
      userAgent: userAgent?.slice(0, 255) ?? null,
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
      createdById: user.id,
    },
  });
  return {
    accessToken: signAccessToken({ sub: user.id, farmId: user.farmId, role: user.role }),
    expiresIn: ACCESS_TOKEN_TTL_SECONDS,
    refreshToken,
  };
}

/** Throws TOO_MANY_ATTEMPTS if the phone number is locked out. */
async function assertNotLockedOut(phoneKey: string): Promise<void> {
  const now = Date.now();
  const windowStart = new Date(now - LOCKOUT_WINDOW_MS);

  // A successful login resets the count.
  const lastSuccess = await prisma.loginAttempt.findFirst({
    where: { phone: phoneKey, succeeded: true, createdAt: { gte: windowStart } },
    orderBy: { createdAt: 'desc' },
    select: { createdAt: true },
  });
  const countFrom = lastSuccess ? lastSuccess.createdAt : windowStart;

  const failures = await prisma.loginAttempt.findMany({
    where: { phone: phoneKey, succeeded: false, createdAt: { gt: countFrom } },
    orderBy: { createdAt: 'desc' },
    take: MAX_FAILED_ATTEMPTS,
    select: { createdAt: true },
  });

  const latest = failures[0];
  if (failures.length >= MAX_FAILED_ATTEMPTS && latest) {
    const blockedUntil = latest.createdAt.getTime() + LOCKOUT_WINDOW_MS;
    const retryAfterSeconds = Math.max(1, Math.ceil((blockedUntil - now) / 1000));
    const minutes = Math.ceil(retryAfterSeconds / 60);
    throw new AppError(
      'TOO_MANY_ATTEMPTS',
      `Too many tries. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
      { retryAfterSeconds },
    );
  }
}

async function recordAttempt(
  phoneKey: string,
  succeeded: boolean,
  userId: string | null,
  ipAddress: string | null,
): Promise<void> {
  await prisma.loginAttempt.create({
    data: {
      phone: phoneKey,
      succeeded,
      createdById: userId,
      ipAddress: ipAddress?.slice(0, 45) ?? null,
    },
  });
}

/** Phone + PIN login (FR-1.2, FR-1.7). */
export async function login(
  input: LoginBody,
  meta: RequestMeta,
): Promise<{ session: Session; user: User; farm: Farm }> {
  const phone = normalizeUgPhone(input.phone);
  const phoneKey = phone ?? input.phone.slice(0, 16);

  await assertNotLockedOut(phoneKey);

  const user = phone ? await prisma.user.findFirst({ where: { phone, deletedAt: null } }) : null;

  // Always run bcrypt, even for unknown phones, so timing reveals nothing.
  const pinOk = await verifyPin(input.pin, user?.pinHash ?? DUMMY_PIN_HASH);

  if (!user || !pinOk) {
    await recordAttempt(phoneKey, false, user?.id ?? null, meta.ipAddress);
    throw new AppError('INVALID_CREDENTIALS', 'Phone number or PIN is wrong.');
  }

  await recordAttempt(phoneKey, true, user.id, meta.ipAddress);

  if (!user.isActive) {
    throw new AppError('ACCOUNT_INACTIVE', 'This account has been deactivated.');
  }

  const [updatedUser, farm] = await Promise.all([
    prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } }),
    prisma.farm.findUniqueOrThrow({ where: { id: user.farmId } }),
  ]);
  const session = await createSession(prisma, updatedUser, input.deviceId, meta.userAgent);
  return { session, user: updatedUser, farm };
}

const unauthenticated = () =>
  new AppError('UNAUTHENTICATED', 'Your session has expired. Please log in again.');

/**
 * Exchanges a refresh token for a new access token and a new refresh token (rotation).
 * Re-using an old refresh token after the grace period is treated as theft: every
 * active login of that user on that device is revoked.
 */
export async function refresh(
  refreshToken: string | null,
  deviceIdHeader: string | null,
): Promise<Session> {
  if (!refreshToken) throw unauthenticated();

  const row = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashRefreshToken(refreshToken) },
    include: { user: true },
  });
  if (!row || row.deletedAt) throw unauthenticated();
  if (deviceIdHeader && deviceIdHeader !== row.deviceId) throw unauthenticated();

  const now = new Date();

  if (row.revokedAt) {
    const sinceRevoked = now.getTime() - row.revokedAt.getTime();
    if (row.replacedById && sinceRevoked > REFRESH_REUSE_GRACE_MS) {
      await prisma.refreshToken.updateMany({
        where: { userId: row.userId, deviceId: row.deviceId, revokedAt: null },
        data: { revokedAt: now },
      });
    }
    throw unauthenticated();
  }

  if (row.expiresAt <= now) throw unauthenticated();

  if (!row.user.isActive || row.user.deletedAt) {
    await prisma.refreshToken.update({ where: { id: row.id }, data: { revokedAt: now } });
    throw new AppError('ACCOUNT_INACTIVE', 'This account has been deactivated.');
  }

  return prisma.$transaction(async (tx) => {
    const session = await createSession(tx, row.user, row.deviceId, row.userAgent);
    const created = await tx.refreshToken.findUniqueOrThrow({
      where: { tokenHash: hashRefreshToken(session.refreshToken) },
      select: { id: true },
    });
    // Only succeeds if no other request rotated this token first.
    const rotated = await tx.refreshToken.updateMany({
      where: { id: row.id, revokedAt: null },
      data: { revokedAt: now, replacedById: created.id },
    });
    if (rotated.count === 0) throw unauthenticated();
    return session;
  });
}

/** Revokes the refresh token in the cookie (if any). Always succeeds. */
export async function logout(refreshToken: string | null): Promise<void> {
  if (!refreshToken) return;
  await prisma.refreshToken.updateMany({
    where: { tokenHash: hashRefreshToken(refreshToken), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

/** Returns the user and their farm (auth/me). */
export async function getMe(userId: string): Promise<{ user: User; farm: Farm }> {
  const user = await prisma.user.findFirstOrThrow({ where: { id: userId, deletedAt: null } });
  const farm = await prisma.farm.findUniqueOrThrow({ where: { id: user.farmId } });
  return { user, farm };
}

/**
 * Changes the user's own PIN (FR-1.5). Logs out every other phone of this user;
 * the phone making the change stays logged in.
 */
export async function changePin(
  userId: string,
  input: ChangePinBody,
  currentRefreshToken: string | null,
): Promise<void> {
  const user = await prisma.user.findFirstOrThrow({ where: { id: userId, deletedAt: null } });

  if (!(await verifyPin(input.currentPin, user.pinHash))) {
    throw new AppError('INVALID_CREDENTIALS', 'Current PIN is wrong.');
  }
  if (input.currentPin === input.newPin) {
    throw new AppError('VALIDATION_FAILED', 'Some fields are invalid.', [
      { path: 'newPin', message: 'New PIN must be different from the current PIN' },
    ]);
  }

  const pinHash = await hashPin(input.newPin);
  const keepHash = currentRefreshToken ? hashRefreshToken(currentRefreshToken) : null;

  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { pinHash, mustChangePin: false } }),
    prisma.refreshToken.updateMany({
      where: {
        userId: user.id,
        revokedAt: null,
        ...(keepHash ? { NOT: { tokenHash: keepHash } } : {}),
      },
      data: { revokedAt: new Date() },
    }),
  ]);
}
