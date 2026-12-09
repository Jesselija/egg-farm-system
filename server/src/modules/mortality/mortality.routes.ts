import { Router } from 'express';
import { getAuth, requireAuth, requireRole } from '../../core/auth.js';
import { datedListQuerySchema, deleteBodySchema } from '../../core/daily-records.js';
import { idParamSchema, parse } from '../../core/validate.js';
import { toMortalityLogDto } from './mortality.dto.js';
import { createMortalityBodySchema, updateMortalityBodySchema } from './mortality.schemas.js';
import * as mortalityService from './mortality.service.js';

export const mortalityRouter = Router();

/** GET /api/v1/mortality-logs?flockId=&from=&to=&limit=&cursor= — all roles (workers: last 7 days). */
mortalityRouter.get('/mortality-logs', requireAuth(), async (req, res) => {
  const query = parse(datedListQuerySchema, req.query);
  const page = await mortalityService.listMortalityLogs(getAuth(req), query);
  res.json({
    data: page.rows.map(toMortalityLogDto),
    page: { nextCursor: page.nextCursor, hasMore: page.hasMore },
  });
});

/** POST /api/v1/mortality-logs — all roles. 201 when saved, 200 for a safe resend. */
mortalityRouter.post('/mortality-logs', requireAuth(), async (req, res) => {
  const body = parse(createMortalityBodySchema, req.body);
  const result = await mortalityService.createMortalityLog(getAuth(req), body);
  res.status(result.created ? 201 : 200).json({ data: toMortalityLogDto(result.record) });
});

/** PATCH /api/v1/mortality-logs/:id — owner, manager; reason required. */
mortalityRouter.patch(
  '/mortality-logs/:id',
  requireAuth(),
  requireRole('OWNER', 'MANAGER'),
  async (req, res) => {
    const { id } = parse(idParamSchema, req.params);
    const body = parse(updateMortalityBodySchema, req.body);
    res.json({
      data: toMortalityLogDto(await mortalityService.updateMortalityLog(getAuth(req), id, body)),
    });
  },
);

/** DELETE /api/v1/mortality-logs/:id — owner, manager; reason required. */
mortalityRouter.delete(
  '/mortality-logs/:id',
  requireAuth(),
  requireRole('OWNER', 'MANAGER'),
  async (req, res) => {
    const { id } = parse(idParamSchema, req.params);
    const body = parse(deleteBodySchema, req.body ?? {});
    await mortalityService.deleteMortalityLog(getAuth(req), id, body);
    res.status(204).end();
  },
);
