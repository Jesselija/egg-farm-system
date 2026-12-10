import type { AuthContext } from '../../core/auth.js';
import { isManagerOrOwner } from '../../core/auth.js';
import { prisma } from '../../core/db.js';
import { addDays, toDbDate, todayInFarmTz } from '../../core/dates.js';
import { env } from '../../core/env.js';
import { AppError } from '../../core/errors.js';
import { logger } from '../../core/logger.js';
import { WORKER_HISTORY_DAYS } from '../../core/record-dates.js';
import { uuidSchema } from '../../core/validate.js';
import { toCorrectionDto, withAuthor } from '../corrections/corrections.service.js';
import { toEggCollectionDto } from '../eggs/eggs.dto.js';
import { toFarmDto } from '../farm/farm.dto.js';
import { toFeedLogDto, toFeedTypeDto } from '../feed/feed.dto.js';
import { withStats } from '../flocks/flocks.service.js';
import { toHealthLogDto } from '../health/health.dto.js';
import { toHouseDto } from '../houses/houses.dto.js';
import { toMortalityLogDto } from '../mortality/mortality.dto.js';
import { toConflictDtos } from './sync.conflicts.js';
import { handlers } from './sync.handlers.js';
import type { PullQuery, PushBody, SyncChange } from './sync.schemas.js';

// ======================================================================
// Push (API design 5.2)
// ======================================================================

export type PushResult =
  | { opId: string; status: 'applied' | 'duplicate'; record?: unknown }
  | { opId: string; status: 'conflict'; conflictId: string; existingRecord: unknown }
  | {
      opId: string;
      status: 'rejected';
      error: { code: string; message: string; details?: unknown };
    };

export interface PushResponse {
  results: PushResult[];
  serverTime: string;
}

async function applyChange(actor: AuthContext, change: SyncChange): Promise<PushResult> {
  const handler = handlers[change.entity];
  const { opId } = change;

  if (change.op === 'create') {
    return { opId, ...(await handler.create(actor, change.record)) };
  }

  // Worker entries are final (BR-6): only managers and owners send updates or deletes.
  if (!isManagerOrOwner(actor.role)) {
    throw new AppError('FORBIDDEN', 'Workers cannot change saved records. Ask the manager.');
  }
  const { id: rawId, ...fields } = change.record;
  const parsedId = uuidSchema.safeParse(rawId);
  if (!parsedId.success) {
    throw new AppError('VALIDATION_FAILED', 'Some fields are invalid.', [
      { path: 'record.id', message: 'Must be a valid ID' },
    ]);
  }
  const id = parsedId.data;
  const reason = change.reason !== undefined ? { reason: change.reason } : {};

  if (change.op === 'update') {
    const record = await handler.update(actor, id, { ...fields, ...reason });
    return { opId, status: 'applied', record };
  }

  try {
    await handler.remove(actor, id, reason);
    return { opId, status: 'applied' };
  } catch (error) {
    // A delete resent after a lost reply: the record is already deleted.
    if (error instanceof AppError && error.code === 'NOT_FOUND') {
      const existing = await handler.findAny(actor.farmId, id);
      if (existing?.deletedAt) return { opId, status: 'duplicate' };
    }
    throw error;
  }
}

/** Records when this phone last synced (shown on the Users screen). */
async function touchCursor(userId: string, deviceId: string, lastPulledSeq?: bigint) {
  await prisma.syncCursor.upsert({
    where: { userId_deviceId: { userId, deviceId } },
    create: {
      userId,
      deviceId,
      lastPulledSeq: lastPulledSeq ?? 0n,
      lastSyncedAt: new Date(),
      createdById: userId,
    },
    update: {
      lastSyncedAt: new Date(),
      ...(lastPulledSeq !== undefined ? { lastPulledSeq } : {}),
    },
  });
}

/**
 * Applies the phone's outbox entries in order. Each change runs on its own, so a
 * change that breaks a rule is `rejected` without blocking the others.
 *
 * If an unexpected server error happens (database down, a bug), processing stops
 * there: that change and every later one get no result, so the phone keeps them
 * and sends them again on the next sync. Later changes may depend on earlier ones
 * (an update after a create), so they must not run out of order.
 */
