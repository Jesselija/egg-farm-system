import { z } from 'zod';

/** Languages the app can show. Only English in Phase 1 (FR-9.2). */
export const SUPPORTED_LANGUAGES = ['en'] as const;

export const updateFarmBodySchema = z
  .strictObject({
    name: z.string().trim().min(2, 'Farm name is too short').max(120),
    eggsPerTray: z.number().int().min(1).max(60),
    feedTrackingEnabled: z.boolean(),
    defaultLanguage: z.enum(SUPPORTED_LANGUAGES),
  })
  .partial()
  .refine((body) => Object.keys(body).length > 0, 'Nothing to update');

export type UpdateFarmBody = z.output<typeof updateFarmBodySchema>;
