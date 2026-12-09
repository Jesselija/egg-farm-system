import type { EggCollection, Prisma } from '../../generated/prisma/client.js';
import type { AuthContext } from '../../core/auth.js';
import {
  afterCursor,
  EMPTY_PAGE,
  listWindow,
  newestFirst,
  pageOf,
  resolveResend,
  type CreateResult as GenericCreateResult,
} from '../../core/daily-records.js';
import {
  changedFields,
  recordCorrection,
  requireReason,
  snapshot,
} from '../../core/corrections.js';
import { prisma } from '../../core/db.js';
import { fromDbDate, toDbDate, todayInFarmTz } from '../../core/dates.js';
import { AppError } from '../../core/errors.js';
import type { Page } from '../../core/pagination.js';
import { isUniqueViolation } from '../../core/prisma-errors.js';
import { assertEntryDate, assertNotFuture, historyStart } from '../../core/record-dates.js';
import { assertNotClosed, getActiveFlock } from '../flocks/flocks.service.js';
import type { DaySummaryDto, EggCounts, FlockDaySummary } from './eggs.dto.js';
import type { CreateEggBody, DeleteEggBody, ListEggsQuery, UpdateEggBody } from './eggs.schemas.js';

/** Fields compared for corrections and kept in the history. */
const RECORD_FIELDS = [
  'flockId',
  'collectionDate',
  'session',
  'healthyEggs',
  'damagedEggs',
  'notes',
] as const;

const SESSION_LABEL = { MORNING: 'Morning', EVENING: 'Evening' } as const;

export type CreateResult = GenericCreateResult<EggCollection>;

function duplicateSession(
  existingId: string,
  session: keyof typeof SESSION_LABEL,
  code: string,
): AppError {
  return new AppError(
    'DUPLICATE_SESSION',
    `${SESSION_LABEL[session]} eggs are already recorded for ${code} on this date.`,
    { existingId },
  );
}

