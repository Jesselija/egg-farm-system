import { z } from 'zod';
import { cursorSchema, limitSchema } from '../../core/pagination.js';
import { uuidSchema } from '../../core/validate.js';

export const correctableEntitySchema = z.enum([
  'egg_collections',
  'mortality_logs',
  'health_logs',
  'feed_logs',
  'flocks',
]);

/** `?entity=egg_collections&recordId=...&limit=&cursor=` — a record ID needs its entity. */
export const listCorrectionsQuerySchema = z
  .strictObject({
    entity: correctableEntitySchema.optional(),
    recordId: uuidSchema.optional(),
    limit: limitSchema,
    cursor: cursorSchema,
  })
  .refine((q) => !q.recordId || q.entity, {
    message: 'Give the entity together with the record ID',
    path: ['entity'],
  });
export type ListCorrectionsQuery = z.output<typeof listCorrectionsQuerySchema>;
