import type { FeedLog, FeedType, Prisma } from '../../generated/prisma/client.js';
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
import { assertNotClosed, getActiveFlock } from '../flocks/flocks.service.js';
import type {
  CreateFeedLogBody,
  CreateFeedTypeBody,
  UpdateFeedLogBody,
  UpdateFeedTypeBody,
} from './feed.schemas.js';

// ---------- Module switch (FR-7.1) ----------

/** Throws FEED_TRACKING_DISABLED unless the owner has switched feed tracking on. */
export async function assertFeedTrackingOn(farmId: string): Promise<void> {
  const farm = await prisma.farm.findFirst({
    where: { id: farmId, deletedAt: null },
    select: { feedTrackingEnabled: true },
  });
  if (!farm?.feedTrackingEnabled) {
    throw new AppError(
      'FEED_TRACKING_DISABLED',
      'Feed tracking is switched off. The owner can switch it on in farm settings.',
    );
  }
}

// ---------- Feed types (FR-7.3) ----------

const duplicateFeedName = () =>
  new AppError('ALREADY_EXISTS', 'A feed type with this name already exists.');

/** All feed types, including ones no longer used (old records still point to them). */
export function listFeedTypes(farmId: string): Promise<FeedType[]> {
  return prisma.feedType.findMany({
    where: { farmId, deletedAt: null },
    orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
  });
}

/**
 * Refuses a name already used on this farm, ignoring capital letters, so "Layers
 * mash" cannot sit next to "Layers Mash". (The database index only catches exact
 * repeats.)
 */
async function assertNameFree(farmId: string, name: string, exceptId?: string): Promise<void> {
  const clash = await prisma.feedType.findFirst({
    where: {
      farmId,
      deletedAt: null,
      name: { equals: name, mode: 'insensitive' },
      ...(exceptId ? { id: { not: exceptId } } : {}),
    },
    select: { id: true },
  });
  if (clash) throw duplicateFeedName();
}

async function getFeedType(farmId: string, id: string): Promise<FeedType> {
  const feedType = await prisma.feedType.findFirst({ where: { id, farmId, deletedAt: null } });
  if (!feedType) throw new AppError('NOT_FOUND', 'Feed type not found.');
  return feedType;
}

