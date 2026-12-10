import { http } from '../api/client';
import { db } from '../db/db';
import type { Farm, FeedType, Flock, FlockStage, House, SyncConflict } from '../db/types';
import { syncAfterSettle, syncNow } from '../sync/engine';

/**
 * Manager changes that need internet (houses, flocks, stage changes, conflict
 * decisions — UI design section 4, "Works offline ✖"). Each one stores the server's
 * answer on the phone at once, so the screens update without waiting for a sync.
 */

/** Reasons must be at least this long (same as the server). */
export const MIN_REASON_LENGTH = 5;

export function reasonOk(reason: string): boolean {
  return reason.trim().length >= MIN_REASON_LENGTH;
}

export interface HouseInput {
  name: string;
  capacity: number | null;
  notes: string | null;
}

export async function saveHouse(input: HouseInput, id?: string): Promise<House> {
  const house = id
    ? await http.patch<House>(`/houses/${id}`, input)
    : await http.post<House>('/houses', { id: crypto.randomUUID(), ...input });
  await db.houses.put(house);
  return house;
}

export interface FlockInput {
  houseId: string;
  code: string;
  placementDate: string;
  ageAtPlacementWeeks: number;
  initialCount: number;
  breed: string | null;
  source: string | null;
  notes: string | null;
}

export async function createFlock(input: FlockInput & { stage: 'REARING' | 'LAYING' }) {
  const flock = await http.post<Flock>('/flocks', { id: crypto.randomUUID(), ...input });
  await db.flocks.put(flock);
  return flock;
}

/** Sends only the fields that changed; `reason` is needed for count or date changes. */
export async function updateFlock(id: string, changes: Partial<FlockInput>, reason?: string) {
  const flock = await http.patch<Flock>(`/flocks/${id}`, {
    ...changes,
    ...(reason ? { reason: reason.trim() } : {}),
  });
  await db.flocks.put(flock);
  return flock;
}

export async function changeFlockStage(id: string, stage: FlockStage, closedReason?: string) {
  const flock = await http.post<Flock>(`/flocks/${id}/stage`, {
    stage,
    ...(closedReason ? { closedReason: closedReason.trim() } : {}),
  });
  await db.flocks.put(flock);
  return flock;
}

/** Keep the first entry, or replace it with the one sent later (reason required). */
export async function resolveConflict(
  id: string,
  resolution: 'KEEP_EXISTING' | 'REPLACE',
  reason: string,
): Promise<void> {
  const conflict = await http.post<SyncConflict>(`/sync/conflicts/${id}/resolve`, {
    resolution,
    ...(reason.trim() ? { reason: reason.trim() } : {}),
  });
  await db.syncConflicts.put(conflict);
  // The replaced egg entry and its history come down now, and again once the server has settled them.
  void syncNow();
  syncAfterSettle();
}

/** Which stage changes are allowed (same as the server). */
export const NEXT_STAGES: Record<FlockStage, FlockStage[]> = {
  REARING: ['LAYING', 'CLOSED'],
  LAYING: ['CLOSED'],
  CLOSED: [],
};

export async function saveFeedType(
  input: { name?: string; isActive?: boolean },
  id?: string,
): Promise<FeedType> {
  const feedType = id
    ? await http.patch<FeedType>(`/feed-types/${id}`, input)
    : await http.post<FeedType>('/feed-types', { id: crypto.randomUUID(), name: input.name });
  await db.feedTypes.put(feedType);
  return feedType;
}

export interface FarmChanges {
  name?: string;
  eggsPerTray?: number;
  feedTrackingEnabled?: boolean;
}

/** Owner only. The new settings reach other phones at their next sync. */
export async function updateFarm(changes: FarmChanges): Promise<Farm> {
  const farm = await http.patch<Farm>('/farm', changes);
  await db.farms.put(farm);
  return farm;
}
