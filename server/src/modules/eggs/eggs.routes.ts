import { Router } from 'express';
import { getAuth, requireAuth, requireRole } from '../../core/auth.js';
import { idParamSchema, parse } from '../../core/validate.js';
import { toEggCollectionDto } from './eggs.dto.js';
import {
  createEggBodySchema,
  deleteEggBodySchema,
  listEggsQuerySchema,
  summaryQuerySchema,
  updateEggBodySchema,
} from './eggs.schemas.js';
import * as eggsService from './eggs.service.js';

export const eggsRouter = Router();

/** GET /api/v1/egg-collections?flockId=&from=&to=&limit=&cursor= — all roles (workers: last 7 days). */
eggsRouter.get('/egg-collections', requireAuth(), async (req, res) => {
  const query = parse(listEggsQuerySchema, req.query);
  const page = await eggsService.listEggCollections(getAuth(req), query);
  res.json({
    data: page.rows.map(toEggCollectionDto),
    page: { nextCursor: page.nextCursor, hasMore: page.hasMore },
  });
});

/** GET /api/v1/egg-collections/summary?date= — all roles. */
eggsRouter.get('/egg-collections/summary', requireAuth(), async (req, res) => {
  const query = parse(summaryQuerySchema, req.query);
  res.json({ data: await eggsService.daySummary(getAuth(req), query.date) });
});

/** POST /api/v1/egg-collections — all roles. 201 when saved, 200 for a safe resend. */
eggsRouter.post('/egg-collections', requireAuth(), async (req, res) => {
  const body = parse(createEggBodySchema, req.body);
  const result = await eggsService.createEggCollection(getAuth(req), body);
  res.status(result.created ? 201 : 200).json({ data: toEggCollectionDto(result.record) });
});

/** PATCH /api/v1/egg-collections/:id — owner, manager; reason required. */
eggsRouter.patch(
  '/egg-collections/:id',
  requireAuth(),
  requireRole('OWNER', 'MANAGER'),
  async (req, res) => {
    const { id } = parse(idParamSchema, req.params);
    const body = parse(updateEggBodySchema, req.body);
    const record = await eggsService.updateEggCollection(getAuth(req), id, body);
    res.json({ data: toEggCollectionDto(record) });
  },
);

/** DELETE /api/v1/egg-collections/:id — owner, manager; reason required. */
eggsRouter.delete(
  '/egg-collections/:id',
  requireAuth(),
  requireRole('OWNER', 'MANAGER'),
  async (req, res) => {
    const { id } = parse(idParamSchema, req.params);
    const body = parse(deleteEggBodySchema, req.body ?? {});
    await eggsService.deleteEggCollection(getAuth(req), id, body);
    res.status(204).end();
  },
);
