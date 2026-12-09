import { z } from 'zod';
import { uuidSchema } from '../../core/validate.js';

const name = z.string().trim().min(1, 'Enter a house name').max(60);
const capacity = z
  .number()
  .int()
  .positive('Capacity must be more than 0')
  .max(1_000_000)
  .nullable();
const notes = z.string().trim().max(2000).nullable();

export const createHouseBodySchema = z.strictObject({
  // The phone may send its own ID so the house keeps one ID everywhere.
  id: uuidSchema.optional(),
  name,
  capacity: capacity.optional(),
  notes: notes.optional(),
});
export type CreateHouseBody = z.output<typeof createHouseBodySchema>;

export const updateHouseBodySchema = z
  .strictObject({ name, capacity, notes })
  .partial()
  .refine((body) => Object.keys(body).length > 0, 'Nothing to update');
export type UpdateHouseBody = z.output<typeof updateHouseBodySchema>;
