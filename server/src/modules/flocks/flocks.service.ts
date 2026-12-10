import type { Flock, FlockStage, Prisma } from '../../generated/prisma/client.js';
import type { AuthContext } from '../../core/auth.js';
import { changedFields, recordCorrection, requireReason } from '../../core/corrections.js';
import { prisma } from '../../core/db.js';
import { daysBetween, fromDbDate, toDbDate, todayInFarmTz } from '../../core/dates.js';
import { AppError } from '../../core/errors.js';
import { assertNotFuture } from '../../core/record-dates.js';
import { isUniqueViolation } from '../../core/prisma-errors.js';
import { getHouse } from '../houses/houses.service.js';
import { toFlockDto, type FlockDto, type FlockStats } from './flocks.dto.js';
import type { ChangeStageBody, CreateFlockBody, UpdateFlockBody } from './flocks.schemas.js';

type Db = Prisma.TransactionClient | typeof prisma;

/** Fields compared when a flock is edited (for the correction history). */
const EDITABLE_FIELDS = [
  'houseId',
  'code',
  'breed',
  'source',
  'placementDate',
  'ageAtPlacementWeeks',
  'initialCount',
  'notes',
] as const;

/** Edits to these fields change past numbers, so they need a reason and are kept in history. */
const HISTORY_FIELDS = ['initialCount', 'placementDate'] as const;

/** Stage moves that are allowed (API design 4.7). A closed flock never re-opens. */
const ALLOWED_MOVES: Record<FlockStage, FlockStage[]> = {
  REARING: ['LAYING', 'CLOSED'],
  LAYING: ['CLOSED'],
  CLOSED: [],
};

const duplicateCode = () =>
  new AppError('ALREADY_EXISTS', 'A flock with this batch name already exists.');

const stageLabel: Record<FlockStage, string> = {
  REARING: 'Rearing',
  LAYING: 'Laying',
  CLOSED: 'Closed',
};

/** Current age in whole weeks: age at placement plus full weeks since placement (FR-3.4). */
export function ageInWeeks(
  flock: Pick<Flock, 'placementDate' | 'ageAtPlacementWeeks'>,
  today: string,
): number {
  const days = Math.max(0, daysBetween(today, fromDbDate(flock.placementDate)));
  return flock.ageAtPlacementWeeks + Math.floor(days / 7);
}

/** Total birds lost (deaths + culls) for each flock, from non-deleted mortality records. */
async function lossesByFlock(db: Db, flockIds: string[]): Promise<Map<string, number>> {
  if (flockIds.length === 0) return new Map();
  const rows = await db.mortalityLog.groupBy({
    by: ['flockId'],
    where: { flockId: { in: flockIds }, deletedAt: null },
    _sum: { count: true },
  });
  return new Map(rows.map((row) => [row.flockId, row._sum.count ?? 0]));
}

/** Latest egg-withdrawal end date that has not passed yet, for each flock (FR-6.3). */
async function withdrawalByFlock(
  db: Db,
  flockIds: string[],
  today: string,
): Promise<Map<string, string>> {
  if (flockIds.length === 0) return new Map();
  const rows = await db.healthLog.groupBy({
    by: ['flockId'],
    where: {
      flockId: { in: flockIds },
      deletedAt: null,
      withdrawalUntil: { gte: toDbDate(today) },
    },
    _max: { withdrawalUntil: true },
  });
  const map = new Map<string, string>();
  for (const row of rows) {
    if (row._max.withdrawalUntil) map.set(row.flockId, fromDbDate(row._max.withdrawalUntil));
  }
  return map;
}

/** Adds live count, age and withdrawal date to flocks using two grouped queries. */
export async function withStats(db: Db, flocks: Flock[]): Promise<FlockDto[]> {
  const today = todayInFarmTz();
  const ids = flocks.map((flock) => flock.id);
  const [losses, withdrawals] = await Promise.all([
    lossesByFlock(db, ids),
    withdrawalByFlock(db, ids, today),
  ]);
  return flocks.map((flock) => {
    const stats: FlockStats = {
      liveCount: Math.max(0, flock.initialCount - (losses.get(flock.id) ?? 0)),
      ageWeeks: ageInWeeks(flock, today),
      withdrawalUntil: withdrawals.get(flock.id) ?? null,
    };
    return toFlockDto(flock, stats);
  });
}

