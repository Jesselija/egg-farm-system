import { Router } from 'express';
import { getAuth, requireAuth, requireRole } from '../../core/auth.js';
import { idParamSchema, parse } from '../../core/validate.js';
import { toHouseDto } from './houses.dto.js';
import { createHouseBodySchema, updateHouseBodySchema } from './houses.schemas.js';
import * as housesService from './houses.service.js';

export const housesRouter = Router();

/** GET /api/v1/houses — all roles. */
housesRouter.get('/houses', requireAuth(), async (req, res) => {
  const houses = await housesService.listHouses(getAuth(req).farmId);
  res.json({ data: houses.map(toHouseDto) });
});

/** POST /api/v1/houses — owner, manager. */
housesRouter.post('/houses', requireAuth(), requireRole('OWNER', 'MANAGER'), async (req, res) => {
  const body = parse(createHouseBodySchema, req.body);
  const house = await housesService.createHouse(getAuth(req), body);
  res.status(201).json({ data: toHouseDto(house) });
});

/** PATCH /api/v1/houses/:id — owner, manager. */
housesRouter.patch(
  '/houses/:id',
  requireAuth(),
  requireRole('OWNER', 'MANAGER'),
  async (req, res) => {
    const { id } = parse(idParamSchema, req.params);
    const body = parse(updateHouseBodySchema, req.body);
    const house = await housesService.updateHouse(getAuth(req), id, body);
    res.json({ data: toHouseDto(house) });
  },
);
