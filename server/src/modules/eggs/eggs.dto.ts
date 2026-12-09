import type { CollectionSession, EggCollection } from '../../generated/prisma/client.js';
import { fromDbDate } from '../../core/dates.js';

export interface EggCollectionDto {
  id: string;
  flockId: string;
  collectionDate: string;
  session: CollectionSession;
  healthyEggs: number;
  damagedEggs: number;
  notes: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export function toEggCollectionDto(row: EggCollection): EggCollectionDto {
  return {
    id: row.id,
    flockId: row.flockId,
    collectionDate: fromDbDate(row.collectionDate),
    session: row.session,
    healthyEggs: row.healthyEggs,
    damagedEggs: row.damagedEggs,
    notes: row.notes,
    createdBy: row.createdById,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
  };
}

export interface EggCounts {
  healthyEggs: number;
  damagedEggs: number;
}

export interface FlockDaySummary {
  flockId: string;
  code: string;
  morning: EggCounts | null;
  evening: EggCounts | null;
  total: EggCounts;
}

export interface DaySummaryDto {
  date: string;
  flocks: FlockDaySummary[];
}
