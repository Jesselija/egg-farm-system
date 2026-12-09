import { z } from 'zod';
import { dateStringSchema } from '../../core/dates.js';
import { uuidSchema } from '../../core/validate.js';

const code = z.string().trim().min(1, 'Enter a batch name').max(40);
const breed = z.string().trim().max(80).nullable();
const source = z.string().trim().max(120).nullable();
const ageAtPlacementWeeks = z
  .number()
  .int('Age must be a whole number of weeks')
  .min(0, 'Age cannot be negative')
  .max(120, 'Age can be at most 120 weeks');
const initialCount = z
  .number()
  .int('Bird count must be a whole number')
  .positive('Bird count must be more than 0')
  .max(1_000_000);
const notes = z.string().trim().max(2000).nullable();

export const flockStageSchema = z.enum(['REARING', 'LAYING', 'CLOSED']);

export const listFlocksQuerySchema = z.strictObject({
  stage: flockStageSchema.optional(),
});

export const createFlockBodySchema = z.strictObject({
  // The phone may send its own ID so the flock keeps one ID everywhere.
  id: uuidSchema.optional(),
  houseId: uuidSchema,
  code,
  breed: breed.optional(),
  source: source.optional(),
  placementDate: dateStringSchema,
  ageAtPlacementWeeks: ageAtPlacementWeeks.default(0),
  initialCount,
  // A new flock is either chicks/growers or already laying; it cannot start closed.
  stage: z.enum(['REARING', 'LAYING']).default('REARING'),
  notes: notes.optional(),
});
export type CreateFlockBody = z.output<typeof createFlockBodySchema>;

export const updateFlockBodySchema = z
  .strictObject({
    houseId: uuidSchema,
    code,
    breed,
    source,
    placementDate: dateStringSchema,
    ageAtPlacementWeeks,
    initialCount,
    notes,
    // Required (checked in the service) when initialCount or placementDate changes.
    reason: z.string().max(500),
  })
  .partial()
  .refine((body) => Object.keys(body).some((key) => key !== 'reason'), 'Nothing to update');
export type UpdateFlockBody = z.output<typeof updateFlockBodySchema>;

export const changeStageBodySchema = z.strictObject({
  stage: flockStageSchema,
  closedReason: z.string().trim().min(3, 'Say why the flock is closed').max(200).optional(),
});
export type ChangeStageBody = z.output<typeof changeStageBodySchema>;
