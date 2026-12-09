import { Router } from 'express';
import { getAuth, requireAuth, requireRole } from '../../core/auth.js';
import { datedListQuerySchema, deleteBodySchema } from '../../core/daily-records.js';
import { idParamSchema, parse } from '../../core/validate.js';
import { toHealthLogDto } from './health.dto.js';
import { createHealthBodySchema, updateHealthBodySchema } from './health.schemas.js';
import * as healthService from './health.service.js';

export const healthRouter = Router();

/** GET /api/v1/health-logs?flockId=&from=&to=&limit=&cursor= — all roles (workers: last 7 days). */
healthRouter.get('/health-logs', requireAuth(), async (req, res) => {
  const query = parse(datedListQuerySchema, req.query);
  const page = await healthService.listHealthLogs(getAuth(req), query);
  res.json({
    data: page.rows.map(toHealthLogDto),
    page: { nextCursor: page.nextCursor, hasMore: page.hasMore },
  });
});

/** POST /api/v1/health-logs — all roles (workers: observations only). 201 when saved, 200 for a safe resend. */
healthRouter.post('/health-logs', requireAuth(), async (req, res) => {
  const body = parse(createHealthBodySchema, req.body);
  const result = await healthService.createHealthLog(getAuth(req), body);
  res.status(result.created ? 201 : 200).json({ data: toHealthLogDto(result.record) });
});

/** PATCH /api/v1/health-logs/:id — owner, manager; reason required. */
healthRouter.patch(
  '/health-logs/:id',
  requireAuth(),
  requireRole('OWNER', 'MANAGER'),
  async (req, res) => {
    const { id } = parse(idParamSchema, req.params);
    const body = parse(updateHealthBodySchema, req.body);
    res.json({ data: toHealthLogDto(await healthService.updateHealthLog(getAuth(req), id, body)) });
  },
);

/** DELETE /api/v1/health-logs/:id — owner, manager; reason required. */
healthRouter.delete(
  '/health-logs/:id',
  requireAuth(),
  requireRole('OWNER', 'MANAGER'),
  async (req, res) => {
    const { id } = parse(idParamSchema, req.params);
    const body = parse(deleteBodySchema, req.body ?? {});
    await healthService.deleteHealthLog(getAuth(req), id, body);
    res.status(204).end();
  },
);
