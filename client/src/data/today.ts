import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import type { Session } from '../db/types';
import { sessionForNow, todayInFarmTz } from '../lib/dates';
import type { FlockView } from './flocks';

/** Today's totals for the Home screens, worked out from the records on this phone. */
export interface TodaySummary {
  date: string;
  healthyEggs: number;
  damagedEggs: number;
  deaths: number;
  /** Healthy eggs per collection today. */
  sessionEggs: Record<Session, number>;
  /** Damaged eggs per collection today. */
  sessionDamaged: Record<Session, number>;
  /** When each collection was last recorded today (ISO time), if it was. */
  sessionRecordedAt: Record<Session, string | null>;
  /** Laying flocks that already have each session recorded today. */
  recorded: Record<Session, Set<string>>;
}

export async function loadToday(today: string = todayInFarmTz()): Promise<TodaySummary> {
  const [eggs, deaths] = await Promise.all([
    db.eggCollections.where('collectionDate').equals(today).toArray(),
    db.mortalityLogs.where('logDate').equals(today).toArray(),
  ]);
  const summary: TodaySummary = {
    date: today,
    healthyEggs: 0,
    damagedEggs: 0,
    deaths: 0,
    sessionEggs: { MORNING: 0, EVENING: 0 },
    sessionDamaged: { MORNING: 0, EVENING: 0 },
    sessionRecordedAt: { MORNING: null, EVENING: null },
    recorded: { MORNING: new Set(), EVENING: new Set() },
  };
  for (const row of eggs) {
    if (row.deletedAt) continue;
    summary.healthyEggs += row.healthyEggs;
    summary.damagedEggs += row.damagedEggs;
    summary.sessionEggs[row.session] += row.healthyEggs;
    summary.sessionDamaged[row.session] += row.damagedEggs;
    const last = summary.sessionRecordedAt[row.session];
    if (!last || row.createdAt > last) summary.sessionRecordedAt[row.session] = row.createdAt;
    summary.recorded[row.session].add(row.flockId);
  }
  for (const row of deaths) {
    if (!row.deletedAt) summary.deaths += row.count;
  }
  return summary;
}

export function useToday(): TodaySummary | undefined {
  return useLiveQuery(() => loadToday(), []);
}

/** Conflicts waiting for a manager (synced to owners and managers only). */
export function usePendingConflictCount(): number {
  return useLiveQuery(() => db.syncConflicts.where('status').equals('PENDING').count(), []) ?? 0;
}

/** True when every laying flock has this collection recorded today. */
export function sessionDone(today: TodaySummary, laying: FlockView[], session: Session): boolean {
  return laying.length > 0 && laying.every((flock) => today.recorded[session].has(flock.id));
}

/** The collection to offer next: the current one, else whichever is still missing. */
export function nextSession(
  today: TodaySummary,
  laying: FlockView[],
  now: Session = sessionForNow(),
): Session | null {
  const other: Session = now === 'MORNING' ? 'EVENING' : 'MORNING';
  if (!sessionDone(today, laying, now)) return now;
  if (!sessionDone(today, laying, other)) return other;
  return null;
}