async function withStatsOne(db: Db, flock: Flock): Promise<FlockDto> {
  const [dto] = await withStats(db, [flock]);
  return dto!;
}

/** Live birds in one flock right now (BR-5). Used by mortality checks. */
export async function getLiveCount(
  db: Db,
  flock: Pick<Flock, 'id' | 'initialCount'>,
): Promise<number> {
  const losses = await lossesByFlock(db, [flock.id]);
  return Math.max(0, flock.initialCount - (losses.get(flock.id) ?? 0));
}

/** A non-deleted flock of this farm, or NOT_FOUND. */
export async function getActiveFlock(db: Db, farmId: string, flockId: string): Promise<Flock> {
  const flock = await db.flock.findFirst({ where: { id: flockId, farmId, deletedAt: null } });
  if (!flock) throw new AppError('NOT_FOUND', 'Flock not found.');
  return flock;
}

/** Throws FLOCK_CLOSED for a closed flock: it is read-only (FR-3.6). */
export function assertNotClosed(flock: Flock): void {
  if (flock.stage === 'CLOSED') {
    throw new AppError('FLOCK_CLOSED', 'This flock is closed and can no longer be changed.');
  }
}

export async function listFlocks(farmId: string, stage?: FlockStage): Promise<FlockDto[]> {
  const flocks = await prisma.flock.findMany({
    where: { farmId, deletedAt: null, ...(stage ? { stage } : {}) },
    orderBy: [{ placementDate: 'desc' }, { code: 'asc' }],
  });
  return withStats(prisma, flocks);
}

export async function getFlock(farmId: string, flockId: string): Promise<FlockDto> {
  return withStatsOne(prisma, await getActiveFlock(prisma, farmId, flockId));
}

export async function createFlock(actor: AuthContext, input: CreateFlockBody): Promise<FlockDto> {
  if (input.id) {
    const sameId = await prisma.flock.findUnique({ where: { id: input.id } });
    // Re-sent after a lost reply: return what was already saved.
    if (sameId && sameId.farmId === actor.farmId) return withStatsOne(prisma, sameId);
    if (sameId) throw new AppError('ALREADY_EXISTS', 'This ID is already in use.');
  }
  await getHouse(actor.farmId, input.houseId);
  assertNotFuture(input.placementDate, 'placementDate');

  try {
    const flock = await prisma.flock.create({
      data: {
        ...(input.id ? { id: input.id } : {}),
        farmId: actor.farmId,
        houseId: input.houseId,
        code: input.code,
        breed: input.breed ?? null,
        source: input.source ?? null,
        placementDate: toDbDate(input.placementDate),
        ageAtPlacementWeeks: input.ageAtPlacementWeeks,
        initialCount: input.initialCount,
        stage: input.stage,
        stageChangedAt: new Date(),
        notes: input.notes ?? null,
        createdById: actor.userId,
        deviceId: actor.deviceId,
      },
    });
    return withStatsOne(prisma, flock);
  } catch (error) {
    if (isUniqueViolation(error)) throw duplicateCode();
    throw error;
  }
}

