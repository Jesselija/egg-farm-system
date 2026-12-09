import type { UserRole } from '../generated/prisma/client.js';
import { addDays, daysBetween, fromDbDate, todayInFarmTz } from './dates.js';
import { AppError } from './errors.js';

/**
 * Date rules shared by all daily records (eggs, mortality, health, feed).
 * "Today" is always the farm's date in East Africa Time (BR-7).
 */

/** A worker may enter records for today and the 3 days before (requirements, Step a). */
export const WORKER_ENTRY_DAYS = 3;

/** A worker can see the last 7 days of history (API design, section 3). */
export const WORKER_HISTORY_DAYS = 7;

function outOfRange(message: string, field: string): AppError {
  return new AppError('DATE_OUT_OF_RANGE', message, [{ path: field, message }]);
}

/** Throws DATE_OUT_OF_RANGE if `date` is after today. */
export function assertNotFuture(
  date: string,
  field: string,
  today: string = todayInFarmTz(),
): void {
  if (daysBetween(date, today) > 0) throw outOfRange('The date cannot be in the future.', field);
}

interface EntryDateInput {
  date: string;
  field: string;
  role: UserRole;
  /** The flock's placement date (DATE column). Records before it make no sense. */
  placementDate: Date;
  today?: string;
}

/**
 * Checks the date of a new daily record:
 * - not in the future,
 * - not before the flock arrived,
 * - for workers, no older than WORKER_ENTRY_DAYS.
 */
export function assertEntryDate({
  date,
  field,
  role,
  placementDate,
  today = todayInFarmTz(),
}: EntryDateInput): void {
  assertNotFuture(date, field, today);
  if (daysBetween(date, fromDbDate(placementDate)) < 0) {
    throw outOfRange('The date is before this flock arrived on the farm.', field);
  }
  if (role === 'WORKER' && daysBetween(today, date) > WORKER_ENTRY_DAYS) {
    throw outOfRange(
      `Workers can only enter records for the last ${WORKER_ENTRY_DAYS} days. Ask the manager to add older records.`,
      field,
    );
  }
}

/**
 * The earliest date a user may read. Workers are limited to the last
 * WORKER_HISTORY_DAYS days; owners and managers have no limit (returns `from`).
 */
export function historyStart(
  role: UserRole,
  from: string | undefined,
  today: string = todayInFarmTz(),
): string | undefined {
  if (role !== 'WORKER') return from;
  const earliest = addDays(today, -WORKER_HISTORY_DAYS);
  return from && from > earliest ? from : earliest;
}
