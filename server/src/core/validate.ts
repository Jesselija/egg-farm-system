import type { Request } from 'express';
import { z } from 'zod';
import { AppError } from './errors.js';

/**
 * Checks `data` against a Zod schema and returns the cleaned, typed result.
 * On failure throws VALIDATION_FAILED with one entry per invalid field.
 *
 * Every route calls this on its body / query / params before doing anything else.
 */
export function parse<T extends z.ZodType>(schema: T, data: unknown): z.output<T> {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new AppError(
      'VALIDATION_FAILED',
      'Some fields are invalid.',
      result.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    );
  }
  return result.data;
}

/** UUID string (phones create record IDs with crypto.randomUUID()). */
export const uuidSchema = z.uuid({ message: 'Must be a valid ID' });

/** The phone's device ID, created once and kept in its local database. */
export const deviceIdSchema = z.uuid({ message: 'Must be a valid device ID' });

/** Route parameter `:id`. */
export const idParamSchema = z.strictObject({ id: uuidSchema });

/** Reads the optional X-Device-Id header. Returns null if missing or not a UUID. */
export function readDeviceId(req: Request): string | null {
  const value = req.get('x-device-id');
  if (!value) return null;
  return deviceIdSchema.safeParse(value).success ? value : null;
}