export async function updateFlock(
  actor: AuthContext,
  flockId: string,
  input: UpdateFlockBody,
): Promise<FlockDto> {
  const before = await getActiveFlock(prisma, actor.farmId, flockId);
  assertNotClosed(before);

  const { reason, placementDate, ...rest } = input;
  if (rest.houseId !== undefined) await getHouse(actor.farmId, rest.houseId);
  if (placementDate !== undefined) assertNotFuture(placementDate, 'placementDate');

  const data = {
    ...rest,
    ...(placementDate !== undefined ? { placementDate: toDbDate(placementDate) } : {}),
  };
  const { oldValues, newValues } = changedFields(before, data, EDITABLE_FIELDS);
  if (Object.keys(newValues).length === 0) return withStatsOne(prisma, before);

  const touchesHistory = HISTORY_FIELDS.some((field) => field in newValues);
  const hasReason = reason !== undefined && reason.trim() !== '';
  const cleanReason = touchesHistory || hasReason ? requireReason(reason) : null;

  if (data.initialCount !== undefined) {
    const lost = (await lossesByFlock(prisma, [before.id])).get(before.id) ?? 0;
    if (data.initialCount < lost) {
      throw new AppError(
        'LIVE_COUNT_EXCEEDED',
        `This flock already has ${lost} birds recorded as dead or culled, so the starting count cannot be lower than that.`,
      );
    }
  }

  try {
    const flock = await prisma.$transaction(async (tx) => {
      const updated = await tx.flock.update({
        where: { id: before.id },
        data: { ...data, deviceId: actor.deviceId },
      });
      if (cleanReason) {
        await recordCorrection(tx, {
          farmId: actor.farmId,
          entity: 'flocks',
          recordId: before.id,
          action: 'UPDATE',
          oldValues,
          newValues,
          reason: cleanReason,
          userId: actor.userId,
          deviceId: actor.deviceId,
        });
      }
      return updated;
    });
    return withStatsOne(prisma, flock);
  } catch (error) {
    if (isUniqueViolation(error)) throw duplicateCode();
    throw error;
  }
}

export async function changeStage(
  actor: AuthContext,
  flockId: string,
  input: ChangeStageBody,
): Promise<FlockDto> {
  const flock = await getActiveFlock(prisma, actor.farmId, flockId);
  assertNotClosed(flock);

  if (!ALLOWED_MOVES[flock.stage].includes(input.stage)) {
    throw new AppError(
      'VALIDATION_FAILED',
      `A flock cannot move from ${stageLabel[flock.stage]} to ${stageLabel[input.stage]}.`,
      [{ path: 'stage', message: 'Stage move not allowed' }],
    );
  }
  if (input.stage === 'CLOSED' && !input.closedReason) {
    throw new AppError('VALIDATION_FAILED', 'Say why the flock is being closed.', [
      { path: 'closedReason', message: 'Required when closing a flock' },
    ]);
  }
  if (input.stage !== 'CLOSED' && input.closedReason !== undefined) {
    throw new AppError('VALIDATION_FAILED', 'A closing reason is only used when closing a flock.', [
      { path: 'closedReason', message: 'Only allowed when stage is CLOSED' },
    ]);
  }

  // Conditional update: if two managers change the stage at the same moment,
  // only the first one wins and the second gets a clear error.
  const result = await prisma.flock.updateMany({
    where: { id: flock.id, stage: flock.stage, deletedAt: null },
    data: {
      stage: input.stage,
      stageChangedAt: new Date(),
      closedReason: input.stage === 'CLOSED' ? input.closedReason! : null,
      deviceId: actor.deviceId,
    },
  });
  if (result.count === 0) {
    throw new AppError(
      'VALIDATION_FAILED',
      'This flock was changed by someone else just now. Refresh and try again.',
      [{ path: 'stage', message: 'Stage changed meanwhile' }],
    );
  }
  return getFlock(actor.farmId, flock.id);
}

/**
 * Locks one flock row until the transaction ends. Used before checking the live
 * count, so two mortality records saved at the same moment cannot together remove
 * more birds than the flock has.
 */
export async function lockFlock(tx: Prisma.TransactionClient, flockId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM flocks WHERE id = ${flockId}::uuid FOR UPDATE`;
}

/**
 * Marks a flock as changed so sync pull sends it again with its new live count and
 * withdrawal date. Called in the same transaction as every mortality and health
 * change: phones keep only recent daily records, so they rely on these numbers.
 */
export async function touchFlock(tx: Prisma.TransactionClient, flockId: string): Promise<void> {
  await tx.flock.update({ where: { id: flockId }, data: { updatedAt: new Date() } });
}