/** The active record for this flock + date + session, if any (BR-3). */
function findSameSession(
  db: Prisma.TransactionClient | typeof prisma,
  flockId: string,
  collectionDate: Date,
  session: keyof typeof SESSION_LABEL,
  excludeId?: string,
) {
  return db.eggCollection.findFirst({
    where: {
      flockId,
      collectionDate,
      session,
      deletedAt: null,
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
    select: { id: true },
  });
}

/** True when a resent record is exactly what was saved before. */
function sameAsSaved(saved: EggCollection, input: CreateEggBody): boolean {
  return (
    saved.flockId === input.flockId &&
    fromDbDate(saved.collectionDate) === input.collectionDate &&
    saved.session === input.session &&
    saved.healthyEggs === input.healthyEggs &&
    saved.damagedEggs === input.damagedEggs &&
    (saved.notes ?? null) === (input.notes ?? null)
  );
}

/** Handles a record whose ID already exists: a safe resend, or a clash. */
function resolveSameId(
  saved: EggCollection,
  actor: AuthContext,
  input: CreateEggBody,
): CreateResult {
  return resolveResend(saved, actor.farmId, (row) => sameAsSaved(row, input));
}

/** Finds an active egg record of this farm, or NOT_FOUND. */
async function getActiveRecord(
  db: Prisma.TransactionClient | typeof prisma,
  farmId: string,
  id: string,
): Promise<EggCollection> {
  const record = await db.eggCollection.findFirst({ where: { id, farmId, deletedAt: null } });
  if (!record) throw new AppError('NOT_FOUND', 'Egg record not found.');
  return record;
}

/**
 * Saves a new egg collection (FR-4). Used by the REST route and by sync push.
 * Rules: flock must be laying (BR-4); date not in the future, not before the flock
 * arrived and, for workers, at most 3 days old; one record per flock + date + session (BR-3).
 */
export async function createEggCollection(
  actor: AuthContext,
  input: CreateEggBody,
): Promise<CreateResult> {
  const sameId = await prisma.eggCollection.findUnique({ where: { id: input.id } });
  if (sameId) return resolveSameId(sameId, actor, input);

  const flock = await getActiveFlock(prisma, actor.farmId, input.flockId);
  assertNotClosed(flock);
  if (flock.stage !== 'LAYING') {
    throw new AppError(
      'FLOCK_NOT_LAYING',
      `${flock.code} is not in the laying stage, so eggs cannot be recorded for it.`,
    );
  }
  assertEntryDate({
    date: input.collectionDate,
    field: 'collectionDate',
    role: actor.role,
    placementDate: flock.placementDate,
  });

  const collectionDate = toDbDate(input.collectionDate);
  const existing = await findSameSession(prisma, flock.id, collectionDate, input.session);
  if (existing) throw duplicateSession(existing.id, input.session, flock.code);

  try {
    const record = await prisma.eggCollection.create({
      data: {
        id: input.id,
        farmId: actor.farmId,
        flockId: flock.id,
        collectionDate,
        session: input.session,
        healthyEggs: input.healthyEggs,
        damagedEggs: input.damagedEggs,
        notes: input.notes ?? null,
        createdById: actor.userId,
        deviceId: actor.deviceId,
      },
    });
    return { record, created: true };
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    // Two phones saved at the same moment: work out which rule the database enforced.
    const raced = await prisma.eggCollection.findUnique({ where: { id: input.id } });
    if (raced) return resolveSameId(raced, actor, input);
    const other = await findSameSession(prisma, flock.id, collectionDate, input.session);
    if (other) throw duplicateSession(other.id, input.session, flock.code);
    throw error;
  }
}

/**
 * Lists egg records newest first. Workers only see the last 7 days, whatever
 * `from` they ask for.
 */
export async function listEggCollections(
  actor: AuthContext,
  query: ListEggsQuery,
): Promise<Page<EggCollection>> {
  const window = listWindow(actor.role, query);
  if (window.empty) return { ...EMPTY_PAGE, rows: [] };

  const where: Prisma.EggCollectionWhereInput = {
    farmId: actor.farmId,
    deletedAt: null,
    ...(query.flockId ? { flockId: query.flockId } : {}),
    ...(window.range ? { collectionDate: window.range } : {}),
    ...(query.cursor
      ? {
          AND: [
            { OR: afterCursor('collectionDate', query.cursor) as Prisma.EggCollectionWhereInput[] },
          ],
        }
      : {}),
  };
  const rows = await prisma.eggCollection.findMany({
    where,
    orderBy: newestFirst('collectionDate'),
    take: query.limit + 1,
  });
  return pageOf(rows, query.limit, (row) => row.collectionDate);
}

function addCounts(a: EggCounts | null, b: EggCounts | null): EggCounts {
  return {
    healthyEggs: (a?.healthyEggs ?? 0) + (b?.healthyEggs ?? 0),
    damagedEggs: (a?.damagedEggs ?? 0) + (b?.damagedEggs ?? 0),
  };
}

/**
 * Totals for one day per flock (FR-4.7): every laying flock, plus any other flock
 * that has records on that date. Workers may only ask for the last 7 days.
 */
export async function daySummary(
  actor: AuthContext,
  date: string | undefined,
): Promise<DaySummaryDto> {
  const today = todayInFarmTz();
  const day = date ?? today;
  assertNotFuture(day, 'date', today);
  const earliest = historyStart(actor.role, undefined, today);
  if (earliest && day < earliest) {
    throw new AppError('DATE_OUT_OF_RANGE', 'Workers can only see the last 7 days.', [
      { path: 'date', message: 'Too far back' },
    ]);
  }

  const records = await prisma.eggCollection.findMany({
    where: { farmId: actor.farmId, collectionDate: toDbDate(day), deletedAt: null },
  });
  const flockIds = [...new Set(records.map((r) => r.flockId))];
  const flocks = await prisma.flock.findMany({
    where: {
      farmId: actor.farmId,
      deletedAt: null,
      OR: [{ stage: 'LAYING' }, { id: { in: flockIds } }],
    },
    orderBy: { code: 'asc' },
    select: { id: true, code: true },
  });

  const summaries: FlockDaySummary[] = flocks.map((flock) => {
    const pick = (session: 'MORNING' | 'EVENING'): EggCounts | null => {
      const r = records.find((x) => x.flockId === flock.id && x.session === session);
      return r ? { healthyEggs: r.healthyEggs, damagedEggs: r.damagedEggs } : null;
    };
    const morning = pick('MORNING');
    const evening = pick('EVENING');
    return {
      flockId: flock.id,
      code: flock.code,
      morning,
      evening,
      total: addCounts(morning, evening),
    };
  });
  return { date: day, flocks: summaries };
}

/**
 * Manager/owner correction (BR-6). A reason is required and the old and new values
 * are written to the correction history in the same transaction.
 *
 * Pass `outerTx` to run inside a transaction that is already open (conflict
 * resolution does this so the conflict and the record change together or not at all).
 */
export async function updateEggCollection(
  actor: AuthContext,
  id: string,
  input: UpdateEggBody,
  outerTx?: Prisma.TransactionClient,
): Promise<EggCollection> {
  const db = outerTx ?? prisma;
  const before = await getActiveRecord(db, actor.farmId, id);
  const flock = await getActiveFlock(db, actor.farmId, before.flockId);
  assertNotClosed(flock);
  const reason = requireReason(input.reason);

  const { reason: _ignored, collectionDate, ...rest } = input;
  const data = {
    ...rest,
    ...(collectionDate !== undefined ? { collectionDate: toDbDate(collectionDate) } : {}),
  };
  const { oldValues, newValues } = changedFields(before, data, RECORD_FIELDS);
  if (Object.keys(newValues).length === 0) return before;

  const newDate = data.collectionDate ?? before.collectionDate;
  const newSession = data.session ?? before.session;
  if ('collectionDate' in newValues) {
    assertEntryDate({
      date: fromDbDate(newDate),
      field: 'collectionDate',
      role: actor.role,
      placementDate: flock.placementDate,
    });
  }
  if ('collectionDate' in newValues || 'session' in newValues) {
    const other = await findSameSession(db, flock.id, newDate, newSession, before.id);
    if (other) throw duplicateSession(other.id, newSession, flock.code);
  }

  const write = async (tx: Prisma.TransactionClient) => {
    const updated = await tx.eggCollection.update({
      where: { id: before.id },
      data: { ...data, deviceId: actor.deviceId },
    });
    await recordCorrection(tx, {
      farmId: actor.farmId,
      entity: 'egg_collections',
      recordId: before.id,
      action: 'UPDATE',
      oldValues,
      newValues,
      reason,
      userId: actor.userId,
      deviceId: actor.deviceId,
    });
    return updated;
  };

  // Inside an outer transaction a database error ends that transaction, so it is
  // passed straight up instead of being looked into here.
  if (outerTx) return write(outerTx);
  try {
    return await prisma.$transaction(write);
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const other = await findSameSession(prisma, flock.id, newDate, newSession, before.id);
    throw duplicateSession(other?.id ?? before.id, newSession, flock.code);
  }
}

/** Manager/owner soft delete (BR-8) with a reason kept in the correction history. */
export async function deleteEggCollection(
  actor: AuthContext,
  id: string,
  input: DeleteEggBody,
): Promise<void> {
  const before = await getActiveRecord(prisma, actor.farmId, id);
  const flock = await getActiveFlock(prisma, actor.farmId, before.flockId);
  assertNotClosed(flock);
  const reason = requireReason(input.reason);

  await prisma.$transaction(async (tx) => {
    const result = await tx.eggCollection.updateMany({
      where: { id: before.id, deletedAt: null },
      data: { deletedAt: new Date(), deviceId: actor.deviceId },
    });
    if (result.count === 0) throw new AppError('NOT_FOUND', 'Egg record not found.');
    await recordCorrection(tx, {
      farmId: actor.farmId,
      entity: 'egg_collections',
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
