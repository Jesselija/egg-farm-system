import { z } from 'zod';

/**
 * Date helpers. All calendar dates ("collection date", "log date") are East Africa
 * Time dates written as "YYYY-MM-DD". In the database they are DATE columns, which
 * Prisma represents as a JavaScript Date at midnight UTC.
 */

export const FARM_TIMEZONE = 'Africa/Kampala';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Today's date in the farm's time zone, e.g. "2026-12-09". */
export function todayInFarmTz(now: Date = new Date(), timeZone: string = FARM_TIMEZONE): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** "2026-12-09" → Date at midnight UTC (what Prisma expects for a DATE column). */
export function toDbDate(date: string): Date {
  return new Date(`${date}T00:00:00.000Z`);
}

/** Date from a DATE column → "2026-12-09". */
export function fromDbDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Adds (or subtracts) whole days: addDays("2026-12-09", -3) → "2026-12-06". */
export function addDays(date: string, days: number): string {
  const d = toDbDate(date);
  d.setUTCDate(d.getUTCDate() + days);
  return fromDbDate(d);
}

/** Whole days from b to a: daysBetween("2026-12-09", "2026-12-06") → 3. */
export function daysBetween(a: string, b: string): number {
  return Math.round((toDbDate(a).getTime() - toDbDate(b).getTime()) / 86_400_000);
}

/** Zod schema for a real calendar date written as "YYYY-MM-DD". */
export const dateStringSchema = z
  .string()
  .regex(DATE_PATTERN, 'Date must look like 2026-12-09')
  .refine((value) => {
    const d = toDbDate(value);
    return !Number.isNaN(d.getTime()) && fromDbDate(d) === value;
  }, 'Not a real date');
