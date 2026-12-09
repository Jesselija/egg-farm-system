import { z } from 'zod';
import { ugPhoneSchema } from '../../core/phone.js';
import { newPinSchema } from '../../core/pin.js';

/** Roles that can be given through the Users screen (there is only ever one owner). */
const assignableRole = z.enum(['MANAGER', 'WORKER']);

export const listUsersQuerySchema = z.strictObject({
  includeInactive: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
});

export const createUserBodySchema = z.strictObject({
  fullName: z.string().trim().min(2, 'Name is too short').max(120),
  phone: ugPhoneSchema,
  role: assignableRole,
  temporaryPin: newPinSchema,
});
export type CreateUserBody = z.output<typeof createUserBodySchema>;

export const updateUserBodySchema = z
  .strictObject({
    fullName: z.string().trim().min(2, 'Name is too short').max(120),
    role: assignableRole,
    isActive: z.boolean(),
  })
  .partial()
  .refine((body) => Object.keys(body).length > 0, 'Nothing to update');
export type UpdateUserBody = z.output<typeof updateUserBodySchema>;

export const resetPinBodySchema = z.strictObject({
  temporaryPin: newPinSchema,
});
export type ResetPinBody = z.output<typeof resetPinBodySchema>;
