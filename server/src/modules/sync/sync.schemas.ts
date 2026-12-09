import { z } from 'zod';
import { deviceIdSchema } from '../../core/validate.js';

/** Daily records the phone writes offline and sends through push (API design 5.1). */
export const syncEntitySchema = z.enum([
  'egg_collections',
  'mortality_logs',
  'health_logs',
  'feed_logs',
]);
export type SyncEntity = z.output<typeof syncEntitySchema>;

/** Most outbox entries sent in one push. */
export const MAX_PUSH_CHANGES = 100;

const changeSchema = z.strictObject({
  /** The phone's outbox entry ID, echoed back so the phone knows which result is which. */
  opId: z.string().trim().min(1, 'opId is required').max(64),
  entity: syncEntitySchema,
  op: z.enum(['create', 'update', 'delete']),
  /** The record (create), or its id plus the changed fields (update), or just its id (delete). */
  record: z.record(z.string(), z.unknown()),
  /** Required for update and delete; checked per change so one missing reason rejects only that change. */
  reason: z.string().max(500).optional(),
});
export type SyncChange = z.output<typeof changeSchema>;

export const pushBodySchema = z
  .strictObject({
    deviceId: deviceIdSchema,
    changes: z
      .array(changeSchema)
      .min(1, 'Nothing to send')
      .max(MAX_PUSH_CHANGES, `Send at most ${MAX_PUSH_CHANGES} changes at a time`),
  })
  .refine((body) => new Set(body.changes.map((c) => c.opId)).size === body.changes.length, {
    message: 'Each opId must be unique',
    path: ['changes'],
  });
export type PushBody = z.output<typeof pushBodySchema>;

export const DEFAULT_PULL_LIMIT = 500;
export const MAX_PULL_LIMIT = 1000;

export const pullQuerySchema = z.strictObject({
  since: z.coerce
    .number()
    .int('since must be a whole number')
    .min(0)
    .max(Number.MAX_SAFE_INTEGER)
    .default(0),
  limit: z.coerce.number().int().min(1).max(MAX_PULL_LIMIT).default(DEFAULT_PULL_LIMIT),
});
export type PullQuery = z.output<typeof pullQuerySchema>;

export const conflictStatusSchema = z.enum(['PENDING', 'KEPT_EXISTING', 'REPLACED']);

export const listConflictsQuerySchema = z.strictObject({
  status: conflictStatusSchema.default('PENDING'),
});

export const resolveConflictBodySchema = z.strictObject({
  resolution: z.enum(['KEEP_EXISTING', 'REPLACE']),
  /** Required for REPLACE (it changes a saved record); optional for KEEP_EXISTING. */
  reason: z.string().max(500).optional(),
});
export type ResolveConflictBody = z.output<typeof resolveConflictBodySchema>;
