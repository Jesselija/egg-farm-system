import { randomUUID } from 'node:crypto';
import { addDays, todayInFarmTz } from '../core/dates.js';
import { as } from './helpers.js';

/** Today's farm date and n days before/after it, as "YYYY-MM-DD". */
export function day(offset = 0): string {
  return addDays(todayInFarmTz(), offset);
}

/** Creates a house through the API and returns its ID. */
export async function makeHouse(token: string, name = 'House 1'): Promise<string> {
  const res = await as(token).post('/api/v1/houses').send({ name });
  if (res.status !== 201)
    throw new Error(`House failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data.id as string;
}

interface FlockOptions {
  houseId: string;
  code?: string;
  stage?: 'REARING' | 'LAYING';
  placementDate?: string;
  ageAtPlacementWeeks?: number;
  initialCount?: number;
}

/** Creates a flock through the API and returns the full flock object. */
export async function makeFlock(token: string, options: FlockOptions) {
  const res = await as(token)
    .post('/api/v1/flocks')
    .send({
      id: randomUUID(),
      houseId: options.houseId,
      code: options.code ?? 'Layers 2026-A',
      placementDate: options.placementDate ?? day(-60),
      ageAtPlacementWeeks: options.ageAtPlacementWeeks ?? 18,
      initialCount: options.initialCount ?? 1700,
      stage: options.stage ?? 'LAYING',
    });
  if (res.status !== 201)
    throw new Error(`Flock failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data as { id: string; code: string; liveCount: number; ageWeeks: number };
}

/** A valid egg-collection body for today's morning session. */
export function eggBody(flockId: string, overrides: Record<string, unknown> = {}) {
  return {
    id: randomUUID(),
    flockId,
    collectionDate: day(0),
    session: 'MORNING',
    healthyEggs: 1574,
    damagedEggs: 9,
    ...overrides,
  };
}
