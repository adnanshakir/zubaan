import type { ChapterSource } from './authoring.js';
import { cafeChapter, cafeExercises, cafeItems } from './cafe/chapter.js';
import { cafeChapterHi } from './cafe/hi.js';
import {
  introductionsChapter,
  introductionsExercises,
  introductionsItems,
} from './introductions/chapter.js';
import { introductionsChapterHi } from './introductions/hi.js';

export const chapterSources: ChapterSource[] = [
  {
    chapter: introductionsChapter,
    items: introductionsItems,
    exercises: introductionsExercises,
    translations: { hi: introductionsChapterHi },
  },
  {
    chapter: cafeChapter,
    items: cafeItems,
    exercises: cafeExercises,
    translations: { hi: cafeChapterHi },
  },
];
