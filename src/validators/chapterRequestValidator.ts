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
export type ChapterQuery = z.infer<typeof query>;
export type ChapterLessonParams = z.infer<typeof chapterLessonRequestSchema>['params'];
