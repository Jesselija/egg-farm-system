import type { CookieOptions, Request, Response } from 'express';
import { env } from '../../core/env.js';
import { REFRESH_TOKEN_TTL_MS } from '../../core/tokens.js';

/** Name of the "stay logged in" cookie. */
export const REFRESH_COOKIE = 'rt';

/**
 * httpOnly: JavaScript in the page can never read it (protects against malicious scripts).
 * SameSite=Strict + path /api/v1/auth: only sent to the auth routes of this site.
 */
function cookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: 'strict',
    path: '/api/v1/auth',
  };
}

export function setRefreshCookie(res: Response, token: string): void {
  res.cookie(REFRESH_COOKIE, token, { ...cookieOptions(), maxAge: REFRESH_TOKEN_TTL_MS });
}

export function clearRefreshCookie(res: Response): void {
  res.clearCookie(REFRESH_COOKIE, cookieOptions());
}

export function readRefreshCookie(req: Request): string | null {
  const value: unknown = req.cookies?.[REFRESH_COOKIE];
  return typeof value === 'string' && value.length > 0 ? value : null;
}
