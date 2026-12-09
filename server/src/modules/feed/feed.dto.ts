import type { FeedLog, FeedType } from '../../generated/prisma/client.js';
import { fromDbDate } from '../../core/dates.js';

export interface FeedTypeDto {
  id: string;
  name: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export function toFeedTypeDto(row: FeedType): FeedTypeDto {
  return {
    id: row.id,
    name: row.name,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export interface FeedLogDto {
  id: string;
  flockId: string;
  feedTypeId: string;
  logDate: string;
  quantityKg: number;
  notes: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export function toFeedLogDto(row: FeedLog): FeedLogDto {
  return {
    id: row.id,
    flockId: row.flockId,
    feedTypeId: row.feedTypeId,
    logDate: fromDbDate(row.logDate),
    quantityKg: row.quantityKg.toNumber(),
    notes: row.notes,
    createdBy: row.createdById,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
  };
}
