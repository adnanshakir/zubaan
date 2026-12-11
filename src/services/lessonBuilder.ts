import { isValidObjectId } from 'mongoose';
import { Lesson } from '../models/Lesson.js';
import { LessonTranslation } from '../models/LessonTranslation.js';
import type { UserDocument } from '../models/User.js';
import { buildLesson } from '../seed/lessons/build.js';
import type {
  LessonDef,
  LessonTranslation as AuthoringTranslation,
} from '../seed/lessons/authoring.js';
import type { LessonContent } from '../seed/lessons/types.js';
import type { LessonCategory, Level } from '../types/content.js';
import { ApiError } from '../utils/ApiError.js';

export const SUPPORTED_LANGS = ['hi'] as const;
type SupportedLang = (typeof SUPPORTED_LANGS)[number];

const LESSON_CACHE_TTL_MS = 60_000;
type BuiltLesson = LessonContent & { id: string; lang: string };
type CachedLesson = { lesson: BuiltLesson; version: string; expiresAt: number };
type LessonSource = {
  _id: { toString(): string };
  slug: string;
  title: string;
  category: string;
  level: string;
  unit: string;
  order: number;
  canDo: string;
  focus: string;
  estimatedMinutes: number;
  phrases: unknown;
  vocab: unknown;
  concepts: unknown;
  drills: unknown;
  dialogue: unknown;
  version: string;
};

const cache = new Map<string, CachedLesson>();

function getCachedLesson(
  lessonId: string,
  lang: string,
  version?: string,
): BuiltLesson | undefined {
  const key = `${lessonId}:${lang}`;
  const cached = cache.get(key);
  if (!cached) return undefined;
  if (cached.expiresAt <= Date.now() || (version !== undefined && cached.version !== version)) {
    cache.delete(key);
    return undefined;
  }
  return cached.lesson;
}

function buildAndCacheLesson(
  lesson: LessonSource,
  translation: AuthoringTranslation,
  lang: string,
): BuiltLesson {
  const def: LessonDef = {
    slug: lesson.slug,
    title: lesson.title,
    category: lesson.category,
    level: lesson.level,
    unit: lesson.unit,
    order: lesson.order,
    canDo: lesson.canDo,
    focus: lesson.focus,
    estimatedMinutes: lesson.estimatedMinutes,
    phrases: lesson.phrases as LessonDef['phrases'],
    vocab: lesson.vocab as LessonDef['vocab'],
    concepts: lesson.concepts as LessonDef['concepts'],
    drills: lesson.drills as LessonDef['drills'],
    dialogue: lesson.dialogue as LessonDef['dialogue'],
  };
  const built: BuiltLesson = {
    ...buildLesson(def, translation),
    id: lesson._id.toString(),
    lang,
  };
  cache.set(`${built.id}:${lang}`, {
    lesson: built,
    version: lesson.version,
    expiresAt: Date.now() + LESSON_CACHE_TTL_MS,
  });
  return built;
}

export function resolveLang(
  requested: string | undefined,
  user: Pick<UserDocument, 'nativeLanguage'>,
): string {
  if (requested !== undefined) {
    if (!SUPPORTED_LANGS.includes(requested as SupportedLang)) {
      throw new ApiError(400, `Language is not supported: ${requested}`, 'LANG_NOT_SUPPORTED');
    }
    return requested;
  }
  return SUPPORTED_LANGS.includes(user.nativeLanguage as SupportedLang)
    ? user.nativeLanguage
    : 'hi';
}

export async function getBuiltLesson(lessonId: string, lang: string): Promise<BuiltLesson> {
  if (!isValidObjectId(lessonId)) throw new ApiError(404, 'Lesson not found');
  const cached = getCachedLesson(lessonId, lang);
  if (cached) return cached;

  const lesson = await Lesson.findById(lessonId).lean();
  if (!lesson) throw new ApiError(404, 'Lesson not found');
  const translation = await LessonTranslation.findOne({ lessonId: lesson._id, lang }).lean();
  if (!translation)
    throw new ApiError(404, 'Lesson translation not found', 'TRANSLATION_NOT_FOUND');
  return buildAndCacheLesson(lesson, translation.data as AuthoringTranslation, lang);
}

export async function getBuiltLessons(
  filters: { category?: LessonCategory; level?: Level },
  lang: string,
): Promise<BuiltLesson[]> {
  const lessons = await Lesson.find(filters).lean();
  const cachedById = new Map<string, BuiltLesson>();
  const uncachedLessons: typeof lessons = [];
  for (const lesson of lessons) {
    const lessonId = lesson._id.toString();
    const cached = getCachedLesson(lessonId, lang, lesson.version);
    if (cached) cachedById.set(lessonId, cached);
    else uncachedLessons.push(lesson);
  }

  if (uncachedLessons.length === 0) {
    return lessons.map((lesson) => cachedById.get(lesson._id.toString())!);
  }

  const lessonIds = uncachedLessons.map((lesson) => lesson._id);
  const translations = await LessonTranslation.find({
    lessonId: { $in: lessonIds },
    lang,
  }).lean();
  const translationsByLessonId = new Map(
    translations.map((translation) => [translation.lessonId.toString(), translation]),
  );

  return lessons.map((lesson) => {
    const lessonId = lesson._id.toString();
    const cached = cachedById.get(lessonId);
    if (cached) return cached;

    const translation = translationsByLessonId.get(lessonId);
    if (!translation)
      throw new ApiError(404, 'Lesson translation not found', 'TRANSLATION_NOT_FOUND');
    return buildAndCacheLesson(lesson, translation.data as AuthoringTranslation, lang);
  });
}
