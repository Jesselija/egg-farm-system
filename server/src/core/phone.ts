import { z } from 'zod';

/**
 * Converts a Ugandan mobile number typed in any common way to the stored form
 * `+2567XXXXXXXX`. Returns null if it is not a valid Ugandan mobile number.
 *
 * Accepted examples: "0772123456", "0772 123 456", "+256772123456",
 * "256772123456", "772123456", "+256-772-123-456".
 */
export function normalizeUgPhone(input: string): string | null {
  const digits = input.replace(/[\s\-().]/g, '');
  let local: string;

  if (/^\+256\d+$/.test(digits)) local = digits.slice(4);
  else if (/^256\d+$/.test(digits)) local = digits.slice(3);
  else if (/^0\d+$/.test(digits)) local = digits.slice(1);
  else if (/^\d+$/.test(digits)) local = digits;
  else return null;

  // Ugandan mobile numbers: 9 digits after the country code, starting with 7.
  if (!/^7\d{8}$/.test(local)) return null;
  return `+256${local}`;
}

/** Zod schema that accepts any common format and outputs `+2567XXXXXXXX`. */
export const ugPhoneSchema = z
  .string()
  .trim()
  .max(20)
  .transform((value, ctx) => {
    const normalized = normalizeUgPhone(value);
    if (!normalized) {
      ctx.addIssue({
        code: 'custom',
        message: 'Enter a valid Ugandan mobile number, e.g. 0772 123 456',
      });
      return z.NEVER;
    }
    return normalized;
  });