export async function push(user: AuthContext, body: PushBody): Promise<PushResponse> {
  const actor: AuthContext = { ...user, deviceId: body.deviceId };
  const results: PushResult[] = [];

  for (const change of body.changes) {
    try {
      results.push(await applyChange(actor, change));
    } catch (error) {
      if (error instanceof AppError) {
        results.push({
          opId: change.opId,
          status: 'rejected',
          error: {
            code: error.code,
            message: error.message,
            ...(error.details !== undefined ? { details: error.details } : {}),
          },
        });
        continue;
      }
      logger.error({ err: error, opId: change.opId, entity: change.entity }, 'Sync push stopped');
      break;
    }
  }

  await touchCursor(actor.userId, body.deviceId);
  return { results, serverTime: new Date().toISOString() };
}

// ======================================================================
// Pull (API design 5.3 and 5.4)
// ======================================================================

/** Days of daily records a manager/owner phone keeps (workers: WORKER_HISTORY_DAYS). */
export const MANAGER_HISTORY_DAYS = 90;

type TableName =
  | 'farms'
  | 'users'
  | 'houses'
  | 'flocks'
  | 'feedTypes'
  | 'eggCollections'
  | 'mortalityLogs'
  | 'healthLogs'
  | 'feedLogs'
  | 'syncConflicts'
  | 'recordCorrections';

export interface PullResponse {
  changes: Record<TableName, unknown[]>;
  nextSince: number;
  hasMore: boolean;
}

interface Tagged {
  table: TableName;
  seq: bigint;
  row: unknown;
}

const emptyChanges = (): Record<TableName, unknown[]> => ({
  farms: [],
  users: [],
  houses: [],
  flocks: [],
  feedTypes: [],
  eggCollections: [],
  mortalityLogs: [],
  healthLogs: [],
  feedLogs: [],
  syncConflicts: [],
  recordCorrections: [],
});

/**
 * Database time minus the settle delay (env SYNC_SETTLE_SECONDS, 10 by default).
 * Rows newer than this are held back so no lower sync number can still appear (5.4).
 * The database clock is used so a server clock that drifts does not matter.
 */
async function settledBefore(): Promise<Date> {
  const [row] = await prisma.$queryRaw<{ cutoff: Date }[]>`
    SELECT clock_timestamp() - make_interval(secs => ${env.SYNC_SETTLE_SECONDS}::int) AS cutoff`;
  return row!.cutoff;
}

/**
 * Returns every row changed after `since` that this user may hold, including
 * soft-deleted rows so phones can remove them.
 *
 * All tables share one sync number sequence, so the next page continues from the
 * highest number sent. Each table returns at most `limit + 1` rows; merging them and
 * keeping the lowest `limit` numbers gives exactly the right page.
 */
