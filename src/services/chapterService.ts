import type { Types } from 'mongoose';
import { Chapter } from '../models/Chapter.js';
import { LearnerItem } from '../models/LearnerItem.js';
import { Lesson } from '../models/Lesson.js';
import type { UserDocument } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { chapterLessonMeta, generateChapterLesson } from '../utils/chapter-generator.js';
import { computeChapterPath } from '../utils/chapter-path.js';
import { chapterSchema } from '../validators/chapterValidator.js';
import { resolveLang } from './lessonBuilder.js';
import { getChapterContent, getChapterTitles } from './chapterBuilder.js';
import { ChapterProgress } from '../models/ChapterProgress.js';
import { resolvedUserLevel } from './progressService.js';

type ChapterUser = UserDocument & { _id: Types.ObjectId };

export async function getChapterPathForUser(user: ChapterUser, requestedLang?: string) {
  const lang = resolveLang(requestedLang, user);
  const [rows, progress] = await Promise.all([
    Chapter.find().lean(),
    ChapterProgress.find({ userId: user._id })
      .select('chapterSlug lessonOrder bestScore passed testedOut')
      .lean(),
  ]);
  const chapters = await getChapterTitles(rows, lang);
  return { chapters, path: computeChapterPath(chapters, progress, resolvedUserLevel(user)) };
}

export async function listChapters(user: ChapterUser, requestedLang?: string) {
  const { chapters, path } = await getChapterPathForUser(user, requestedLang);
  const bySlug = new Map(chapters.map((chapter) => [chapter.slug, chapter]));
  return path.items.map((item) => {
    const chapter = bySlug.get(item.slug)!;
    return {
      slug: item.slug,
      title: chapter.title,
      canDo: chapter.canDo,
      level: chapter.level,
      order: chapter.order,
      completed: item.completed,
      testedOut: item.testedOut,
      status: item.status,
      isCurrent: item.isCurrent,
      skippedBelowStart: item.skippedBelowStart,
      lessons: item.lessons,
    };
  });
}

export async function assertChapterUnlocked(user: ChapterUser, slug: string) {
  const [chapters, progress] = await Promise.all([
    Chapter.find().lean(),
    ChapterProgress.find({ userId: user._id })
      .select('chapterSlug lessonOrder passed testedOut')
      .lean(),
  ]);
  const item = computeChapterPath(chapters, progress, resolvedUserLevel(user)).items.find(
    (chapter) => chapter.slug === slug,
  );
  if (!item) throw new ApiError(404, 'Chapter not found');
  if (item.status === 'locked')
    throw new ApiError(403, 'Finish the previous chapter to unlock this one.', 'CHAPTER_LOCKED');
}

export async function getChapterLesson(
  slug: string,
  order: number,
  user: ChapterUser,
  requestedLang?: string,
) {
  await assertChapterUnlocked(user, slug);
  const lang = resolveLang(requestedLang, user);
  const row = await Chapter.findOne({ slug }).lean();
  if (!row) throw new ApiError(404, 'Chapter not found');
  const recipe = chapterSchema.parse(row).lessons.find((recipe) => recipe.order === order);
  if (!recipe) throw new ApiError(404, 'Chapter lesson not found');
  if (recipe.role === 'challenge') {
    const [chapter] = await getChapterTitles([row], lang);
    const localizedRecipe = chapter.lessons.find((recipe) => recipe.order === order)!;
    const lesson = await Lesson.findOne({ slug: recipe.dialogueLessonSlug })
      .select('_id dialogue.turns')
      .lean();
    if (!lesson) throw new ApiError(404, 'Challenge dialogue lesson not found');
    const dialogue = lesson.dialogue as { turns?: unknown[] } | undefined;
    if (!dialogue?.turns?.length)
      throw new ApiError(
        500,
        'Challenge lesson has no scripted dialogue',
        'INVALID_CHAPTER_CONTENT',
      );
    const warnings =
      dialogue.turns.length === recipe.length
        ? []
        : [`Dialogue has ${dialogue.turns.length} turns; recipe requests ${recipe.length}.`];
    // This is exactly the input to the existing POST /api/conversations flow.
    return {
      lessonId: lesson._id.toString(),
      meta: chapterLessonMeta(chapter, localizedRecipe, dialogue.turns.length, warnings),
    };
  }
  const content = await getChapterContent(row, lang);
  const learnerItems = await LearnerItem.find({
    userId: user._id,
    itemSlug: { $in: content.items.map((item) => item.slug) },
  })
    .select('itemSlug strength -_id')
    .lean();
  return generateChapterLesson({
    ...content,
    recipe: content.chapter.lessons.find((recipe) => recipe.order === order)!,
    learnerItems,
    lang,
  });
}
