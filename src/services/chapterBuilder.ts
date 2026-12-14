import type { Types } from 'mongoose';
import type { z } from 'zod';
import type { ChapterDocument } from '../models/Chapter.js';
import { ChapterTranslation } from '../models/ChapterTranslation.js';
import { Exercise } from '../models/Exercise.js';
import { ExerciseTranslation } from '../models/ExerciseTranslation.js';
import { Item } from '../models/Item.js';
import { ItemTranslation } from '../models/ItemTranslation.js';
import { buildExercise, buildItemSentence } from '../content/chapters/build.js';
import {
  chapterSchema,
  chapterTranslationDataSchema,
  exerciseSchema,
  exerciseTranslationDataSchema,
  itemSchema,
} from '../validators/chapterValidator.js';
import type { PoolExercise, PoolItem } from '../utils/chapter-generator.js';
import { ApiError } from '../utils/ApiError.js';
import type { Language } from '../types/content.js';

export type ChapterRow = ChapterDocument & { _id: Types.ObjectId };
type LocalChapter = z.output<typeof chapterSchema>;
type ChapterContent = { chapter: LocalChapter; pool: PoolExercise[]; items: PoolItem[] };
type Entry<T> = { value: T; version: string; expiresAt: number };
const TTL_MS = 60_000;
const chapters = new Map<string, Entry<LocalChapter>>();
const bundles = new Map<string, Entry<ChapterContent>>();
const key = (row: ChapterRow, lang: string) => `${row._id}:${lang}`;
const version = (row: ChapterRow) => `${row.version ?? ''}:${row.updatedAt?.getTime() ?? 0}`;

function cached<T>(cache: Map<string, Entry<T>>, row: ChapterRow, lang: string): T | undefined {
  const entry = cache.get(key(row, lang));
  if (!entry) return undefined;
  if (entry.version !== version(row) || entry.expiresAt <= Date.now()) {
    cache.delete(key(row, lang));
    return undefined;
  }
  return entry.value;
}
function remember<T>(cache: Map<string, Entry<T>>, row: ChapterRow, lang: string, value: T): T {
  cache.set(key(row, lang), { value, version: version(row), expiresAt: Date.now() + TTL_MS });
  return value;
}
function missingTranslation(): never {
  throw new ApiError(404, 'Chapter content translation not found', 'TRANSLATION_NOT_FOUND');
}
function localize(row: ChapterRow, data: unknown): LocalChapter {
  const chapter = chapterSchema.parse(row);
  const tr = chapterTranslationDataSchema.parse(data);
  return {
    ...chapter,
    title: tr.title,
    canDo: tr.canDo,
    lessons: chapter.lessons.map((recipe) => {
      const title = tr.lessons[recipe.order]?.title;
      if (!title) missingTranslation();
      return { ...recipe, title };
    }),
  };
}

// Rows are loaded once by the service, and their versions checked once for the whole request.
export async function getChapterTitles(rows: ChapterRow[], lang: string): Promise<LocalChapter[]> {
  const values = new Map<string, LocalChapter>();
  const missing = rows.filter((row) => {
    const value = cached(chapters, row, lang);
    if (value) values.set(row._id.toString(), value);
    return !value;
  });
  if (missing.length) {
    const translations = await ChapterTranslation.find({
      chapterId: { $in: missing.map((row) => row._id) },
      lang: lang as Language,
    }).lean();
    const byId = new Map(translations.map((tr) => [tr.chapterId.toString(), tr.data as unknown]));
    for (const row of missing) {
      const data = byId.get(row._id.toString());
      if (!data) missingTranslation();
      values.set(row._id.toString(), remember(chapters, row, lang, localize(row, data)));
    }
  }
  return rows.map((row) => values.get(row._id.toString())!);
}

type TranslationRow = {
  kind: 'chapter' | 'item' | 'exercise';
  ref: Types.ObjectId;
  data?: unknown;
  text?: string;
};

