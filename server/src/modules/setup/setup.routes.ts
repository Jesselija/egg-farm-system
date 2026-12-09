import { Router } from 'express';
import { parse } from '../../core/validate.js';
import { setRefreshCookie } from '../auth/auth.cookies.js';
import { toFarmDto } from '../farm/farm.dto.js';
import { toUserDto } from '../users/users.dto.js';
import { setupBodySchema } from './setup.schemas.js';
import { needsSetup, runSetup } from './setup.service.js';

export const setupRouter = Router();

/** GET /api/v1/setup/status — public. */
setupRouter.get('/setup/status', async (_req, res) => {
  res.json({ data: { needsSetup: await needsSetup() } });
});

/** POST /api/v1/setup — public, works only while no owner exists. */
setupRouter.post('/setup', async (req, res) => {
  const body = parse(setupBodySchema, req.body);
  const { session, user, farm } = await runSetup(body, req.get('user-agent') ?? null);
  setRefreshCookie(res, session.refreshToken);
  res.status(201).json({
    data: {
      accessToken: session.accessToken,
      expiresIn: session.expiresIn,
      user: toUserDto(user),
      farm: toFarmDto(farm),
    },
  });
});
