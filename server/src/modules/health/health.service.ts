import type { HealthLog, HealthMethod, HealthType, Prisma } from '../../generated/prisma/client.js';
import type { AuthContext } from '../../core/auth.js';
import {
  changedFields,
  recordCorrection,
  requireReason,
  snapshot,
} from '../../core/corrections.js';
import {
  afterCursor,
  EMPTY_PAGE,
  listWindow,
  newestFirst,
  pageOf,
  resolveResend,
  type CreateResult,
  type DatedListQuery,
  type DeleteBody,
} from '../../core/daily-records.js';
import { prisma } from '../../core/db.js';
import { fromDbDate, toDbDate } from '../../core/dates.js';
import { AppError } from '../../core/errors.js';
import type { Page } from '../../core/pagination.js';
import { isUniqueViolation } from '../../core/prisma-errors.js';
import { assertEntryDate } from '../../core/record-dates.js';
import { assertNotClosed, getActiveFlock, touchFlock } from '../flocks/flocks.service.js';
import type { CreateHealthBody, UpdateHealthBody } from './health.schemas.js';

const RECORD_FIELDS = [
  'flockId',
  'logDate',
  'type',
  'product',
  'dose',
  'method',
  'withdrawalUntil',
  'notes',
] as const;

/** The content of a health record, used to check the rules on create and after a correction. */
interface HealthContent {
  logDate: string;
  type: HealthType;
  product: string | null;
  dose: string | null;
  method: HealthMethod | null;
  withdrawalUntil: string | null;
  notes: string | null;
}

function invalid(path: string, message: string): AppError {
  return new AppError('VALIDATION_FAILED', message, [{ path, message }]);
}

/**
 * Rules that depend on the type of record (API design 4.9):
 * - an observation must say what was seen, and has no withdrawal date;
 * - a vaccination or treatment must name the product;
 * - a withdrawal period cannot end before the record's date.
 */
function assertContentRules(content: HealthContent): void {
  if (content.type === 'OBSERVATION') {
    if (!content.notes) throw invalid('notes', 'Describe what you observed.');
    if (content.withdrawalUntil) {
      throw invalid('withdrawalUntil', 'An observation cannot have an egg-withdrawal date.');
    }
  }
  if ((content.type === 'VACCINATION' || content.type === 'TREATMENT') && !content.product) {
    throw invalid('product', 'Enter the vaccine or medicine name.');
  }
  if (content.withdrawalUntil && content.withdrawalUntil < content.logDate) {
    throw invalid('withdrawalUntil', 'The withdrawal end date cannot be before the record date.');
  }
}

function contentOf(row: HealthLog): HealthContent {
  return {
    logDate: fromDbDate(row.logDate),
    type: row.type,
    product: row.product,
    dose: row.dose,
    method: row.method,
    withdrawalUntil: row.withdrawalUntil ? fromDbDate(row.withdrawalUntil) : null,
    notes: row.notes,
  };
}

/** Empty text counts as "not given". */
const blankToNull = (value: string | null | undefined): string | null => (value ? value : null);

function sameAsSaved(saved: HealthLog, input: CreateHealthBody): boolean {
  const a = contentOf(saved);
  return (
    saved.flockId === input.flockId &&
    a.logDate === input.logDate &&
    a.type === input.type &&
    a.product === blankToNull(input.product) &&
    a.dose === blankToNull(input.dose) &&
    a.method === (input.method ?? null) &&
    a.withdrawalUntil === (input.withdrawalUntil ?? null) &&
    a.notes === blankToNull(input.notes)
  );
}

async function getActiveRecord(farmId: string, id: string): Promise<HealthLog> {
  const record = await prisma.healthLog.findFirst({ where: { id, farmId, deletedAt: null } });
  if (!record) throw new AppError('NOT_FOUND', 'Health record not found.');
  return record;
}

/** Saves a health record (FR-6). Workers may only record observations (FR-6.2). */
export async function createHealthLog(
  actor: AuthContext,
  input: CreateHealthBody,
): Promise<CreateResult<HealthLog>> {
  const sameId = await prisma.healthLog.findUnique({ where: { id: input.id } });
  if (sameId) return resolveResend(sameId, actor.farmId, (row) => sameAsSaved(row, input));

  if (actor.role === 'WORKER' && input.type !== 'OBSERVATION') {
    throw new AppError(
      'FORBIDDEN',
      'Workers can only record observations. Ask the manager to record treatments.',
    );
  }
  const content: HealthContent = {
    logDate: input.logDate,
    type: input.type,
    product: blankToNull(input.product),
    dose: blankToNull(input.dose),
    method: input.method ?? null,
    withdrawalUntil: input.withdrawalUntil ?? null,
    notes: blankToNull(input.notes),
  };
  assertContentRules(content);

  const flock = await getActiveFlock(prisma, actor.farmId, input.flockId);
  assertNotClosed(flock);
  assertEntryDate({
    date: input.logDate,
    field: 'logDate',
    role: actor.role,
    placementDate: flock.placementDate,
  });

  try {
    const record = await prisma.$transaction(async (tx) => {
      const created = await tx.healthLog.create({
        data: {
          id: input.id,
          farmId: actor.farmId,
          flockId: flock.id,
          logDate: toDbDate(content.logDate),
          type: content.type,
          product: content.product,
          dose: content.dose,
          method: content.method,
          withdrawalUntil: content.withdrawalUntil ? toDbDate(content.withdrawalUntil) : null,
          notes: content.notes,
          createdById: actor.userId,
          deviceId: actor.deviceId,
        },
      });
      await touchFlock(tx, flock.id);
      return created;
    });
    return { record, created: true };
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const raced = await prisma.healthLog.findUnique({ where: { id: input.id } });
    if (raced) return resolveResend(raced, actor.farmId, (row) => sameAsSaved(row, input));
    throw error;
  }
}

