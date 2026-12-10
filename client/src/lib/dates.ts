/**
 * Farm dates. "Today" is always the date in East Africa Time (BR-7), whatever the
 * phone's own time zone is. Calendar dates are strings like "2026-12-09".
 */

export const FARM_TIMEZONE = 'Africa/Kampala';

/** Today's date on the farm, e.g. "2026-12-09". */
export function todayInFarmTz(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: FARM_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** Current hour (0–23) on the farm. */
export function farmHour(now: Date = new Date()): number {
  const hour = new Intl.DateTimeFormat('en-GB', {
    timeZone: FARM_TIMEZONE,
    hour: '2-digit',
    hourCycle: 'h23',
  }).format(now);
  return Number(hour);
}

function toUtcDate(date: string): Date {
  return new Date(`${date}T00:00:00.000Z`);
}

/** addDays("2026-12-09", -3) → "2026-12-06". */
export function addDays(date: string, days: number): string {
  const d = toUtcDate(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Whole days from b to a: daysBetween("2026-12-09", "2026-12-06") → 3. */
export function daysBetween(a: string, b: string): number {
  return Math.round((toUtcDate(a).getTime() - toUtcDate(b).getTime()) / 86_400_000);
}

/** Current age in whole weeks (FR-3.4), the same calculation as the server. */
export function ageInWeeks(
  placementDate: string,
  ageAtPlacementWeeks: number,
  today: string,
): number {
  return ageAtPlacementWeeks + Math.floor(Math.max(0, daysBetween(today, placementDate)) / 7);
}

/** Morning before 12:00 farm time, Evening from 12:00 (FR-4.2). */
export function sessionForNow(now: Date = new Date()): 'MORNING' | 'EVENING' {
  return farmHour(now) < 12 ? 'MORNING' : 'EVENING';
}