export async function createFeedType(
  actor: AuthContext,
  input: CreateFeedTypeBody,
): Promise<FeedType> {
  if (input.id) {
    const sameId = await prisma.feedType.findUnique({ where: { id: input.id } });
    if (sameId && sameId.farmId === actor.farmId) return sameId;
    if (sameId) throw new AppError('ALREADY_EXISTS', 'This ID is already in use.');
  }
  await assertNameFree(actor.farmId, input.name);
  try {
    return await prisma.feedType.create({
      data: {
        ...(input.id ? { id: input.id } : {}),
        farmId: actor.farmId,
        name: input.name,
        createdById: actor.userId,
        deviceId: actor.deviceId,
      },
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw duplicateFeedName();
    throw error;
  }
}

/** Rename, or stop using a feed type with isActive: false. There is no delete. */
export async function updateFeedType(
  actor: AuthContext,
  id: string,
  input: UpdateFeedTypeBody,
): Promise<FeedType> {
  await getFeedType(actor.farmId, id);
  if (input.name !== undefined) await assertNameFree(actor.farmId, input.name, id);
  try {
    return await prisma.feedType.update({
      where: { id },
      data: { ...input, deviceId: actor.deviceId },
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw duplicateFeedName();
    throw error;
  }
}

/** A feed type that can be used for a new or corrected record. */
async function getUsableFeedType(farmId: string, id: string): Promise<FeedType> {
  const feedType = await getFeedType(farmId, id);
  if (!feedType.isActive) {
    throw new AppError('VALIDATION_FAILED', 'This feed type is no longer in use.', [
      { path: 'feedTypeId', message: 'Feed type is inactive' },
    ]);
  }
  return feedType;
}

// ---------- Feed logs (FR-7.2, FR-7.4) ----------

const RECORD_FIELDS = ['flockId', 'feedTypeId', 'logDate', 'quantityKg', 'notes'] as const;

function sameAsSaved(saved: FeedLog, input: CreateFeedLogBody): boolean {
  return (
    saved.flockId === input.flockId &&
    saved.feedTypeId === input.feedTypeId &&
    fromDbDate(saved.logDate) === input.logDate &&
    saved.quantityKg.toNumber() === input.quantityKg &&
    (saved.notes ?? null) === (input.notes ?? null)
  );
}

async function getActiveRecord(farmId: string, id: string): Promise<FeedLog> {
  const record = await prisma.feedLog.findFirst({ where: { id, farmId, deletedAt: null } });
  if (!record) throw new AppError('NOT_FOUND', 'Feed record not found.');
  return record;
}

/** Saves a feeding. Several per flock per day are allowed (FR-7.4). */
export async function createFeedLog(
  actor: AuthContext,
  input: CreateFeedLogBody,
): Promise<CreateResult<FeedLog>> {
  await assertFeedTrackingOn(actor.farmId);
  const sameId = await prisma.feedLog.findUnique({ where: { id: input.id } });
  if (sameId) return resolveResend(sameId, actor.farmId, (row) => sameAsSaved(row, input));

  const flock = await getActiveFlock(prisma, actor.farmId, input.flockId);
  assertNotClosed(flock);
  await getUsableFeedType(actor.farmId, input.feedTypeId);
  assertEntryDate({
    date: input.logDate,
    field: 'logDate',
    role: actor.role,
    placementDate: flock.placementDate,
  });

  try {
    const record = await prisma.feedLog.create({
      data: {
        id: input.id,
        farmId: actor.farmId,
        flockId: flock.id,
        feedTypeId: input.feedTypeId,
        logDate: toDbDate(input.logDate),
        quantityKg: input.quantityKg,
        notes: input.notes ?? null,
        createdById: actor.userId,
        deviceId: actor.deviceId,
      },
    });
    return { record, created: true };
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const raced = await prisma.feedLog.findUnique({ where: { id: input.id } });
    if (raced) return resolveResend(raced, actor.farmId, (row) => sameAsSaved(row, input));
    throw error;
  }
}

export async function listFeedLogs(
  actor: AuthContext,
  query: DatedListQuery,
): Promise<Page<FeedLog>> {
  await assertFeedTrackingOn(actor.farmId);
  const window = listWindow(actor.role, query);
  if (window.empty) return { ...EMPTY_PAGE, rows: [] };
  const rows = await prisma.feedLog.findMany({
    where: {
      farmId: actor.farmId,
      deletedAt: null,
      ...(query.flockId ? { flockId: query.flockId } : {}),
      ...(window.range ? { logDate: window.range } : {}),
      ...(query.cursor
        ? { AND: [{ OR: afterCursor('logDate', query.cursor) as Prisma.FeedLogWhereInput[] }] }
        : {}),
    },
    orderBy: newestFirst('logDate'),
    take: query.limit + 1,
  });
  return pageOf(rows, query.limit, (row) => row.logDate);
}

/** Manager/owner correction with a reason and history (BR-6). */
export async function updateFeedLog(
  actor: AuthContext,
  id: string,
  input: UpdateFeedLogBody,
): Promise<FeedLog> {
  await assertFeedTrackingOn(actor.farmId);
  const before = await getActiveRecord(actor.farmId, id);
  const flock = await getActiveFlock(prisma, actor.farmId, before.flockId);
  assertNotClosed(flock);
  const reason = requireReason(input.reason);

  const { reason: _ignored, logDate, ...rest } = input;
  const data = { ...rest, ...(logDate !== undefined ? { logDate: toDbDate(logDate) } : {}) };
  const { oldValues, newValues } = changedFields(before, data, RECORD_FIELDS);
  if (Object.keys(newValues).length === 0) return before;

  if ('feedTypeId' in newValues && data.feedTypeId)
    await getUsableFeedType(actor.farmId, data.feedTypeId);
  if (logDate !== undefined && 'logDate' in newValues) {
    assertEntryDate({
      date: logDate,
      field: 'logDate',
      role: actor.role,
      placementDate: flock.placementDate,
    });
  }

  return prisma.$transaction(async (tx) => {
    const updated = await tx.feedLog.update({
      where: { id: before.id },
      data: { ...data, deviceId: actor.deviceId },
    });
    await recordCorrection(tx, {
      farmId: actor.farmId,
      entity: 'feed_logs',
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
export async function deleteFeedLog(
  actor: AuthContext,
  id: string,
  input: DeleteBody,
): Promise<void> {
  await assertFeedTrackingOn(actor.farmId);
  const before = await getActiveRecord(actor.farmId, id);
  const flock = await getActiveFlock(prisma, actor.farmId, before.flockId);
  assertNotClosed(flock);
  const reason = requireReason(input.reason);

  await prisma.$transaction(async (tx) => {
    const result = await tx.feedLog.updateMany({
      where: { id: before.id, deletedAt: null },
      data: { deletedAt: new Date(), deviceId: actor.deviceId },
    });
    if (result.count === 0) throw new AppError('NOT_FOUND', 'Feed record not found.');
    await recordCorrection(tx, {
      farmId: actor.farmId,
      entity: 'feed_logs',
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
