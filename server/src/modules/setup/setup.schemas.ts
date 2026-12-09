import { z } from 'zod';
import { ugPhoneSchema } from '../../core/phone.js';
import { newPinSchema } from '../../core/pin.js';
import { deviceIdSchema } from '../../core/validate.js';

export const setupBodySchema = z.strictObject({
  farm: z.strictObject({
    name: z.string().trim().min(2, 'Farm name is too short').max(120),
  }),
  owner: z.strictObject({
    fullName: z.string().trim().min(2, 'Name is too short').max(120),
    phone: ugPhoneSchema,
    pin: newPinSchema,
  }),
  deviceId: deviceIdSchema,
});

export type SetupBody = z.output<typeof setupBodySchema>;
