import { createHash, randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { UserRole } from '../generated/prisma/client.js';
import { env } from './env.js';
import { AppError } from './errors.js';

/** Access tokens last 15 minutes (API design, section 2.1). */
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

/** Refresh tokens (the "stay logged in" cookie) last 30 days. */
export const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const ISSUER = 'egg-farm-api';
const AUDIENCE = 'egg-farm-app';

export interface AccessTokenPayload {
  sub: string;
  farmId: string;
  role: UserRole;
}

export function signAccessToken(payload: AccessTokenPayload): string {
  return jwt.sign({ farmId: payload.farmId, role: payload.role }, env.JWT_ACCESS_SECRET, {
    algorithm: 'HS256',
    subject: payload.sub,
    expiresIn: ACCESS_TOKEN_TTL_SECONDS,
    issuer: ISSUER,
    audience: AUDIENCE,
  });
}

/** Verifies an access token. Throws UNAUTHENTICATED if it is invalid or expired. */
export function verifyAccessToken(token: string): AccessTokenPayload {
  try {
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET, {
      algorithms: ['HS256'],
      issuer: ISSUER,
      audience: AUDIENCE,
    });
    if (typeof decoded === 'string' || typeof decoded.sub !== 'string') {
      throw new Error('Unexpected token payload');
    }
    return {
      sub: decoded.sub,
      farmId: String(decoded['farmId']),
      role: decoded['role'] as UserRole,
    };
  } catch {
    throw new AppError('UNAUTHENTICATED', 'Your session has expired. Please log in again.');
  }
}

/** A new random refresh token (256 bits). Only its hash is stored in the database. */
export function generateRefreshToken(): string {
  return randomBytes(32).toString('base64url');
}

/** SHA-256 hash of a refresh token, as stored in refresh_tokens.token_hash. */
export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
