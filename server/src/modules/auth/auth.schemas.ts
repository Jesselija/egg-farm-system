import { z } from 'zod';
import { loginPinSchema, newPinSchema } from '../../core/pin.js';
import { deviceIdSchema } from '../../core/validate.js';

export const loginBodySchema = z.strictObject({
  // Not normalised here: an invalid phone must give the same answer as a wrong PIN.
  phone: z.string().trim().min(1, 'Enter your phone number').max(20),
  pin: loginPinSchema,
  deviceId: deviceIdSchema,
});
export type LoginBody = z.output<typeof loginBodySchema>;

export const changePinBodySchema = z.strictObject({
  currentPin: loginPinSchema,
  newPin: newPinSchema,
});
export type ChangePinBody = z.output<typeof changePinBodySchema>;
