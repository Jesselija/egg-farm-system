import type { Prisma } from '../generated/prisma/client.js';
import { AppError } from './errors.js';

/** Tables whose corrections are recorded (daily records). */
export type CorrectableEntity =
  'egg_collections' | 'mortality_logs' | 'health_logs' | 'feed_logs' | 'flocks';

/** Minimum length of a correction reason (also enforced by a database CHECK). */
export const MIN_REASON_LENGTH = 5;

/** Throws REASON_REQUIRED unless a usable reason was given. Returns the trimmed reason. */
export function requireReason(reason: string | undefined | null): string {
  const trimmed = (reason ?? '').trim();
  if (trimmed.length < MIN_REASON_LENGTH) {
    throw new AppError(
      'REASON_REQUIRED',
      `Please give a reason of at least ${MIN_REASON_LENGTH} characters.`,
    );
  }
  return trimmed.slice(0, 500);
}

type Plain = Record<string, unknown>;

/** Makes a value safe for a JSONB column (dates → "YYYY-MM-DD" or ISO, decimals → numbers). */
function toJsonValue(value: unknown): unknown {
  if (value instanceof Date) {
    const iso = value.toISOString();
    return iso.endsWith('T00:00:00.000Z') ? iso.slice(0, 10) : iso;
  }
  if (typeof value === 'bigint') return Number(value);
  if (value !== null && typeof value === 'object' && 'toNumber' in value) {
    return (value as { toNumber: () => number }).toNumber();
  }
  return value;
}

function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(toJsonValue(a)) === JSON.stringify(toJsonValue(b));
}

/**
 * Compares a record before and after a change and returns only the fields that changed.
 * `fields` lists which columns are compared (never IDs or timestamps).
 */
export function changedFields(
  before: Plain,
  after: Plain,
  fields: readonly string[],
): { oldValues: Plain; newValues: Plain } {
  const oldValues: Plain = {};
  const newValues: Plain = {};
  for (const field of fields) {
    if (!(field in after)) continue;
    if (!sameValue(before[field], after[field])) {
      oldValues[field] = toJsonValue(before[field]);
      newValues[field] = toJsonValue(after[field]);
    }
  }
  return { oldValues, newValues };
}

/** Picks the listed fields from a record, converted for JSON (used for DELETE history). */
export function snapshot(record: Plain, fields: readonly string[]): Plain {
  const out: Plain = {};
  for (const field of fields) out[field] = toJsonValue(record[field]);
  return out;
}

interface CorrectionInput {
  farmId: string;
  entity: CorrectableEntity;
  recordId: string;
  action: 'UPDATE' | 'DELETE';
  oldValues: Plain;
  newValues: Plain | null;
  reason: string;
  userId: string;
  deviceId: string | null;
}

/**
 * Writes one row to the append-only correction history. Must be called inside the
 * same transaction as the change itself, so a change can never be saved without
 * its history (BR-6).
 */
export async function recordCorrection(
  tx: Prisma.TransactionClient,
  input: CorrectionInput,
): Promise<void> {
  await tx.recordCorrection.create({
    data: {
      farmId: input.farmId,
      entity: input.entity,
      recordId: input.recordId,
      action: input.action,
      oldValues: input.oldValues as Prisma.InputJsonObject,
      newValues: (input.newValues ?? undefined) as Prisma.InputJsonObject | undefined,
      reason: input.reason,
      createdById: input.userId,
      deviceId: input.deviceId,
    },
  });
}
