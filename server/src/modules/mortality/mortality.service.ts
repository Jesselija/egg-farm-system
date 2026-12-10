import type { MortalityLog, Prisma } from '../../generated/prisma/client.js';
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
import {
  assertNotClosed,
  getActiveFlock,
  getLiveCount,
  lockFlock,
  touchFlock,
} from '../flocks/flocks.service.js';
import type { CreateMortalityBody, UpdateMortalityBody } from './mortality.schemas.js';

const RECORD_FIELDS = ['flockId', 'logDate', 'count', 'type', 'cause', 'notes'] as const;

function tooMany(live: number): AppError {
  return new AppError(
    'LIVE_COUNT_EXCEEDED',
    `This flock only has ${live} live birds, so the number cannot be higher than that.`,
  );
}

function sameAsSaved(saved: MortalityLog, input: CreateMortalityBody): boolean {
  return (
    saved.flockId === input.flockId &&
    fromDbDate(saved.logDate) === input.logDate &&
    saved.count === input.count &&
    saved.type === input.type &&
    saved.cause === input.cause &&
    (saved.notes ?? null) === (input.notes ?? null)
  );
}

async function getActiveRecord(farmId: string, id: string): Promise<MortalityLog> {
  const record = await prisma.mortalityLog.findFirst({ where: { id, farmId, deletedAt: null } });
  if (!record) throw new AppError('NOT_FOUND', 'Mortality record not found.');
  return record;
}

/**
 * Saves a death or cull (FR-5). The number of birds cannot be more than the live
 * count (FR-5.2); the flock row is locked while checking so this holds even when
 * two phones sync at the same moment.
 */
export async function createMortalityLog(
  actor: AuthContext,
  input: CreateMortalityBody,
): Promise<CreateResult<MortalityLog>> {
  const sameId = await prisma.mortalityLog.findUnique({ where: { id: input.id } });
  if (sameId) return resolveResend(sameId, actor.farmId, (row) => sameAsSaved(row, input));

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
      await lockFlock(tx, flock.id);
      const live = await getLiveCount(tx, flock);
      if (input.count > live) throw tooMany(live);
      const created = await tx.mortalityLog.create({
        data: {
          id: input.id,
          farmId: actor.farmId,
          flockId: flock.id,
          logDate: toDbDate(input.logDate),
          count: input.count,
          type: input.type,
          cause: input.cause,
          notes: input.notes ?? null,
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
    const raced = await prisma.mortalityLog.findUnique({ where: { id: input.id } });
    if (raced) return resolveResend(raced, actor.farmId, (row) => sameAsSaved(row, input));
    throw error;
  }
}

export async function listMortalityLogs(
  actor: AuthContext,
  query: DatedListQuery,
): Promise<Page<MortalityLog>> {
  const window = listWindow(actor.role, query);
  if (window.empty) return { ...EMPTY_PAGE, rows: [] };
  const rows = await prisma.mortalityLog.findMany({
    where: {
      farmId: actor.farmId,
      deletedAt: null,
      ...(query.flockId ? { flockId: query.flockId } : {}),
      ...(window.range ? { logDate: window.range } : {}),
      ...(query.cursor
        ? { AND: [{ OR: afterCursor('logDate', query.cursor) as Prisma.MortalityLogWhereInput[] }] }
        : {}),
    },
    orderBy: newestFirst('logDate'),
    take: query.limit + 1,
  });
  return pageOf(rows, query.limit, (row) => row.logDate);
}

/** Manager/owner correction with a reason and history (BR-6). */
export async function updateMortalityLog(
  actor: AuthContext,
  id: string,
  input: UpdateMortalityBody,
): Promise<MortalityLog> {
  const before = await getActiveRecord(actor.farmId, id);
  const flock = await getActiveFlock(prisma, actor.farmId, before.flockId);
  assertNotClosed(flock);
  const reason = requireReason(input.reason);

  const { reason: _ignored, logDate, ...rest } = input;
  const data = { ...rest, ...(logDate !== undefined ? { logDate: toDbDate(logDate) } : {}) };
  const { oldValues, newValues } = changedFields(before, data, RECORD_FIELDS);
  if (Object.keys(newValues).length === 0) return before;

  if (logDate !== undefined && 'logDate' in newValues) {
    assertEntryDate({
      date: logDate,
      field: 'logDate',
      role: actor.role,
      placementDate: flock.placementDate,
    });
  }

  return prisma.$transaction(async (tx) => {
    if (data.count !== undefined && data.count > before.count) {
      await lockFlock(tx, flock.id);
      // Birds available = live birds now + the birds this record already removed.
      const available = (await getLiveCount(tx, flock)) + before.count;
      if (data.count > available) throw tooMany(available);
    }
    const updated = await tx.mortalityLog.update({
      where: { id: before.id },
      data: { ...data, deviceId: actor.deviceId },
    });
    await touchFlock(tx, flock.id);
    await recordCorrection(tx, {
      farmId: actor.farmId,
      entity: 'mortality_logs',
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

/** Manager/owner soft delete with a reason (BR-6, BR-8). The birds count as alive again. */
export async function deleteMortalityLog(
  actor: AuthContext,
  id: string,
  input: DeleteBody,
): Promise<void> {
  const before = await getActiveRecord(actor.farmId, id);
  const flock = await getActiveFlock(prisma, actor.farmId, before.flockId);
  assertNotClosed(flock);
  const reason = requireReason(input.reason);

  await prisma.$transaction(async (tx) => {
    const result = await tx.mortalityLog.updateMany({
      where: { id: before.id, deletedAt: null },
      data: { deletedAt: new Date(), deviceId: actor.deviceId },
    });
    if (result.count === 0) throw new AppError('NOT_FOUND', 'Mortality record not found.');
    await touchFlock(tx, flock.id);
    await recordCorrection(tx, {
      farmId: actor.farmId,
      entity: 'mortality_logs',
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
