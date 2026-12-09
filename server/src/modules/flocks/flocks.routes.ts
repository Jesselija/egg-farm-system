import { Router } from 'express';
import { getAuth, requireAuth, requireRole } from '../../core/auth.js';
import { idParamSchema, parse } from '../../core/validate.js';
import {
  changeStageBodySchema,
  createFlockBodySchema,
  listFlocksQuerySchema,
  updateFlockBodySchema,
} from './flocks.schemas.js';
import * as flocksService from './flocks.service.js';

export const flocksRouter = Router();

/** GET /api/v1/flocks?stage=LAYING — all roles. */
flocksRouter.get('/flocks', requireAuth(), async (req, res) => {
  const query = parse(listFlocksQuerySchema, req.query);
  res.json({ data: await flocksService.listFlocks(getAuth(req).farmId, query.stage) });
});

/** GET /api/v1/flocks/:id — all roles. */
flocksRouter.get('/flocks/:id', requireAuth(), async (req, res) => {
  const { id } = parse(idParamSchema, req.params);
  res.json({ data: await flocksService.getFlock(getAuth(req).farmId, id) });
});

/** POST /api/v1/flocks — owner, manager. */
flocksRouter.post('/flocks', requireAuth(), requireRole('OWNER', 'MANAGER'), async (req, res) => {
  const body = parse(createFlockBodySchema, req.body);
  res.status(201).json({ data: await flocksService.createFlock(getAuth(req), body) });
});

/** PATCH /api/v1/flocks/:id — owner, manager. */
flocksRouter.patch(
  '/flocks/:id',
  requireAuth(),
  requireRole('OWNER', 'MANAGER'),
  async (req, res) => {
    const { id } = parse(idParamSchema, req.params);
    const body = parse(updateFlockBodySchema, req.body);
    res.json({ data: await flocksService.updateFlock(getAuth(req), id, body) });
  },
);

/** POST /api/v1/flocks/:id/stage — owner, manager. */
flocksRouter.post(
  '/flocks/:id/stage',
  requireAuth(),
  requireRole('OWNER', 'MANAGER'),
  async (req, res) => {
    const { id } = parse(idParamSchema, req.params);
    const body = parse(changeStageBodySchema, req.body);
    res.json({ data: await flocksService.changeStage(getAuth(req), id, body) });
  },
);
