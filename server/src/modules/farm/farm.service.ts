import type { Farm } from '../../generated/prisma/client.js';
import { prisma } from '../../core/db.js';
import { AppError } from '../../core/errors.js';
import type { UpdateFarmBody } from './farm.schemas.js';

export async function getFarm(farmId: string): Promise<Farm> {
  const farm = await prisma.farm.findFirst({ where: { id: farmId, deletedAt: null } });
  if (!farm) throw new AppError('NOT_FOUND', 'Farm not found.');
  return farm;
}

/** Owner-only farm settings change (FR-2.1, FR-7.1). */
export async function updateFarm(
  farmId: string,
  input: UpdateFarmBody,
  deviceId: string | null,
): Promise<Farm> {
  await getFarm(farmId);
  return prisma.farm.update({
    where: { id: farmId },
    data: { ...input, deviceId },
  });
}
