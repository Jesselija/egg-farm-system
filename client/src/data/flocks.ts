import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import type { Flock, House, MortalityLog, OutboxEntry } from '../db/types';
import { ageInWeeks, todayInFarmTz } from '../lib/dates';

/**
 * Flocks as the screens show them. The server sends each flock with its live count
 * and withdrawal date; the phone adds its own entries that have not been accepted
 * yet, so a death recorded offline lowers the count straight away.
 */
export interface FlockView extends Flock {
  houseName: string;
}

/** Live-bird change from one outbox entry that the server has not applied yet. */
function birdChange(entry: OutboxEntry): Array<{ flockId: string; birds: number }> {
  const before = entry.before as Partial<MortalityLog> | undefined;
  const record = entry.record as Partial<MortalityLog>;
  if (entry.op === 'create' && record.flockId && record.count) {
    return [{ flockId: record.flockId, birds: -record.count }];
  }
  if (!before?.flockId || before.count === undefined) return [];
  if (entry.op === 'delete') return [{ flockId: before.flockId, birds: before.count }];
  const after = { ...before, ...record };
  return [
    { flockId: before.flockId, birds: before.count },
    { flockId: after.flockId ?? before.flockId, birds: -(after.count ?? before.count) },
  ];
}

/** Birds lost per flock in entries the server has not applied yet. */
export function unsentBirdChanges(outbox: OutboxEntry[]): Map<string, number> {
  const changes = new Map<string, number>();
  for (const entry of outbox) {
    if (entry.entity !== 'mortality_logs') continue;
    for (const { flockId, birds } of birdChange(entry)) {
      changes.set(flockId, (changes.get(flockId) ?? 0) + birds);
    }
  }
  return changes;
}

/** All flocks with live counts, age and withdrawal worked out for today. */
export async function loadFlocks(today: string = todayInFarmTz()): Promise<FlockView[]> {
  const [flocks, houses, outbox, healthLogs] = await Promise.all([
    db.flocks.toArray(),
    db.houses.toArray(),
    db.outbox.toArray(),
    db.healthLogs.toArray(),
  ]);
  const houseNames = new Map(houses.map((house: House) => [house.id, house.name]));
  const changes = unsentBirdChanges(outbox);

  // Latest withdrawal date per flock, including treatments entered on this phone.
  const withdrawal = new Map<string, string>();
  for (const flock of flocks) {
    if (flock.withdrawalUntil) withdrawal.set(flock.id, flock.withdrawalUntil);
  }
  for (const log of healthLogs) {
    if (!log.withdrawalUntil) continue;
    const current = withdrawal.get(log.flockId);
    if (!current || log.withdrawalUntil > current) withdrawal.set(log.flockId, log.withdrawalUntil);
  }

  return flocks
    .filter((flock) => !flock.deletedAt)
    .map((flock) => {
      const until = withdrawal.get(flock.id) ?? null;
      return {
        ...flock,
        houseName: houseNames.get(flock.houseId) ?? '',
        liveCount: Math.max(0, flock.liveCount + (changes.get(flock.id) ?? 0)),
        ageWeeks: ageInWeeks(flock.placementDate, flock.ageAtPlacementWeeks, today),
        withdrawalUntil: until && until >= today ? until : null,
      };
    })
    .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
}

/** Flocks for a screen; undefined while loading. Updates when anything changes. */
export function useFlocks(): FlockView[] | undefined {
  return useLiveQuery(() => loadFlocks(), []);
}

/** Rearing flocks reach laying age at about 18 weeks (alert on the manager's Home). */
export const LAYING_AGE_WEEKS = 18;
