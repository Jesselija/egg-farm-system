import type { House } from '../../generated/prisma/client.js';
import type { AuthContext } from '../../core/auth.js';
import { prisma } from '../../core/db.js';
import { AppError } from '../../core/errors.js';
import { isUniqueViolation } from '../../core/prisma-errors.js';
import type { CreateHouseBody, UpdateHouseBody } from './houses.schemas.js';

const duplicateName = () =>
  new AppError('ALREADY_EXISTS', 'A house with this name already exists.');

export function listHouses(farmId: string): Promise<House[]> {
  return prisma.house.findMany({
    where: { farmId, deletedAt: null },
    orderBy: { name: 'asc' },
  });
}

export async function getHouse(farmId: string, houseId: string): Promise<House> {
  const house = await prisma.house.findFirst({ where: { id: houseId, farmId, deletedAt: null } });
  if (!house) throw new AppError('NOT_FOUND', 'House not found.');
  return house;
}

export async function createHouse(actor: AuthContext, input: CreateHouseBody): Promise<House> {
  if (input.id) {
    const sameId = await prisma.house.findUnique({ where: { id: input.id } });
    // Re-sent after a lost reply: return what was already saved.
    if (sameId && sameId.farmId === actor.farmId) return sameId;
    if (sameId) throw new AppError('ALREADY_EXISTS', 'This ID is already in use.');
  }
  try {
    return await prisma.house.create({
      data: {
        ...(input.id ? { id: input.id } : {}),
        farmId: actor.farmId,
        name: input.name,
        capacity: input.capacity ?? null,
        notes: input.notes ?? null,
        createdById: actor.userId,
        deviceId: actor.deviceId,
      },
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw duplicateName();
    throw error;
  }
}

export async function updateHouse(
  actor: AuthContext,
  houseId: string,
  input: UpdateHouseBody,
): Promise<House> {
  await getHouse(actor.farmId, houseId);
  try {
    return await prisma.house.update({
      where: { id: houseId },
      data: { ...input, deviceId: actor.deviceId },
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw duplicateName();
    throw error;
  }
}
