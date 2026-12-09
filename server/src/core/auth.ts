import type { Request, RequestHandler } from 'express';
import type { UserRole } from '../generated/prisma/client.js';
import { prisma } from './db.js';
import { AppError } from './errors.js';
import { verifyAccessToken } from './tokens.js';
import { readDeviceId } from './validate.js';

/** Who is making the request. Set by requireAuth on every protected route. */
export interface AuthContext {
  userId: string;
  farmId: string;
  role: UserRole;
  deviceId: string | null;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

interface RequireAuthOptions {
  /** Allow users who still have to change their temporary PIN (auth/me, change-pin). */
  allowPinChange?: boolean;
}

/**
 * Protects a route: requires a valid access token from an active user.
 *
 * The user is re-read from the database on every request, so deactivating a user or
 * changing their role takes effect immediately, not after the token expires.
 */
export function requireAuth(options: RequireAuthOptions = {}): RequestHandler {
  return async (req, _res, next) => {
    const header = req.get('authorization');
    if (!header?.startsWith('Bearer ')) {
      throw new AppError('UNAUTHENTICATED', 'Please log in.');
    }
    const payload = verifyAccessToken(header.slice('Bearer '.length));

    const user = await prisma.user.findFirst({
      where: { id: payload.sub, deletedAt: null },
      select: { id: true, farmId: true, role: true, isActive: true, mustChangePin: true },
    });
    if (!user) {
      throw new AppError('UNAUTHENTICATED', 'Please log in.');
    }
    if (!user.isActive) {
      throw new AppError('ACCOUNT_INACTIVE', 'This account has been deactivated.');
    }
    if (user.mustChangePin && !options.allowPinChange) {
      throw new AppError('PIN_CHANGE_REQUIRED', 'Please change your temporary PIN first.');
    }

    req.auth = {
      userId: user.id,
      farmId: user.farmId,
      role: user.role,
      deviceId: readDeviceId(req),
    };
    next();
  };
}

/** Allows the route only for the listed roles. Use after requireAuth. */
export function requireRole(...roles: UserRole[]): RequestHandler {
  return (req, _res, next) => {
    const auth = getAuth(req);
    if (!roles.includes(auth.role)) {
      throw new AppError('FORBIDDEN', 'You do not have permission to do this.');
    }
    next();
  };
}

/** Returns the auth context in a route handler (requireAuth must run first). */
export function getAuth(req: Request): AuthContext {
  if (!req.auth) {
    throw new AppError('UNAUTHENTICATED', 'Please log in.');
  }
  return req.auth;
}

/** True for owner and manager. */
export function isManagerOrOwner(role: UserRole): boolean {
  return role === 'OWNER' || role === 'MANAGER';
}
