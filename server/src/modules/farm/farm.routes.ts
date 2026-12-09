import { Router } from 'express';
import { getAuth, requireAuth, requireRole } from '../../core/auth.js';
import { parse } from '../../core/validate.js';
import { toFarmDto } from './farm.dto.js';
import { updateFarmBodySchema } from './farm.schemas.js';
import { getFarm, updateFarm } from './farm.service.js';

export const farmRouter = Router();

/** GET /api/v1/farm — all roles. */
farmRouter.get('/farm', requireAuth(), async (req, res) => {
  const farm = await getFarm(getAuth(req).farmId);
  res.json({ data: toFarmDto(farm) });
});

/** PATCH /api/v1/farm — owner only. */
farmRouter.patch('/farm', requireAuth(), requireRole('OWNER'), async (req, res) => {
  const body = parse(updateFarmBodySchema, req.body);
  const auth = getAuth(req);
  const farm = await updateFarm(auth.farmId, body, auth.deviceId);
  res.json({ data: toFarmDto(farm) });
});
