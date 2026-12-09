import { z } from 'zod';
import { hasChange, reasonField } from '../../core/daily-records.js';
import { dateStringSchema } from '../../core/dates.js';
import { uuidSchema } from '../../core/validate.js';

// ---------- Feed types ----------

const feedTypeName = z.string().trim().min(1, 'Enter a feed name').max(60);

export const createFeedTypeBodySchema = z.strictObject({
  id: uuidSchema.optional(),
  name: feedTypeName,
});
export type CreateFeedTypeBody = z.output<typeof createFeedTypeBodySchema>;

export const updateFeedTypeBodySchema = z
  .strictObject({ name: feedTypeName, isActive: z.boolean() })
  .partial()
  .refine((body) => Object.keys(body).length > 0, 'Nothing to update');
export type UpdateFeedTypeBody = z.output<typeof updateFeedTypeBodySchema>;

// ---------- Feed logs ----------

/** Kilograms, more than 0, at most one decimal place (BR-10). */
export const quantityKgSchema = z
  .number()
  .positive('Quantity must be more than 0 kg')
  .max(100_000, 'Quantity is too large')
  .refine(
    (value) => Math.abs(value * 10 - Math.round(value * 10)) < 1e-6,
    'Use at most one decimal place',
  );

const notes = z.string().trim().max(500).nullable();

export const createFeedLogBodySchema = z.strictObject({
  id: uuidSchema,
  flockId: uuidSchema,
  feedTypeId: uuidSchema,
  logDate: dateStringSchema,
  quantityKg: quantityKgSchema,
  notes: notes.optional(),
});
export type CreateFeedLogBody = z.output<typeof createFeedLogBodySchema>;

export const updateFeedLogBodySchema = z
  .strictObject({
    feedTypeId: uuidSchema,
    logDate: dateStringSchema,
    quantityKg: quantityKgSchema,
    notes,
    reason: reasonField,
  })
  .partial()
  .refine(hasChange, 'Nothing to update');
export type UpdateFeedLogBody = z.output<typeof updateFeedLogBodySchema>;
