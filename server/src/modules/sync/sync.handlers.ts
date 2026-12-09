import type { AuthContext } from '../../core/auth.js';
import { deleteBodySchema } from '../../core/daily-records.js';
import { prisma } from '../../core/db.js';
import { AppError } from '../../core/errors.js';
import { parse } from '../../core/validate.js';
import { toEggCollectionDto } from '../eggs/eggs.dto.js';
import { createEggBodySchema, updateEggBodySchema } from '../eggs/eggs.schemas.js';
import * as eggs from '../eggs/eggs.service.js';
import { toFeedLogDto } from '../feed/feed.dto.js';
import { createFeedLogBodySchema, updateFeedLogBodySchema } from '../feed/feed.schemas.js';
import * as feed from '../feed/feed.service.js';
import { toHealthLogDto } from '../health/health.dto.js';
import { createHealthBodySchema, updateHealthBodySchema } from '../health/health.schemas.js';
import * as health from '../health/health.service.js';
import { toMortalityLogDto } from '../mortality/mortality.dto.js';
import {
  createMortalityBodySchema,
  updateMortalityBodySchema,
} from '../mortality/mortality.schemas.js';
import * as mortality from '../mortality/mortality.service.js';
import { findConflictForIncoming, storeEggConflict } from './sync.conflicts.js';
import type { SyncEntity } from './sync.schemas.js';

/** What happened to one created record. */
export type CreateOutcome =
  | { status: 'applied' | 'duplicate'; record: unknown }
  | { status: 'conflict'; conflictId: string; existingRecord: unknown };

/**
 * How sync push handles one kind of daily record. Every handler calls the same
 * service functions as the REST routes, so validation, permissions and business
 * rules are identical whether a record arrives online or through sync.
 */
export interface EntityHandler {
  create(actor: AuthContext, record: unknown): Promise<CreateOutcome>;
  update(actor: AuthContext, id: string, changes: unknown): Promise<unknown>;
  remove(actor: AuthContext, id: string, body: unknown): Promise<void>;
  /** The record whatever its state (used to recognise a resent delete). */
  findAny(farmId: string, id: string): Promise<{ deletedAt: Date | null } | null>;
}

const eggHandler: EntityHandler = {
  async create(actor, raw) {
    const input = parse(createEggBodySchema, raw);
    // Resent after a lost reply, when the first send already became a conflict.
    const stored = await findConflictForIncoming(actor.farmId, input.id);
    if (stored) return conflictOutcome(stored.id, stored.existingRecordId);
    try {
      const result = await eggs.createEggCollection(actor, input);
      return {
        status: result.created ? 'applied' : 'duplicate',
        record: toEggCollectionDto(result.record),
      };
    } catch (error) {
      if (!(error instanceof AppError) || error.code !== 'DUPLICATE_SESSION') throw error;
      const { existingId } = error.details as { existingId: string };
      const conflict = await storeEggConflict(actor, input, existingId);
      return conflictOutcome(conflict.id, conflict.existingRecordId);
    }
  },
  async update(actor, id, changes) {
    return toEggCollectionDto(
      await eggs.updateEggCollection(actor, id, parse(updateEggBodySchema, changes)),
    );
  },
  async remove(actor, id, body) {
    await eggs.deleteEggCollection(actor, id, parse(deleteBodySchema, body));
  },
  findAny: (farmId, id) =>
    prisma.eggCollection.findFirst({ where: { id, farmId }, select: { deletedAt: true } }),
};

async function conflictOutcome(conflictId: string, existingId: string): Promise<CreateOutcome> {
  const existing = await prisma.eggCollection.findUnique({ where: { id: existingId } });
  return {
    status: 'conflict',
    conflictId,
    existingRecord: existing ? toEggCollectionDto(existing) : null,
  };
}

const mortalityHandler: EntityHandler = {
  async create(actor, raw) {
    const result = await mortality.createMortalityLog(actor, parse(createMortalityBodySchema, raw));
    return {
      status: result.created ? 'applied' : 'duplicate',
      record: toMortalityLogDto(result.record),
    };
  },
  async update(actor, id, changes) {
    return toMortalityLogDto(
      await mortality.updateMortalityLog(actor, id, parse(updateMortalityBodySchema, changes)),
    );
  },
  async remove(actor, id, body) {
    await mortality.deleteMortalityLog(actor, id, parse(deleteBodySchema, body));
  },
  findAny: (farmId, id) =>
    prisma.mortalityLog.findFirst({ where: { id, farmId }, select: { deletedAt: true } }),
};

const healthHandler: EntityHandler = {
  async create(actor, raw) {
    const result = await health.createHealthLog(actor, parse(createHealthBodySchema, raw));
    return {
      status: result.created ? 'applied' : 'duplicate',
      record: toHealthLogDto(result.record),
    };
  },
  async update(actor, id, changes) {
    return toHealthLogDto(
      await health.updateHealthLog(actor, id, parse(updateHealthBodySchema, changes)),
    );
  },
  async remove(actor, id, body) {
    await health.deleteHealthLog(actor, id, parse(deleteBodySchema, body));
  },
  findAny: (farmId, id) =>
    prisma.healthLog.findFirst({ where: { id, farmId }, select: { deletedAt: true } }),
};

const feedHandler: EntityHandler = {
  async create(actor, raw) {
    const result = await feed.createFeedLog(actor, parse(createFeedLogBodySchema, raw));
    return {
      status: result.created ? 'applied' : 'duplicate',
      record: toFeedLogDto(result.record),
    };
  },
  async update(actor, id, changes) {
    return toFeedLogDto(
      await feed.updateFeedLog(actor, id, parse(updateFeedLogBodySchema, changes)),
    );
  },
  async remove(actor, id, body) {
    await feed.deleteFeedLog(actor, id, parse(deleteBodySchema, body));
  },
  findAny: (farmId, id) =>
    prisma.feedLog.findFirst({ where: { id, farmId }, select: { deletedAt: true } }),
};

export const handlers: Record<SyncEntity, EntityHandler> = {
  egg_collections: eggHandler,
  mortality_logs: mortalityHandler,
  health_logs: healthHandler,
  feed_logs: feedHandler,
};
