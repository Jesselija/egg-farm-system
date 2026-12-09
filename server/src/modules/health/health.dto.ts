import type { HealthLog, HealthMethod, HealthType } from '../../generated/prisma/client.js';
import { fromDbDate } from '../../core/dates.js';

export interface HealthLogDto {
  id: string;
  flockId: string;
  logDate: string;
  type: HealthType;
  product: string | null;
  dose: string | null;
  method: HealthMethod | null;
  withdrawalUntil: string | null;
  notes: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export function toHealthLogDto(row: HealthLog): HealthLogDto {
  return {
    id: row.id,
    flockId: row.flockId,
    logDate: fromDbDate(row.logDate),
    type: row.type,
    product: row.product,
    dose: row.dose,
    method: row.method,
    withdrawalUntil: row.withdrawalUntil ? fromDbDate(row.withdrawalUntil) : null,
    notes: row.notes,
    createdBy: row.createdById,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
  };
}
