import type { MortalityCause, MortalityLog, MortalityType } from '../../generated/prisma/client.js';
import { fromDbDate } from '../../core/dates.js';

export interface MortalityLogDto {
  id: string;
  flockId: string;
  logDate: string;
  count: number;
  type: MortalityType;
  cause: MortalityCause;
  notes: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export function toMortalityLogDto(row: MortalityLog): MortalityLogDto {
  return {
    id: row.id,
    flockId: row.flockId,
    logDate: fromDbDate(row.logDate),
    count: row.count,
    type: row.type,
    cause: row.cause,
    notes: row.notes,
    createdBy: row.createdById,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
  };
}
