import type { Table } from 'dexie';
import { db } from '../db/db';
import type {
  EggCollection,
  FeedLog,
  HealthLog,
  MortalityLog,
  OutboxEntry,
  SyncEntity,
} from '../db/types';

/**
 * Saving daily records on the phone (database design 6, "How a save works offline"):
 * the record and its outbox entry are written in ONE local transaction, so a record
 * is never saved without being queued for the server, and the screen updates at once.
 */

export interface EntityRecordMap {
  egg_collections: EggCollection;
  mortality_logs: MortalityLog;
  health_logs: HealthLog;
  feed_logs: FeedLog;
}

/** Which local table holds each synced entity. */
export const tableFor = {
  egg_collections: 'eggCollections',
  mortality_logs: 'mortalityLogs',
  health_logs: 'healthLogs',
  feed_logs: 'feedLogs',
} as const satisfies Record<SyncEntity, string>;

function table<E extends SyncEntity>(entity: E) {
  return db[tableFor[entity]] as unknown as Table<EntityRecordMap[E], string>;
}

/** Fields added by the server; the phone fills them in until the server's copy arrives. */
type ServerFields = 'createdBy' | 'createdAt' | 'updatedAt' | 'deletedAt';

/** The body the server expects for a new record of each kind (the create schemas). */
export type CreatePayload<E extends SyncEntity> = Omit<EntityRecordMap[E], ServerFields>;

/** Tells the sync engine that something new is waiting (it syncs soon if online). */
const queuedListeners = new Set<() => void>();
export function onQueued(listener: () => void): () => void {
  queuedListeners.add(listener);
  return () => queuedListeners.delete(listener);
}
function notifyQueued() {
  for (const listener of queuedListeners) listener();
}

function newEntry(
  entity: SyncEntity,
  op: OutboxEntry['op'],
  recordId: string,
  record: Record<string, unknown>,
  userId: string,
  extra: Partial<OutboxEntry> = {},
): OutboxEntry {
  return {
    opId: crypto.randomUUID(),
    entity,
    op,
    recordId,
    record,
    status: 'pending',
    attempts: 0,
    queuedAt: new Date().toISOString(),
    userId,
    ...extra,
  };
}

/** Saves a new record on the phone and queues it. Returns the local copy. */
export async function queueCreate<E extends SyncEntity>(
  entity: E,
  payload: CreatePayload<E>,
  userId: string,
): Promise<EntityRecordMap[E]> {
  const now = new Date().toISOString();
  const local = {
    ...payload,
    createdBy: userId,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  } as EntityRecordMap[E];
  await db.transaction('rw', table(entity), db.outbox, async () => {
    await table(entity).add(local);
    await db.outbox.add(
      newEntry(entity, 'create', payload.id, payload as Record<string, unknown>, userId),
    );
  });
  notifyQueued();
  return local;
}

/**
 * Manager/owner correction made on the phone. The old copy is kept in the outbox
 * entry so it can be put back if the server refuses the change and it is discarded.
 */
export async function queueUpdate<E extends SyncEntity>(
  entity: E,
  id: string,
  changes: Partial<CreatePayload<E>>,
  reason: string,
  userId: string,
): Promise<void> {
  await db.transaction('rw', table(entity), db.outbox, async () => {
    const before = await table(entity).get(id);
    if (!before) throw new Error('Record not found on this phone');
    await table(entity).put({ ...before, ...changes, updatedAt: new Date().toISOString() });
    await db.outbox.add(
      newEntry(entity, 'update', id, { id, ...changes }, userId, {
        reason,
        before: before as unknown as Record<string, unknown>,
      }),
    );
  });
  notifyQueued();
}

/** Manager/owner delete made on the phone (hidden at once, kept until the server confirms). */
export async function queueDelete(
  entity: SyncEntity,
  id: string,
  reason: string,
  userId: string,
): Promise<void> {
  await db.transaction('rw', table(entity), db.outbox, async () => {
    const before = await table(entity).get(id);
    if (!before) throw new Error('Record not found on this phone');
    await table(entity).delete(id);
    await db.outbox.add(
      newEntry(entity, 'delete', id, { id }, userId, {
        reason,
        before: before as unknown as Record<string, unknown>,
      }),
    );
  });
  notifyQueued();
}

/**
 * Removes a refused entry (Sync screen "Discard"). The phone's copy goes back to how
 * the server has it: a refused new record is removed, a refused correction or
 * delete puts the old copy back.
 */
export async function discardEntry(seq: number): Promise<void> {
  const entry = await db.outbox.get(seq);
  if (!entry) return;
  await db.transaction('rw', table(entry.entity), db.outbox, async () => {
    if (entry.op === 'create') {
      await table(entry.entity).delete(entry.recordId);
    } else if (entry.before) {
      await table(entry.entity).put(entry.before as unknown as EntityRecordMap[SyncEntity]);
    }
    await db.outbox.delete(seq);
  });
}

/** IDs of records with changes the server has not accepted yet (pull must not overwrite them). */
export async function idsWithUnsentChanges(): Promise<Set<string>> {
  const entries = await db.outbox.toArray();
  return new Set(entries.map((e) => e.recordId));
}
