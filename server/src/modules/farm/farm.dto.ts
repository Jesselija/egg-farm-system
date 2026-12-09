import type { Farm } from '../../generated/prisma/client.js';

export interface FarmDto {
  id: string;
  name: string;
  currency: string;
  eggsPerTray: number;
  timezone: string;
  defaultLanguage: string;
  feedTrackingEnabled: boolean;
}

export function toFarmDto(farm: Farm): FarmDto {
  return {
    id: farm.id,
    name: farm.name,
    currency: farm.currency,
    eggsPerTray: farm.eggsPerTray,
    timezone: farm.timezone,
    defaultLanguage: farm.defaultLanguage,
    feedTrackingEnabled: farm.feedTrackingEnabled,
  };
}
