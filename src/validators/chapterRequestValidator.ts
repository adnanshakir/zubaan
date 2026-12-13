import { z } from 'zod';
import { contentSlugSchema } from './chapterValidator.js';

const query = z.object({ lang: z.string().trim().min(1).optional() });
export const chapterListRequestSchema = z.object({ query });
export const chapterLessonRequestSchema = z.object({
  params: z.object({
    slug: contentSlugSchema,
    order: z
      .string()
      .regex(/^[1-9]\d*$/)
      .transform(Number)
      .pipe(z.number().int().positive().max(Number.MAX_SAFE_INTEGER)),
  }),
  query,
});
export const chapterAttemptRequestSchema = chapterLessonRequestSchema;
export const chapterConversationRequestSchema = z.object({
  params: chapterLessonRequestSchema.shape.params,
  body: z.object({ attemptId: z.string().trim().min(1) }),
});
export const chapterProgressRequestSchema = z.object({
  params: chapterLessonRequestSchema.shape.params,
  body: z.union([
    z.object({ attemptId: z.string().trim().min(1), score: z.number().int().min(0).max(100) }),
    z.object({ conversationId: z.string().trim().min(1) }),
  ]),
});
export type ChapterConversationInput = z.infer<typeof chapterConversationRequestSchema>['body'];
export type ChapterProgressInput = z.infer<typeof chapterProgressRequestSchema>['body'];
export type ChapterQuery = z.infer<typeof query>;
export type ChapterLessonParams = z.infer<typeof chapterLessonRequestSchema>['params'];
