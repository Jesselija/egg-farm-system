import type { Prisma, RecordCorrection } from '../../generated/prisma/client.js';
import { prisma } from '../../core/db.js';
import { decodeCursor, toPage, type Page } from '../../core/pagination.js';
import type { ListCorrectionsQuery } from './corrections.schemas.js';

export interface CorrectionDto {
  id: string;
  entity: string;
  recordId: string;
  action: string;
  oldValues: Prisma.JsonValue;
  newValues: Prisma.JsonValue | null;
  reason: string;
  createdBy: string;
  createdByName: string;
  createdAt: string;
}

/** Correction row with the name of the person who made it. */
export type CorrectionWithAuthor = RecordCorrection & { createdBy: { fullName: string } };

/** Prisma `include` that loads the author's name. */
export const withAuthor = { createdBy: { select: { fullName: true } } } as const;

export function toCorrectionDto(row: CorrectionWithAuthor): CorrectionDto {
  return {
    id: row.id,
    entity: row.entity,
    recordId: row.recordId,
    action: row.action,
    oldValues: row.oldValues,
    newValues: row.newValues ?? null,
    reason: row.reason,
    createdBy: row.createdById,
    createdByName: row.createdBy.fullName,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * Reads the correction history (BR-6), newest first. There are no routes that
 * create, change or delete history: rows are written only inside corrections,
 * and the database refuses UPDATE and DELETE on this table.
 */
export async function listCorrections(
  farmId: string,
  query: ListCorrectionsQuery,
): Promise<Page<CorrectionDto>> {
  const where: Prisma.RecordCorrectionWhereInput = {
    farmId,
    deletedAt: null,
    ...(query.entity ? { entity: query.entity } : {}),
    ...(query.recordId ? { recordId: query.recordId } : {}),
  };
  if (query.cursor) {
    const c = decodeCursor(query.cursor);
    const createdAt = new Date(c.createdAt);
    where.AND = [{ OR: [{ createdAt: { lt: createdAt } }, { createdAt, id: { lt: c.id } }] }];
  }

  const rows = await prisma.recordCorrection.findMany({
    where,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: query.limit + 1,
    include: withAuthor,
  });

  const page = toPage(rows, query.limit, (row) => ({
    date: row.createdAt.toISOString().slice(0, 10),
    createdAt: row.createdAt.toISOString(),
    id: row.id,
  }));
  return { ...page, rows: page.rows.map(toCorrectionDto) };
}
