import { z } from 'zod';
import { hasChange, reasonField } from '../../core/daily-records.js';
import { dateStringSchema } from '../../core/dates.js';
import { uuidSchema } from '../../core/validate.js';

export const healthTypeSchema = z.enum(['VACCINATION', 'TREATMENT', 'OBSERVATION', 'VET_VISIT']);
const method = z
  .enum(['DRINKING_WATER', 'INJECTION', 'EYE_DROP', 'SPRAY', 'FEED', 'OTHER'])
  .nullable();
const product = z.string().trim().max(120).nullable();
const dose = z.string().trim().max(60).nullable();
const withdrawalUntil = dateStringSchema.nullable();
const notes = z.string().trim().max(1000).nullable();

export const createHealthBodySchema = z.strictObject({
  id: uuidSchema,
  flockId: uuidSchema,
  logDate: dateStringSchema,
  type: healthTypeSchema,
  product: product.optional(),
  dose: dose.optional(),
  method: method.optional(),
  withdrawalUntil: withdrawalUntil.optional(),
  notes: notes.optional(),
});
export type CreateHealthBody = z.output<typeof createHealthBodySchema>;

export const updateHealthBodySchema = z
  .strictObject({
    logDate: dateStringSchema,
    type: healthTypeSchema,
    product,
    dose,
    method,
    withdrawalUntil,
    notes,
    reason: reasonField,
  })
  .partial()
  .refine(hasChange, 'Nothing to update');
export type UpdateHealthBody = z.output<typeof updateHealthBodySchema>;