export async function listHealthLogs(
  actor: AuthContext,
  query: DatedListQuery,
): Promise<Page<HealthLog>> {
  const window = listWindow(actor.role, query);
  if (window.empty) return { ...EMPTY_PAGE, rows: [] };
  const rows = await prisma.healthLog.findMany({
    where: {
      farmId: actor.farmId,
      deletedAt: null,
      ...(query.flockId ? { flockId: query.flockId } : {}),
      ...(window.range ? { logDate: window.range } : {}),
      ...(query.cursor
        ? { AND: [{ OR: afterCursor('logDate', query.cursor) as Prisma.HealthLogWhereInput[] }] }
        : {}),
    },
    orderBy: newestFirst('logDate'),
    take: query.limit + 1,
  });
  return pageOf(rows, query.limit, (row) => row.logDate);
}

/** Manager/owner correction with a reason and history (BR-6). */
export async function updateHealthLog(
  actor: AuthContext,
  id: string,
  input: UpdateHealthBody,
): Promise<HealthLog> {
  const before = await getActiveRecord(actor.farmId, id);
  const flock = await getActiveFlock(prisma, actor.farmId, before.flockId);
  assertNotClosed(flock);
  const reason = requireReason(input.reason);

  const { reason: _ignored, ...changes } = input;
  const merged: HealthContent = { ...contentOf(before) };
  if (changes.logDate !== undefined) merged.logDate = changes.logDate;
  if (changes.type !== undefined) merged.type = changes.type;
  if (changes.product !== undefined) merged.product = blankToNull(changes.product);
  if (changes.dose !== undefined) merged.dose = blankToNull(changes.dose);
  if (changes.method !== undefined) merged.method = changes.method;
  if (changes.withdrawalUntil !== undefined) merged.withdrawalUntil = changes.withdrawalUntil;
  if (changes.notes !== undefined) merged.notes = blankToNull(changes.notes);
  assertContentRules(merged);

  const data = {
    logDate: toDbDate(merged.logDate),
    type: merged.type,
    product: merged.product,
    dose: merged.dose,
    method: merged.method,
    withdrawalUntil: merged.withdrawalUntil ? toDbDate(merged.withdrawalUntil) : null,
    notes: merged.notes,
  };
  const { oldValues, newValues } = changedFields(before, data, RECORD_FIELDS);
  if (Object.keys(newValues).length === 0) return before;
  if ('logDate' in newValues) {
    assertEntryDate({
      date: merged.logDate,
      field: 'logDate',
      role: actor.role,
      placementDate: flock.placementDate,
    });
  }

  return prisma.$transaction(async (tx) => {
    const updated = await tx.healthLog.update({
      where: { id: before.id },
      data: { ...data, deviceId: actor.deviceId },
    });
    await touchFlock(tx, flock.id);
    await recordCorrection(tx, {
      farmId: actor.farmId,
      entity: 'health_logs',
      recordId: before.id,
      action: 'UPDATE',
      oldValues,
      newValues,
      reason,
      userId: actor.userId,
      deviceId: actor.deviceId,
    });
    return updated;
  });
}

/** Manager/owner soft delete with a reason (BR-6, BR-8). */
export async function deleteHealthLog(
  actor: AuthContext,
  id: string,
  input: DeleteBody,
): Promise<void> {
  const before = await getActiveRecord(actor.farmId, id);
  const flock = await getActiveFlock(prisma, actor.farmId, before.flockId);
  assertNotClosed(flock);
  const reason = requireReason(input.reason);

  await prisma.$transaction(async (tx) => {
    const result = await tx.healthLog.updateMany({
      where: { id: before.id, deletedAt: null },
      data: { deletedAt: new Date(), deviceId: actor.deviceId },
    });
    if (result.count === 0) throw new AppError('NOT_FOUND', 'Health record not found.');
    await touchFlock(tx, flock.id);
    await recordCorrection(tx, {
      farmId: actor.farmId,
      entity: 'health_logs',
      recordId: before.id,
      action: 'DELETE',
      oldValues: snapshot(before, RECORD_FIELDS),
      newValues: null,
      reason,
      userId: actor.userId,
      deviceId: actor.deviceId,
    });
  });
}
