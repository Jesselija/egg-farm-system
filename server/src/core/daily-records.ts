import { z } from 'zod';
import type { UserRole } from '../generated/prisma/client.js';
import { dateStringSchema, fromDbDate, toDbDate } from './dates.js';
import { AppError } from './errors.js';
import { cursorSchema, decodeCursor, limitSchema, toPage, type Page } from './pagination.js';
import { historyStart } from './record-dates.js';
import { uuidSchema } from './validate.js';

/**
 * Pieces shared by every daily-record module (eggs, mortality, health, feed):
 * the list query, the worker history window, newest-first paging and safe resends.
 */

/** `?flockId=&from=&to=&limit=&cursor=` */
export const datedListQuerySchema = z
  .strictObject({
    flockId: uuidSchema.optional(),
    from: dateStringSchema.optional(),
    to: dateStringSchema.optional(),
    limit: limitSchema,
    cursor: cursorSchema,
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, {
    message: '"from" must be on or before "to"',
    path: ['from'],
  });
export type DatedListQuery = z.output<typeof datedListQuerySchema>;

/** The date filter for a list, with the worker 7-day limit applied. */
export interface ListWindow {
  /** Prisma filter for the record-date column, or undefined for no limit. */
  range: { gte?: Date; lte?: Date } | undefined;
  /** True when the window is empty (e.g. a worker asking only for old dates). */
  empty: boolean;
}

export function listWindow(role: UserRole, query: Pick<DatedListQuery, 'from' | 'to'>): ListWindow {
  const from = historyStart(role, query.from);
  if (from && query.to && from > query.to) return { range: undefined, empty: true };
  if (!from && !query.to) return { range: undefined, empty: false };
  return {
    range: {
      ...(from ? { gte: toDbDate(from) } : {}),
      ...(query.to ? { lte: toDbDate(query.to) } : {}),
    },
    empty: false,
  };
}

/** Sort order for lists: newest record date first, then newest saved, then ID. */
export function newestFirst<F extends string>(dateField: F) {
  return [
    { [dateField]: 'desc' } as Record<F, 'desc'>,
    { createdAt: 'desc' as const },
    { id: 'desc' as const },
  ];
}

/**
 * Where-conditions that start a page right after the cursor row. Cast the result
 * to the model's WhereInput[] at the call site.
 */
export function afterCursor(dateField: string, cursor: string): Record<string, unknown>[] {
  const c = decodeCursor(cursor);
  const date = toDbDate(c.date);
  const createdAt = new Date(c.createdAt);
  return [
    { [dateField]: { lt: date } },
    { [dateField]: date, createdAt: { lt: createdAt } },
    { [dateField]: date, createdAt, id: { lt: c.id } },
  ];
}

/** Turns `limit + 1` fetched rows into a page with the next cursor. */
export function pageOf<T extends { id: string; createdAt: Date }>(
  rows: T[],
  limit: number,
  dateOf: (row: T) => Date,
): Page<T> {
  return toPage(rows, limit, (row) => ({
    date: fromDbDate(dateOf(row)),
    createdAt: row.createdAt.toISOString(),
    id: row.id,
  }));
}

export const EMPTY_PAGE = { rows: [], nextCursor: null, hasMore: false } as const;

export interface CreateResult<T> {
  record: T;
  /** false when the same record (same ID and values) was already saved — a safe resend. */
  created: boolean;
}

/**
 * Handles a new record whose ID is already saved: if it is the same farm and the
 * same values, it is a resend after a lost reply; otherwise it is a clash.
 */
export function resolveResend<T extends { farmId: string }>(
  saved: T,
  farmId: string,
  isSame: (saved: T) => boolean,
): CreateResult<T> {
  if (saved.farmId === farmId && isSame(saved)) return { record: saved, created: false };
  throw new AppError('ALREADY_EXISTS', 'A different record with this ID already exists.');
}

/** Body of a DELETE on a daily record. The reason is checked in the service (REASON_REQUIRED). */
export const deleteBodySchema = z.strictObject({
  reason: z.string().max(500).optional(),
});
export type DeleteBody = z.output<typeof deleteBodySchema>;

/** `reason` field of a correction; checked in the service so the app gets REASON_REQUIRED. */
export const reasonField = z.string().max(500);

/** Refinement for PATCH bodies: at least one field other than `reason`. */
export const hasChange = (body: Record<string, unknown>) =>
  Object.keys(body).some((key) => key !== 'reason');