export async function getChapterContent(row: ChapterRow, lang: string): Promise<ChapterContent> {
  const hit = cached(bundles, row, lang);
  if (hit) return hit;
  const parsedChapter = chapterSchema.parse(row);
  const exerciseRows = await Exercise.find({
    chapterSlug: row.slug,
    ...(parsedChapter.exerciseSlugs ? { slug: { $in: parsedChapter.exerciseSlugs } } : {}),
  }).lean();
  if (parsedChapter.exerciseSlugs && exerciseRows.length !== parsedChapter.exerciseSlugs.length)
    throw new ApiError(
      500,
      'Published chapter references missing exercises',
      'INVALID_CHAPTER_CONTENT',
    );
  const definitions = exerciseRows.map((exercise) => exerciseSchema.parse(exercise));
  // Chapter membership is the union of all its exercise references, not only this recipe's.
  const itemSlugs = [...new Set(definitions.flatMap((exercise) => exercise.itemSlugs))];
  const itemRows = await Item.find({ slug: { $in: itemSlugs } }).lean();
  if (itemRows.length !== itemSlugs.length)
    throw new ApiError(500, 'Chapter references missing items', 'INVALID_CHAPTER_CONTENT');
  // The three translation collections are fetched in ONE aggregate command.
  const translations = await ChapterTranslation.aggregate<TranslationRow>([
    { $match: { chapterId: row._id, lang } },
    { $project: { _id: 0, kind: { $literal: 'chapter' }, ref: '$chapterId', data: 1 } },
    {
      $unionWith: {
        coll: ItemTranslation.collection.name,
        pipeline: [
          { $match: { item: { $in: itemRows.map((item) => item._id) }, lang } },
          { $project: { _id: 0, kind: { $literal: 'item' }, ref: '$item', text: 1 } },
        ],
      },
    },
    {
      $unionWith: {
        coll: ExerciseTranslation.collection.name,
        pipeline: [
          { $match: { exerciseId: { $in: exerciseRows.map((exercise) => exercise._id) }, lang } },
          { $project: { _id: 0, kind: { $literal: 'exercise' }, ref: '$exerciseId', data: 1 } },
        ],
      },
    },
  ]);
  const byId = new Map(translations.map((tr) => [`${tr.kind}:${tr.ref}`, tr]));
  const chapterData = byId.get(`chapter:${row._id}`)?.data;
  if (!chapterData) missingTranslation();
  const chapter = localize(row, chapterData);
  const pool: PoolExercise[] = definitions.map((def, index) => {
    const data = byId.get(`exercise:${exerciseRows[index]._id}`)?.data;
    if (!data) missingTranslation();
    return { ...def, dto: buildExercise(def, exerciseTranslationDataSchema.parse(data)) };
  });
  const items: PoolItem[] = itemRows.map((row) => {
    const text = byId.get(`item:${row._id}`)?.text;
    if (!text) missingTranslation();
    const item = itemSchema.parse(row);
    return { ...item, sentence: buildItemSentence(item, text) };
  });
  remember(chapters, row, lang, chapter);
  return remember(bundles, row, lang, { chapter, pool, items });
}

const reviewBundles = new Map<
  string,
  { value: { pool: PoolExercise[]; items: PoolItem[] }; expiresAt: number }
>();
const REVIEW_CACHE_LIMIT = 100;

export async function getReviewContent(
  exerciseRows: Array<{ _id: Types.ObjectId; slug: string; updatedAt?: Date }>,
  lang: string,
): Promise<{ pool: PoolExercise[]; items: PoolItem[] }> {
  const now = Date.now();
  for (const [key, entry] of reviewBundles) {
    if (entry.expiresAt <= now) reviewBundles.delete(key);
  }
  const cacheKey = `${lang}:${exerciseRows
    .map((row) => `${row._id}:${row.updatedAt?.getTime() ?? 0}`)
    .sort()
    .join(',')}`;
  const hit = reviewBundles.get(cacheKey);
  if (hit && hit.expiresAt > Date.now()) return hit.value;
  const definitions = exerciseRows.map((row) => exerciseSchema.parse(row));
  const itemSlugs = [...new Set(definitions.flatMap((exercise) => exercise.itemSlugs))];
  const itemRows = await Item.find({ slug: { $in: itemSlugs } }).lean();
  if (itemRows.length !== itemSlugs.length)
    throw new ApiError(500, 'Review references missing items', 'INVALID_CHAPTER_CONTENT');
  const translations = await ItemTranslation.aggregate<TranslationRow>([
    { $match: { item: { $in: itemRows.map((item) => item._id) }, lang } },
    { $project: { _id: 0, kind: { $literal: 'item' }, ref: '$item', text: 1 } },
    {
      $unionWith: {
        coll: ExerciseTranslation.collection.name,
        pipeline: [
          { $match: { exerciseId: { $in: exerciseRows.map((row) => row._id) }, lang } },
          { $project: { _id: 0, kind: { $literal: 'exercise' }, ref: '$exerciseId', data: 1 } },
        ],
      },
    },
  ]);
  const byId = new Map(translations.map((tr) => [`${tr.kind}:${tr.ref}`, tr]));
  const pool = definitions.map((def, index) => {
    const data = byId.get(`exercise:${exerciseRows[index]._id}`)?.data;
    if (!data) missingTranslation();
    return { ...def, dto: buildExercise(def, exerciseTranslationDataSchema.parse(data)) };
  });
  const items = itemRows.map((row) => {
    const text = byId.get(`item:${row._id}`)?.text;
    if (!text) missingTranslation();
    const item = itemSchema.parse(row);
    return { ...item, sentence: buildItemSentence(item, text) };
  });
  const value = { pool, items };
  reviewBundles.set(cacheKey, { value, expiresAt: now + TTL_MS });
  while (reviewBundles.size > REVIEW_CACHE_LIMIT) {
    const oldest = reviewBundles.keys().next().value;
    if (oldest === undefined) break;
    reviewBundles.delete(oldest);
  }
  return value;
}
