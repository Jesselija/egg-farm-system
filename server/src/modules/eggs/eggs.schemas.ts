import { z } from 'zod';
import { dateStringSchema } from '../../core/dates.js';
import { datedListQuerySchema, type DatedListQuery } from '../../core/daily-records.js';
import { uuidSchema } from '../../core/validate.js';

/** Upper limit per session: far above any real collection, catches typing mistakes. */
export const MAX_EGGS_PER_SESSION = 100_000;

const eggCount = (label: string) =>
  z
    .number()
    .int(`${label} must be a whole number`)
    .min(0, `${label} must be 0 or more`)
    .max(MAX_EGGS_PER_SESSION, `${label} is too large`);

export const sessionSchema = z.enum(['MORNING', 'EVENING']);
const notes = z.string().trim().max(500).nullable();

export const createEggBodySchema = z.strictObject({
  // Created on the phone so the record keeps one ID offline and online.
  id: uuidSchema,
  flockId: uuidSchema,
  collectionDate: dateStringSchema,
  session: sessionSchema,
  healthyEggs: eggCount('Healthy eggs'),
  damagedEggs: eggCount('Damaged eggs'),
  notes: notes.optional(),
});
export type CreateEggBody = z.output<typeof createEggBodySchema>;

export const updateEggBodySchema = z
  .strictObject({
    collectionDate: dateStringSchema,
    session: sessionSchema,
    healthyEggs: eggCount('Healthy eggs'),
    damagedEggs: eggCount('Damaged eggs'),
    notes,
    // Always required for a correction; checked in the service so the app gets REASON_REQUIRED.
    reason: z.string().max(500),
  })
  .partial()
  .refine((body) => Object.keys(body).some((key) => key !== 'reason'), 'Nothing to update');
export type UpdateEggBody = z.output<typeof updateEggBodySchema>;

export const deleteEggBodySchema = z.strictObject({
  reason: z.string().max(500).optional(),
});
export type DeleteEggBody = z.output<typeof deleteEggBodySchema>;

export const listEggsQuerySchema = datedListQuerySchema;
export type ListEggsQuery = DatedListQuery;

export const summaryQuerySchema = z.strictObject({
  date: dateStringSchema.optional(),
});
