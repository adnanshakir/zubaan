import type { z } from 'zod';
import type { Language } from '../../types/content.js';
import type {
  chapterSchema,
  chapterTranslationDataSchema,
  exerciseSchema,
  exerciseTranslationDataSchema,
  itemSchema,
} from '../../validators/chapterValidator.js';

export type ItemDef = z.input<typeof itemSchema>;
export type ExerciseDef = z.infer<typeof exerciseSchema>;
export type ChapterDef = z.input<typeof chapterSchema>;
export type ExerciseTranslationData = z.infer<typeof exerciseTranslationDataSchema>;
export interface ChapterTranslation {
  lang: Language;
  chapter: z.infer<typeof chapterTranslationDataSchema>;
  items: Record<string, string>;
  exercises: Record<string, ExerciseTranslationData>;
}
export interface ChapterSource {
  chapter: ChapterDef;
  items: ItemDef[];
  exercises: ExerciseDef[];
  translations: Partial<Record<Language, ChapterTranslation>>;
}
