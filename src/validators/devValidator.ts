import { z } from 'zod';

export const setStrengthsRequestSchema = z.object({
  body: z.strictObject({
    strength: z.number().int().min(0).max(5),
    ageDays: z.number().min(0).max(100_000_000).default(0),
  }),
});

export type SetStrengthsInput = z.infer<typeof setStrengthsRequestSchema>['body'];
