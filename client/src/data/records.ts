import { useLiveQuery } from 'dexie-react-hooks';
import type { Table } from 'dexie';
import { useCurrentUser } from '../auth/session';
import { db } from '../db/db';
import type { RecordCorrection, SyncEntity } from '../db/types';
import { t } from '../i18n';
import { tableFor, type EntityRecordMap } from '../sync/outbox';

/** Any of the four daily records. */
export type AnyRecord = EntityRecordMap[SyncEntity];

export const ENTITIES: SyncEntity[] = [
  'egg_collections',
  'mortality_logs',
  'health_logs',
  'feed_logs',
];

export function isEntity(value: string | undefined): value is SyncEntity {
  return ENTITIES.includes(value as SyncEntity);
}

export function recordTable<E extends SyncEntity>(entity: E) {
  return db[tableFor[entity]] as unknown as Table<EntityRecordMap[E], string>;
}

/** The day a record is about. */
export function recordDate(record: AnyRecord): string {
  return 'collectionDate' in record ? record.collectionDate : record.logDate;
}

/** Newest day first; within a day, the latest entry first. */
function newestFirst(a: AnyRecord, b: AnyRecord): number {
  return recordDate(b).localeCompare(recordDate(a)) || b.createdAt.localeCompare(a.createdAt);
}

/** A flock's records of one kind, newest first (undefined while loading). */
export function useFlockRecords<E extends SyncEntity>(
  entity: E,
  flockId: string | undefined,
): EntityRecordMap[E][] | undefined {
  return useLiveQuery(async () => {
    if (!flockId) return [];
    const rows = await recordTable(entity).where('flockId').equals(flockId).toArray();
    return rows.filter((row) => !row.deletedAt).sort(newestFirst);
  }, [entity, flockId]);
}

/** One record by id: undefined while loading, null if it is not on this phone. */
export function useRecord<E extends SyncEntity>(entity: E, id: string | undefined) {
  return useLiveQuery(async () => {
    if (!id) return null;
    const row = await recordTable(entity).get(id);
    return row && !row.deletedAt ? row : null;
  }, [entity, id]);
}

/** Names of everyone on the farm, by user id (from sync), plus the person logged in. */
export function useUserNames(): Map<string, string> {
  const user = useCurrentUser();
  const users = useLiveQuery(() => db.users.toArray(), []) ?? [];
  const names = new Map(users.map((member) => [member.id, member.fullName]));
  names.set(user.id, user.fullName);
  return names;
}

/** Record ids with changes still waiting to be sent from this phone. */
export function useUnsentIds(): Set<string> {
  const entries = useLiveQuery(() => db.outbox.toArray(), []) ?? [];
  return new Set(entries.map((entry) => entry.recordId));
}

/** Corrections and deletes of one record, oldest first (owners and managers get these). */
export function useCorrections(recordId: string | undefined): RecordCorrection[] {
  return (
    useLiveQuery(async () => {
      if (!recordId) return [];
      const rows = await db.recordCorrections.where('recordId').equals(recordId).toArray();
      return rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    }, [recordId]) ?? []
  );
}

/** Labels for fields that appear in correction history. */
const FIELD_LABELS: Record<string, string> = {
  collectionDate: 'detail.date',
  logDate: 'detail.date',
  session: 'eggs.session',
  healthyEggs: 'eggs.healthy',
  damagedEggs: 'eggs.damaged',
  count: 'detail.count',
  type: 'detail.type',
  cause: 'detail.cause',
  notes: 'detail.notes',
  quantityKg: 'detail.quantity',
  feedTypeId: 'detail.feedType',
  product: 'health.product',
  dose: 'health.dose',
  method: 'health.method',
  withdrawalUntil: 'health.withdrawal',
};

export function fieldLabel(field: string): string {
  const key = FIELD_LABELS[field];
  return key ? t(key) : field;
}

const VALUE_PREFIXES = ['session', 'cause', 'deaths', 'healthType', 'method'];

/**
 * Shows a stored value in words: "MORNING" → "Morning", null → "—". `names` turns
 * ids (such as a feed type) into names.
 */
export function valueLabel(value: unknown, names?: Map<string, string>): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'number') return new Intl.NumberFormat('en-UG').format(value);
  const text = String(value);
  const name = names?.get(text);
  if (name) return name;
  for (const prefix of VALUE_PREFIXES) {
    const key = `${prefix}.${text}`;
    const label = t(key);
    if (label !== key) return label;
  }
  return text;
}

/** Feed type names by id. */
export function useFeedTypeNames(): Map<string, string> {
  const types = useLiveQuery(() => db.feedTypes.toArray(), []) ?? [];
  return new Map(types.map((type) => [type.id, type.name]));
}
