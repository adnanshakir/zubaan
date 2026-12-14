import { z } from 'zod';
import { goals } from '../types/content.js';

export const userPatchRequestSchema = z.object({
  body: z.strictObject({
    name: z.string().trim().max(50).optional(),
    nativeLanguage: z.literal('hi').optional(),
    goal: z.enum(goals).optional(),
    dailyGoalMinutes: z.number().int().min(1).max(1440).optional(),
    settings: z.strictObject({ unlockAll: z.boolean().optional() }).optional(),
  }),
});

export type UserPatchInput = z.infer<typeof userPatchRequestSchema>['body'];
