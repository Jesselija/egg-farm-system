import type { Flock, FlockStage } from '../../generated/prisma/client.js';
import { fromDbDate } from '../../core/dates.js';

/** Numbers calculated from other tables, never typed in (FR-3.3, FR-3.4, FR-6.3). */
export interface FlockStats {
  /** Initial count minus all deaths and culls, never below 0 (BR-5). */
  liveCount: number;
  /** Age at placement plus whole weeks since placement. */
  ageWeeks: number;
  /** Latest egg-withdrawal end date that is today or later, else null. */
  withdrawalUntil: string | null;
}

/** The stored flock fields only. Sync sends this; the phone calculates the stats itself. */
export interface FlockBaseDto {
  id: string;
  houseId: string;
  code: string;
  breed: string | null;
  source: string | null;
  placementDate: string;
  ageAtPlacementWeeks: number;
  initialCount: number;
  stage: FlockStage;
  stageChangedAt: string | null;
  closedReason: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

/** What the REST API returns: stored fields plus the calculated numbers. */
export interface FlockDto extends FlockBaseDto, FlockStats {}

export function toFlockBaseDto(flock: Flock): FlockBaseDto {
  return {
    id: flock.id,
    houseId: flock.houseId,
    code: flock.code,
    breed: flock.breed,
    source: flock.source,
    placementDate: fromDbDate(flock.placementDate),
    ageAtPlacementWeeks: flock.ageAtPlacementWeeks,
    initialCount: flock.initialCount,
    stage: flock.stage,
    stageChangedAt: flock.stageChangedAt ? flock.stageChangedAt.toISOString() : null,
    closedReason: flock.closedReason,
    notes: flock.notes,
    createdAt: flock.createdAt.toISOString(),
    updatedAt: flock.updatedAt.toISOString(),
    deletedAt: flock.deletedAt ? flock.deletedAt.toISOString() : null,
  };
}

export function toFlockDto(flock: Flock, stats: FlockStats): FlockDto {
  return { ...toFlockBaseDto(flock), ...stats };
}
