import { Router } from 'express';
import { getAuth, requireAuth, requireRole } from '../../core/auth.js';
import { datedListQuerySchema, deleteBodySchema } from '../../core/daily-records.js';
import { idParamSchema, parse } from '../../core/validate.js';
import { toFeedLogDto, toFeedTypeDto } from './feed.dto.js';
import {
  createFeedLogBodySchema,
  createFeedTypeBodySchema,
  updateFeedLogBodySchema,
  updateFeedTypeBodySchema,
} from './feed.schemas.js';
import * as feedService from './feed.service.js';

export const feedRouter = Router();

// ---------- Feed types: read all roles, write owner/manager. Not blocked by the switch,
// so the owner can prepare the list before switching feed tracking on. ----------

/** GET /api/v1/feed-types — all roles. */
feedRouter.get('/feed-types', requireAuth(), async (req, res) => {
  const rows = await feedService.listFeedTypes(getAuth(req).farmId);
  res.json({ data: rows.map(toFeedTypeDto) });
});

/** POST /api/v1/feed-types — owner, manager. */
feedRouter.post('/feed-types', requireAuth(), requireRole('OWNER', 'MANAGER'), async (req, res) => {
  const body = parse(createFeedTypeBodySchema, req.body);
  res
    .status(201)
    .json({ data: toFeedTypeDto(await feedService.createFeedType(getAuth(req), body)) });
});

/** PATCH /api/v1/feed-types/:id — owner, manager (name, isActive). */
feedRouter.patch(
  '/feed-types/:id',
  requireAuth(),
  requireRole('OWNER', 'MANAGER'),
  async (req, res) => {
    const { id } = parse(idParamSchema, req.params);
    const body = parse(updateFeedTypeBodySchema, req.body);
    res.json({ data: toFeedTypeDto(await feedService.updateFeedType(getAuth(req), id, body)) });
  },
);

// ---------- Feed logs: every route returns FEED_TRACKING_DISABLED while the switch is off. ----------

/** GET /api/v1/feed-logs?flockId=&from=&to=&limit=&cursor= — all roles (workers: last 7 days). */
feedRouter.get('/feed-logs', requireAuth(), async (req, res) => {
  await feedService.assertFeedTrackingOn(getAuth(req).farmId);
  const query = parse(datedListQuerySchema, req.query);
  const page = await feedService.listFeedLogs(getAuth(req), query);
  res.json({
    data: page.rows.map(toFeedLogDto),
    page: { nextCursor: page.nextCursor, hasMore: page.hasMore },
  });
});

/** POST /api/v1/feed-logs — all roles. 201 when saved, 200 for a safe resend. */
feedRouter.post('/feed-logs', requireAuth(), async (req, res) => {
  await feedService.assertFeedTrackingOn(getAuth(req).farmId);
  const body = parse(createFeedLogBodySchema, req.body);
  const result = await feedService.createFeedLog(getAuth(req), body);
  res.status(result.created ? 201 : 200).json({ data: toFeedLogDto(result.record) });
});

/** PATCH /api/v1/feed-logs/:id — owner, manager; reason required. */
feedRouter.patch(
  '/feed-logs/:id',
  requireAuth(),
  requireRole('OWNER', 'MANAGER'),
  async (req, res) => {
    await feedService.assertFeedTrackingOn(getAuth(req).farmId);
    const { id } = parse(idParamSchema, req.params);
    const body = parse(updateFeedLogBodySchema, req.body);
    res.json({ data: toFeedLogDto(await feedService.updateFeedLog(getAuth(req), id, body)) });
  },
);

/** DELETE /api/v1/feed-logs/:id — owner, manager; reason required. */
feedRouter.delete(
  '/feed-logs/:id',
  requireAuth(),
  requireRole('OWNER', 'MANAGER'),
  async (req, res) => {
    await feedService.assertFeedTrackingOn(getAuth(req).farmId);
    const { id } = parse(idParamSchema, req.params);
    const body = parse(deleteBodySchema, req.body ?? {});
    await feedService.deleteFeedLog(getAuth(req), id, body);
    res.status(204).end();
  },
);
