import type { Types } from 'mongoose';
import { Chapter } from '../models/Chapter.js';
import { LearnerItem } from '../models/LearnerItem.js';
import type { UserDocument } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { chapterLessonMeta, generateChapterLesson } from '../utils/chapter-generator.js';
import { computeChapterPath } from '../utils/chapter-path.js';
import { chapterSchema } from '../validators/chapterValidator.js';
import { resolveLang } from './contentLanguage.js';
import { getChapterContent, getChapterTitles } from './chapterBuilder.js';
import { ChapterProgress } from '../models/ChapterProgress.js';
import { resolvedUserLevel } from '../utils/user-level.js';
import { ChapterTranslation } from '../models/ChapterTranslation.js';
import type { Language } from '../types/content.js';
import { buildChallenge } from '../content/chapters/build.js';

export type ChapterUser = UserDocument & { _id: Types.ObjectId };

export async function getChapterPathForUser(user: ChapterUser, requestedLang?: string) {
  const lang = resolveLang(requestedLang, user);
  const [rows, progress] = await Promise.all([
    Chapter.find().lean(),
    ChapterProgress.find({ userId: user._id })
      .select('chapterSlug lessonOrder bestScore passed testedOut')
      .lean(),
  ]);
  const chapters = await getChapterTitles(rows, lang);
  return {
    chapters,
    path: computeChapterPath(chapters, progress, resolvedUserLevel(user), user.settings?.unlockAll),
  };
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
      passedLessons: item.passedLessons,
      status: item.status,
      isCurrent: item.isCurrent,
      skippedBelowStart: item.skippedBelowStart,
      lessons: item.lessons,
    };
  });
}

export async function assertChapterLessonUnlocked(user: ChapterUser, slug: string, order: number) {
  const [chapters, progress] = await Promise.all([
    Chapter.find().lean(),
    ChapterProgress.find({ userId: user._id })
      .select('chapterSlug lessonOrder passed testedOut')
      .lean(),
  ]);
  const item = computeChapterPath(
    chapters,
    progress,
    resolvedUserLevel(user),
    user.settings?.unlockAll,
  ).items.find((chapter) => chapter.slug === slug);
  if (!item) throw new ApiError(404, 'Chapter not found');
  const lesson = item.lessons.find((lesson) => lesson.order === order);
  if (!lesson) throw new ApiError(404, 'Chapter lesson not found');
  if (lesson.status === 'locked') {
    const message = item.skippedBelowStart
      ? 'This chapter is below your starting level.'
      : 'Finish the available lesson to unlock this one.';
    throw new ApiError(403, message, 'LESSON_LOCKED');
  }
}

export async function getChapterLesson(
  slug: string,
  order: number,
  user: ChapterUser,
  requestedLang?: string,
  options: { includeChallengeSnapshot?: boolean } = {},
) {
  await assertChapterLessonUnlocked(user, slug, order);
  const lang = resolveLang(requestedLang, user);
  const row = await Chapter.findOne({ slug }).lean();
  if (!row) throw new ApiError(404, 'Chapter not found');
  const parsed = chapterSchema.parse(row);
  const recipe = parsed.lessons.find((recipe) => recipe.order === order);
  if (!recipe) throw new ApiError(404, 'Chapter lesson not found');
  if (recipe.role === 'challenge') {
    const [chapter] = await getChapterTitles([row], lang);
    const localizedRecipe = chapter.lessons.find((recipe) => recipe.order === order)!;
    const dialogue = parsed.dialogue;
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
    const lesson = {
      chapterSlug: slug,
      lessonOrder: order,
      lang,
      meta: chapterLessonMeta(chapter, localizedRecipe, dialogue.turns.length, warnings),
    };
    if (!options.includeChallengeSnapshot) return lesson;
    const translation = await ChapterTranslation.findOne({
      chapterId: row._id,
      lang: lang as Language,
    }).lean();
    if (!translation)
      throw new ApiError(404, 'Chapter content translation not found', 'TRANSLATION_NOT_FOUND');
    const script = buildChallenge(parsed, translation.data);
    return {
      ...lesson,
      challengeChapterId: row._id,
      challengeSnapshot: {
        lang,
        title: localizedRecipe.title,
        ...script,
        turnCount: script.chat.turns.length,
        scoringRule: 'first_attempt' as const,
      },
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
