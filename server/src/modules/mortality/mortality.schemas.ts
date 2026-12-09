import { z } from 'zod';
import { hasChange, reasonField } from '../../core/daily-records.js';
import { dateStringSchema } from '../../core/dates.js';
import { uuidSchema } from '../../core/validate.js';

const count = z
  .number()
  .int('Number of birds must be a whole number')
  .positive('Number of birds must be at least 1')
  .max(1_000_000);
const type = z.enum(['DEATH', 'CULL']);
const cause = z.enum(['DISEASE', 'HEAT', 'PREDATOR', 'INJURY', 'UNKNOWN', 'OTHER']);
const notes = z.string().trim().max(500).nullable();

export const createMortalityBodySchema = z.strictObject({
  id: uuidSchema,
  flockId: uuidSchema,
  logDate: dateStringSchema,
  count,
  type,
  cause,
  notes: notes.optional(),
});
export type CreateMortalityBody = z.output<typeof createMortalityBodySchema>;

export const updateMortalityBodySchema = z
  .strictObject({ logDate: dateStringSchema, count, type, cause, notes, reason: reasonField })
  .partial()
  .refine(hasChange, 'Nothing to update');
export type UpdateMortalityBody = z.output<typeof updateMortalityBodySchema>;
