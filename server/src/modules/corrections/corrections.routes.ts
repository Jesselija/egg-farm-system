import { Router } from 'express';
import { getAuth, requireAuth, requireRole } from '../../core/auth.js';
import { parse } from '../../core/validate.js';
import { listCorrectionsQuerySchema } from './corrections.schemas.js';
import * as correctionsService from './corrections.service.js';

export const correctionsRouter = Router();

/** GET /api/v1/record-corrections?entity=&recordId=&limit=&cursor= — owner, manager. Read-only. */
correctionsRouter.get(
  '/record-corrections',
  requireAuth(),
  requireRole('OWNER', 'MANAGER'),
  async (req, res) => {
    const query = parse(listCorrectionsQuerySchema, req.query);
    const page = await correctionsService.listCorrections(getAuth(req).farmId, query);
    res.json({ data: page.rows, page: { nextCursor: page.nextCursor, hasMore: page.hasMore } });
  },
);