export async function pull(
  actor: AuthContext,
  deviceId: string | null,
  query: PullQuery,
): Promise<PullResponse> {
  const since = BigInt(query.since);
  const take = query.limit + 1;
  const cutoff = await settledBefore();
  const changed = { syncSeq: { gt: since }, updatedAt: { lte: cutoff } };
  const scoped = { farmId: actor.farmId, ...changed };
  const bySeq = { syncSeq: 'asc' as const };
  const isManager = isManagerOrOwner(actor.role);

  const historyDays = isManager ? MANAGER_HISTORY_DAYS : WORKER_HISTORY_DAYS;
  const from = toDbDate(addDays(todayInFarmTz(), -historyDays));

  const [
    farms,
    users,
    houses,
    flocks,
    feedTypes,
    eggCollections,
    mortalityLogs,
    healthLogs,
    feedLogs,
    syncConflicts,
    recordCorrections,
  ] = await Promise.all([
    prisma.farm.findMany({ where: { id: actor.farmId, ...changed }, orderBy: bySeq, take }),
    prisma.user.findMany({
      where: scoped,
      orderBy: bySeq,
      take,
      // Never phone numbers or PIN hashes (5.3).
      select: {
        id: true,
        fullName: true,
        role: true,
        isActive: true,
        syncSeq: true,
        updatedAt: true,
        deletedAt: true,
      },
    }),
    prisma.house.findMany({ where: scoped, orderBy: bySeq, take }),
    prisma.flock.findMany({ where: scoped, orderBy: bySeq, take }),
    prisma.feedType.findMany({ where: scoped, orderBy: bySeq, take }),
    prisma.eggCollection.findMany({
      where: { ...scoped, collectionDate: { gte: from } },
      orderBy: bySeq,
      take,
    }),
    prisma.mortalityLog.findMany({
      where: { ...scoped, logDate: { gte: from } },
      orderBy: bySeq,
      take,
    }),
    prisma.healthLog.findMany({
      where: { ...scoped, logDate: { gte: from } },
      orderBy: bySeq,
      take,
    }),
    prisma.feedLog.findMany({ where: { ...scoped, logDate: { gte: from } }, orderBy: bySeq, take }),
    isManager ? prisma.syncConflict.findMany({ where: scoped, orderBy: bySeq, take }) : [],
    isManager
      ? prisma.recordCorrection.findMany({
          where: scoped,
          orderBy: bySeq,
          take,
          include: withAuthor,
        })
      : [],
  ]);

  const tagged: Tagged[] = [];
  const add = <T extends { syncSeq: bigint }>(table: TableName, rows: T[]) => {
    for (const row of rows) tagged.push({ table, seq: row.syncSeq, row });
  };
  add('farms', farms);
  add('users', users);
  add('houses', houses);
  add('flocks', flocks);
  add('feedTypes', feedTypes);
  add('eggCollections', eggCollections);
  add('mortalityLogs', mortalityLogs);
  add('healthLogs', healthLogs);
  add('feedLogs', feedLogs);
  add('syncConflicts', syncConflicts);
  add('recordCorrections', recordCorrections);

  tagged.sort((a, b) => (a.seq < b.seq ? -1 : a.seq > b.seq ? 1 : 0));
  const hasMore = tagged.length > query.limit;
  const page = tagged.slice(0, query.limit);
  const last = page[page.length - 1];
  const nextSince = last ? last.seq : since;

  const pick = <T>(table: TableName) =>
    page.filter((t) => t.table === table).map((t) => t.row as T);
  const changes = emptyChanges();
  changes.farms = pick<(typeof farms)[number]>('farms').map((f) => ({
    ...toFarmDto(f),
    updatedAt: f.updatedAt.toISOString(),
  }));
  changes.users = pick<(typeof users)[number]>('users').map((u) => ({
    id: u.id,
    fullName: u.fullName,
    role: u.role,
    isActive: u.isActive,
    updatedAt: u.updatedAt.toISOString(),
    deletedAt: u.deletedAt ? u.deletedAt.toISOString() : null,
  }));
  changes.houses = pick<(typeof houses)[number]>('houses').map(toHouseDto);
  // Flocks carry their live count, age and withdrawal date: phones keep only recent
  // daily records, so they cannot work these out themselves.
  changes.flocks = await withStats(prisma, pick<(typeof flocks)[number]>('flocks'));
  changes.feedTypes = pick<(typeof feedTypes)[number]>('feedTypes').map((t) => ({
    ...toFeedTypeDto(t),
    deletedAt: t.deletedAt ? t.deletedAt.toISOString() : null,
  }));
  changes.eggCollections =
    pick<(typeof eggCollections)[number]>('eggCollections').map(toEggCollectionDto);
  changes.mortalityLogs =
    pick<(typeof mortalityLogs)[number]>('mortalityLogs').map(toMortalityLogDto);
  changes.healthLogs = pick<(typeof healthLogs)[number]>('healthLogs').map(toHealthLogDto);
  changes.feedLogs = pick<(typeof feedLogs)[number]>('feedLogs').map(toFeedLogDto);
  changes.syncConflicts = await toConflictDtos(
    pick<(typeof syncConflicts)[number]>('syncConflicts'),
  );
  changes.recordCorrections =
    pick<(typeof recordCorrections)[number]>('recordCorrections').map(toCorrectionDto);

  if (deviceId) await touchCursor(actor.userId, deviceId, nextSince);
  return { changes, nextSince: Number(nextSince), hasMore };
}
