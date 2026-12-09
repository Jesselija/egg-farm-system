import { Router } from 'express';
import { getAuth, requireAuth, requireRole } from '../../core/auth.js';
import { idParamSchema, parse } from '../../core/validate.js';
import { listConflicts, resolveConflict } from './sync.conflicts.js';
import {
  listConflictsQuerySchema,
  pullQuerySchema,
  pushBodySchema,
  resolveConflictBodySchema,
} from './sync.schemas.js';
import * as syncService from './sync.service.js';

export const syncRouter = Router();

/** POST /api/v1/sync/push — all roles. Always 200; each change has its own result. */
syncRouter.post('/sync/push', requireAuth(), async (req, res) => {
  const body = parse(pushBodySchema, req.body);
  res.json({ data: await syncService.push(getAuth(req), body) });
});

/** GET /api/v1/sync/pull?since=&limit= — all roles. */
syncRouter.get('/sync/pull', requireAuth(), async (req, res) => {
  const query = parse(pullQuerySchema, req.query);
  const auth = getAuth(req);
  res.json({ data: await syncService.pull(auth, auth.deviceId, query) });
});

/** GET /api/v1/sync/conflicts?status=PENDING — owner, manager. */
syncRouter.get(
  '/sync/conflicts',
  requireAuth(),
  requireRole('OWNER', 'MANAGER'),
  async (req, res) => {
    const query = parse(listConflictsQuerySchema, req.query);
    res.json({ data: await listConflicts(getAuth(req).farmId, query.status) });
  },
);

/** POST /api/v1/sync/conflicts/:id/resolve — owner, manager. */
syncRouter.post(
  '/sync/conflicts/:id/resolve',
  requireAuth(),
  requireRole('OWNER', 'MANAGER'),
  async (req, res) => {
    const { id } = parse(idParamSchema, req.params);
    const body = parse(resolveConflictBodySchema, req.body);
    res.json({ data: await resolveConflict(getAuth(req), id, body) });
  },
);
