import { z } from 'zod';
import { AppError } from './errors.js';

/**
 * Cursor pagination for daily-record lists (API design, section 1.2).
 *
 * Lists are ordered newest first by (record date, created time, id). The cursor is
 * the position of the last row on the page, so the next page starts right after it
 * even if new rows were added in between.
 */

export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 200;

/** `?limit=` — 1 to 200, default 50. */
export const limitSchema = z.coerce
  .number()
  .int('Limit must be a whole number')
  .min(1, 'Limit must be at least 1')
  .max(MAX_PAGE_SIZE, `Limit can be at most ${MAX_PAGE_SIZE}`)
  .default(DEFAULT_PAGE_SIZE);

/** `?cursor=` — opaque string from the previous page. */
export const cursorSchema = z.string().min(1).max(300).optional();

export interface PageCursor {
  /** Record date, "YYYY-MM-DD". */
  date: string;
  /** created_at as ISO timestamp. */
  createdAt: string;
  /** Record ID. */
  id: string;
}

const cursorShape = z.strictObject({
  d: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  c: z.iso.datetime(),
  i: z.uuid(),
});

export function encodeCursor(cursor: PageCursor): string {
  const json = JSON.stringify({ d: cursor.date, c: cursor.createdAt, i: cursor.id });
  return Buffer.from(json, 'utf8').toString('base64url');
}

/** Decodes a cursor; throws VALIDATION_FAILED if it was tampered with or is malformed. */
export function decodeCursor(value: string): PageCursor {
  try {
    const parsed = cursorShape.parse(JSON.parse(Buffer.from(value, 'base64url').toString('utf8')));
    return { date: parsed.d, createdAt: parsed.c, id: parsed.i };
  } catch {
    throw new AppError('VALIDATION_FAILED', 'Some fields are invalid.', [
      { path: 'cursor', message: 'Invalid cursor' },
    ]);
  }
}

export interface Page<T> {
  rows: T[];
  nextCursor: string | null;
  hasMore: boolean;
}

/**
 * Turns `limit + 1` fetched rows into one page. Fetching one extra row tells us
 * whether another page exists without a second COUNT query.
 */
export function toPage<T>(fetched: T[], limit: number, cursorOf: (row: T) => PageCursor): Page<T> {
  const hasMore = fetched.length > limit;
  const rows = hasMore ? fetched.slice(0, limit) : fetched;
  const last = rows[rows.length - 1];
  return {
    rows,
    hasMore,
    nextCursor: hasMore && last ? encodeCursor(cursorOf(last)) : null,
  };
}
