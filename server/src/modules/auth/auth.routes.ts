import { Router, type Request } from 'express';
import { getAuth, requireAuth } from '../../core/auth.js';
import { AppError } from '../../core/errors.js';
import { parse, readDeviceId } from '../../core/validate.js';
import { toFarmDto } from '../farm/farm.dto.js';
import { toUserDto } from '../users/users.dto.js';
import { clearRefreshCookie, readRefreshCookie, setRefreshCookie } from './auth.cookies.js';
import { changePinBodySchema, loginBodySchema } from './auth.schemas.js';
import * as authService from './auth.service.js';

export const authRouter = Router();

function requestMeta(req: Request): authService.RequestMeta {
  return { ipAddress: req.ip ?? null, userAgent: req.get('user-agent') ?? null };
}

/** POST /api/v1/auth/login — phone + PIN. */
authRouter.post('/auth/login', async (req, res) => {
  const body = parse(loginBodySchema, req.body);
  const { session, user, farm } = await authService.login(body, requestMeta(req));
  setRefreshCookie(res, session.refreshToken);
  res.json({
    data: {
      accessToken: session.accessToken,
      expiresIn: session.expiresIn,
      user: toUserDto(user),
      farm: toFarmDto(farm),
    },
  });
});

/** POST /api/v1/auth/refresh — new access token from the cookie. */
authRouter.post('/auth/refresh', async (req, res) => {
  try {
    const session = await authService.refresh(readRefreshCookie(req), readDeviceId(req));
    setRefreshCookie(res, session.refreshToken);
    res.json({ data: { accessToken: session.accessToken, expiresIn: session.expiresIn } });
  } catch (error) {
    // Only clear the cookie when the user must log in again. For other refresh errors a
    // parallel request may already have set a newer cookie, which must be kept.
    if (error instanceof AppError && error.code === 'ACCOUNT_INACTIVE') {
      clearRefreshCookie(res);
    }
    throw error;
  }
});

/** POST /api/v1/auth/logout — revoke this phone's login. */
authRouter.post('/auth/logout', async (req, res) => {
  await authService.logout(readRefreshCookie(req));
  clearRefreshCookie(res);
  res.status(204).end();
});

/** GET /api/v1/auth/me — current user and farm. */
authRouter.get('/auth/me', requireAuth({ allowPinChange: true }), async (req, res) => {
  const { user, farm } = await authService.getMe(getAuth(req).userId);
  res.json({ data: { user: toUserDto(user), farm: toFarmDto(farm) } });
});

/** POST /api/v1/auth/change-pin — change own PIN. */
authRouter.post('/auth/change-pin', requireAuth({ allowPinChange: true }), async (req, res) => {
  const body = parse(changePinBodySchema, req.body);
  await authService.changePin(getAuth(req).userId, body, readRefreshCookie(req));
  res.json({ data: { ok: true } });
});
