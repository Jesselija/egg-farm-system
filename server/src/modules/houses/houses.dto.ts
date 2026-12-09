import type { House } from '../../generated/prisma/client.js';

export interface HouseDto {
  id: string;
  name: string;
  capacity: number | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export function toHouseDto(house: House): HouseDto {
  return {
    id: house.id,
    name: house.name,
    capacity: house.capacity,
    notes: house.notes,
    createdAt: house.createdAt.toISOString(),
    updatedAt: house.updatedAt.toISOString(),
    deletedAt: house.deletedAt ? house.deletedAt.toISOString() : null,
  };
}
