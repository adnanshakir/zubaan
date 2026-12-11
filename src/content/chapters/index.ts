import type { ChapterSource } from './authoring.js';
import { cafeChapter, cafeExercises, cafeItems } from './cafe/chapter.js';
import { cafeChapterHi } from './cafe/hi.js';

export const chapterSources: ChapterSource[] = [
  {
    chapter: cafeChapter,
    items: cafeItems,
    exercises: cafeExercises,
    translations: { hi: cafeChapterHi },
  },
];
