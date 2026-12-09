import Dexie, { type EntityTable } from 'dexie';
import type {
  EggCollection,
  Farm,
  FeedLog,
  FeedType,
  Flock,
  HealthLog,
  House,
  MetaRow,
  MortalityLog,
  OutboxEntry,
  RecordCorrection,
  SyncConflict,
  TeamMember,
} from './types';

/**
 * The phone's own database (IndexedDB through Dexie) — database design, section 6.
 * Every screen reads from here, so the app works with no internet. Sync keeps it
 * in step with the server.
 */
export class FarmDb extends Dexie {
  farms!: EntityTable<Farm, 'id'>;
  users!: EntityTable<TeamMember, 'id'>;
  houses!: EntityTable<House, 'id'>;
  flocks!: EntityTable<Flock, 'id'>;
  feedTypes!: EntityTable<FeedType, 'id'>;
  eggCollections!: EntityTable<EggCollection, 'id'>;
  mortalityLogs!: EntityTable<MortalityLog, 'id'>;
  healthLogs!: EntityTable<HealthLog, 'id'>;
  feedLogs!: EntityTable<FeedLog, 'id'>;
  syncConflicts!: EntityTable<SyncConflict, 'id'>;
  recordCorrections!: EntityTable<RecordCorrection, 'id'>;
  outbox!: EntityTable<OutboxEntry, 'seq'>;
  meta!: EntityTable<MetaRow, 'key'>;

  constructor(name = 'egg-farm') {
    super(name);
    // Only indexed fields are listed; every other field is stored too.
    this.version(1).stores({
      farms: 'id',
      users: 'id',
      houses: 'id',
      flocks: 'id, stage',
      feedTypes: 'id',
      eggCollections: 'id, collectionDate, [flockId+collectionDate+session], flockId',
      mortalityLogs: 'id, logDate, [flockId+logDate], flockId',
      healthLogs: 'id, logDate, [flockId+logDate], flockId',
      feedLogs: 'id, logDate, [flockId+logDate], flockId',
      syncConflicts: 'id, status',
      recordCorrections: 'id, recordId, createdAt',
      outbox: '++seq, opId, recordId, status',
      meta: 'key',
    });
  }
}

export const db = new FarmDb();

/** Tables holding farm data (everything except the outbox and meta). */
export const dataTables = [
  'farms',
  'users',
  'houses',
  'flocks',
  'feedTypes',
  'eggCollections',
  'mortalityLogs',
  'healthLogs',
  'feedLogs',
  'syncConflicts',
  'recordCorrections',
] as const;
export type DataTable = (typeof dataTables)[number];

/** Daily-record tables and the field holding each record's date. */
export const dailyTables = {
  eggCollections: 'collectionDate',
  mortalityLogs: 'logDate',
  healthLogs: 'logDate',
  feedLogs: 'logDate',
} as const;

// ---------- meta helpers ----------

export async function getMeta<T>(key: string): Promise<T | undefined> {
  const row = await db.meta.get(key);
  return row?.value as T | undefined;
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  await db.meta.put({ key, value });
}

export async function deleteMeta(key: string): Promise<void> {
  await db.meta.delete(key);
}

/** The phone's permanent device ID (API design 1.1), created the first time it is needed. */
export async function getDeviceId(): Promise<string> {
  const existing = await getMeta<string>('deviceId');
  if (existing) return existing;
  const id = crypto.randomUUID();
  await setMeta('deviceId', id);
  return id;
}

/** Removes all farm data and the outbox — used when a different person logs in. */
export async function clearFarmData(): Promise<void> {
  await db.transaction('rw', [...dataTables.map((t) => db[t]), db.outbox, db.meta], async () => {
    await Promise.all(dataTables.map((t) => db[t].clear()));
    await db.outbox.clear();
    await db.meta.bulkDelete(['lastPulledSeq', 'lastSyncedAt', 'user']);
  });
}
