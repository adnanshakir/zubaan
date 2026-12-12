import type { Types } from 'mongoose';
import { Chapter } from '../models/Chapter.js';
import { LearnerItem } from '../models/LearnerItem.js';
import { Lesson } from '../models/Lesson.js';
import type { UserDocument } from '../models/User.js';
import { levels } from '../types/content.js';
import { ApiError } from '../utils/ApiError.js';
import {
  chapterLessonMeta,
  compareSlugs,
  generateChapterLesson,
} from '../utils/chapter-generator.js';
import { chapterSchema } from '../validators/chapterValidator.js';
import { resolveLang } from './lessonBuilder.js';
import { getChapterContent, getChapterTitles } from './chapterBuilder.js';

type ChapterUser = UserDocument & { _id: Types.ObjectId };

export async function listChapters(user: ChapterUser, requestedLang?: string) {
  const lang = resolveLang(requestedLang, user);
  const rows = await Chapter.find().lean();
  const chapters = await getChapterTitles(rows, lang);
  return chapters
    .sort(
      (a, b) =>
        levels.indexOf(a.level) - levels.indexOf(b.level) ||
        a.order - b.order ||
        compareSlugs(a.slug, b.slug),
    )
    .map((chapter) => ({
      slug: chapter.slug,
      title: chapter.title,
      canDo: chapter.canDo,
      level: chapter.level,
      order: chapter.order,
      lessons: [...chapter.lessons]
        .sort((a, b) => a.order - b.order)
        .map(({ order, role, title, length }) => ({ order, role, title, length })),
    }));
}

export async function getChapterLesson(
  slug: string,
  order: number,
  user: ChapterUser,
  requestedLang?: string,
) {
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
