import type { ConflictStatus, Prisma, SyncConflict } from '../../generated/prisma/client.js';
import type { AuthContext } from '../../core/auth.js';
import { requireReason } from '../../core/corrections.js';
import { prisma } from '../../core/db.js';
import { AppError } from '../../core/errors.js';
import { isUniqueViolation } from '../../core/prisma-errors.js';
import { toEggCollectionDto, type EggCollectionDto } from '../eggs/eggs.dto.js';
import { createEggBodySchema, type CreateEggBody } from '../eggs/eggs.schemas.js';
import { updateEggCollection } from '../eggs/eggs.service.js';
import type { ResolveConflictBody } from './sync.schemas.js';

/**
 * Conflicts (FR-8.7): when two phones record the same flock + date + session while
 * offline, the first to reach the server is kept and the second is stored here for
 * a manager or owner to review.
 */

export interface ConflictDto {
  id: string;
  entity: string;
  reason: string;
  status: ConflictStatus;
  /** The record that reached the server first (null only if it no longer exists). */
  existingRecord: (EggCollectionDto & { createdByName: string }) | null;
  /** The record that arrived second and was not saved. */
  incoming: Record<string, unknown> & { createdBy: string; createdByName: string };
  resolvedBy: string | null;
  resolvedByName: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Builds DTOs for many conflicts with two extra queries (records and names). */
export async function toConflictDtos(rows: SyncConflict[]): Promise<ConflictDto[]> {
  if (rows.length === 0) return [];
  const existing = await prisma.eggCollection.findMany({
    where: { id: { in: rows.map((r) => r.existingRecordId) } },
  });
  const existingById = new Map(existing.map((e) => [e.id, e]));
  const userIds = new Set<string>();
  for (const row of rows) {
    userIds.add(row.createdById);
    if (row.resolvedById) userIds.add(row.resolvedById);
  }
  for (const e of existing) userIds.add(e.createdById);
  const users = await prisma.user.findMany({
    where: { id: { in: [...userIds] } },
    select: { id: true, fullName: true },
  });
  const nameOf = (id: string) => users.find((u) => u.id === id)?.fullName ?? 'Unknown';

  return rows.map((row) => {
    const saved = existingById.get(row.existingRecordId);
    return {
      id: row.id,
      entity: row.entity,
      reason: row.reason,
      status: row.status,
      existingRecord: saved
        ? { ...toEggCollectionDto(saved), createdByName: nameOf(saved.createdById) }
        : null,
      incoming: {
        ...(row.payload as Record<string, unknown>),
        createdBy: row.createdById,
        createdByName: nameOf(row.createdById),
      },
      resolvedBy: row.resolvedById,
      resolvedByName: row.resolvedById ? nameOf(row.resolvedById) : null,
      resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  });
}

async function toConflictDto(row: SyncConflict): Promise<ConflictDto> {
  const [dto] = await toConflictDtos([row]);
  return dto!;
}

/** A conflict already stored for this incoming record (the phone resent it). */
export function findConflictForIncoming(farmId: string, incomingRecordId: string) {
  return prisma.syncConflict.findFirst({ where: { farmId, incomingRecordId } });
}

/**
 * Stores an incoming egg record that clashed with `existingRecordId`. Safe to call
 * twice for the same incoming record: the second call returns the first conflict.
 */
export async function storeEggConflict(
  actor: AuthContext,
  incoming: CreateEggBody,
  existingRecordId: string,
): Promise<SyncConflict> {
  try {
    return await prisma.syncConflict.create({
      data: {
        farmId: actor.farmId,
        entity: 'egg_collections',
        incomingRecordId: incoming.id,
        existingRecordId,
        payload: { ...incoming, notes: incoming.notes ?? null } as Prisma.InputJsonObject,
        reason: 'DUPLICATE_SESSION',
        createdById: actor.userId,
        deviceId: actor.deviceId,
      },
    });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const stored = await findConflictForIncoming(actor.farmId, incoming.id);
    if (!stored) throw error;
    return stored;
  }
}

export async function listConflicts(
  farmId: string,
  status: ConflictStatus,
): Promise<ConflictDto[]> {
  const rows = await prisma.syncConflict.findMany({
    where: { farmId, status, deletedAt: null },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 200,
  });
  return toConflictDtos(rows);
}

const alreadyResolved = () =>
  new AppError('VALIDATION_FAILED', 'This conflict has already been resolved.', [
    { path: 'id', message: 'Already resolved' },
  ]);

/**
 * Manager/owner decision on a conflict:
 * - KEEP_EXISTING: the first record stands; the incoming one is dropped.
 * - REPLACE: the first record takes the incoming numbers. This is a correction, so a
 *   reason is required and the change goes into the correction history. The conflict
 *   and the record change are saved together in one transaction.
 */
export async function resolveConflict(
  actor: AuthContext,
  conflictId: string,
  input: ResolveConflictBody,
): Promise<ConflictDto> {
  const conflict = await prisma.syncConflict.findFirst({
    where: { id: conflictId, farmId: actor.farmId, deletedAt: null },
  });
  if (!conflict) throw new AppError('NOT_FOUND', 'Conflict not found.');
  if (conflict.status !== 'PENDING') throw alreadyResolved();

  const claim = (tx: Prisma.TransactionClient, status: ConflictStatus) =>
    tx.syncConflict.updateMany({
      where: { id: conflict.id, status: 'PENDING' },
      data: {
        status,
        resolvedById: actor.userId,
        resolvedAt: new Date(),
        deviceId: actor.deviceId,
      },
    });

  if (input.resolution === 'KEEP_EXISTING') {
    const result = await claim(prisma, 'KEPT_EXISTING');
    if (result.count === 0) throw alreadyResolved();
  } else {
    const reason = requireReason(input.reason);
    const incoming = createEggBodySchema.parse(conflict.payload);
    await prisma.$transaction(async (tx) => {
      // Claim first: if two managers press "Replace" at once, only one goes through.
      const result = await claim(tx, 'REPLACED');
      if (result.count === 0) throw alreadyResolved();
      try {
        await updateEggCollection(
          actor,
          conflict.existingRecordId,
          {
            healthyEggs: incoming.healthyEggs,
            damagedEggs: incoming.damagedEggs,
            notes: incoming.notes ?? null,
            reason,
          },
          tx,
        );
      } catch (error) {
        if (error instanceof AppError && error.code === 'NOT_FOUND') {
          throw new AppError(
            'VALIDATION_FAILED',
            'The record that was saved first has since been deleted. Choose "Keep existing" and enter the values as a new record.',
            [{ path: 'resolution', message: 'Existing record was deleted' }],
          );
        }
        throw error;
      }
    });
  }

  const updated = await prisma.syncConflict.findUniqueOrThrow({ where: { id: conflict.id } });
  return toConflictDto(updated);
}
