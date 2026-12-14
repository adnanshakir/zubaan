import type { Types } from 'mongoose';
import { LearnerItem } from '../models/LearnerItem.js';
import { Item } from '../models/Item.js';
import { Exercise } from '../models/Exercise.js';
import { LessonAttempt } from '../models/LessonAttempt.js';
import type { UserDocument } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { buildExerciseLesson } from '../utils/chapter-generator.js';
import { dueItems, selectReviewExercises } from '../utils/review.js';
import { resolveLang } from './contentLanguage.js';
import { getReviewContent } from './chapterBuilder.js';

type ReviewUser = UserDocument & { _id: Types.ObjectId };

async function loadDue(userId: Types.ObjectId) {
  const rows = await LearnerItem.find({ userId })
    .select('itemSlug strength lastSeenAt -_id')
    .lean();
  return dueItems(rows, new Date(Date.now()));
}

export async function getReviewSummary(userId: Types.ObjectId) {
  const dueCount = (await loadDue(userId)).length;
  return { available: dueCount > 0, dueCount };
}

export async function getReview(user: ReviewUser) {
  const due = await loadDue(user._id);
  if (!due.length) return { available: false, dueCount: 0, items: [] };
  const first = due.slice(0, 10);
  const items = await Item.find({ slug: { $in: first.map((row) => row.itemSlug) } })
    .select('slug text -_id')
    .lean();
  const text = new Map(items.map((row) => [row.slug, row.text]));
  return {
    available: true,
    dueCount: due.length,
    items: first.map((row) => ({
      itemSlug: row.itemSlug,
      text: text.get(row.itemSlug) ?? row.itemSlug,
      strength: row.strength,
      kind: row.kind,
    })),
  };
}

export async function createReviewAttempt(user: ReviewUser) {
  const due = await loadDue(user._id);
  if (!due.length) throw new ApiError(409, 'Nothing to review yet', 'NOTHING_DUE');
  const focus = due.slice(0, 10);
  const exerciseRows = await Exercise.find({
    itemSlugs: { $in: focus.map((row) => row.itemSlug) },
  }).lean();
  const lang = resolveLang(undefined, user);
  const content = await getReviewContent(exerciseRows, lang);
  const selected = selectReviewExercises(focus, content.pool);
  const warnings =
    selected.length < 8 ? [`Pool has ${selected.length} review exercises; requested 8.`] : [];
  if (!selected.length)
    throw new ApiError(409, 'No review exercises available', 'REVIEW_POOL_EMPTY');
  const lesson = buildExerciseLesson(
    lang,
    { slug: 'review', hintsDefault: user.level === 'beginner', level: user.level },
    {
      order: 1,
      role: 'build',
      title: 'Review',
      length: 8,
      exerciseTypes: [...new Set(selected.map((exercise) => exercise.type))],
      difficulty: { min: 1, max: 5 },
    },
    content.items,
    selected,
    warnings,
  );
  const picks = new Map(lesson.meta.picks.map((pick) => [pick.exerciseSlug, pick]));
  const snapshot = lesson.stages.flatMap((stage) =>
    stage.exercises.map((exercise) => {
      const pick = picks.get(exercise.id)!;
      return {
        exerciseId: exercise.id,
        stageId: stage.id,
        slug: pick.exerciseSlug,
        type: pick.type,
        difficulty: pick.difficulty,
        itemSlugs: pick.itemSlugs,
      };
    }),
  );
  const reviewItems = focus
    .filter((item) => snapshot.some((row) => row.itemSlugs.includes(item.itemSlug)))
    .map((item) => ({ itemSlug: item.itemSlug, strengthBefore: item.strength }));
  const attempt = await LessonAttempt.create({
    userId: user._id,
    source: 'review',
    chapterLesson: lesson,
    chapterSnapshot: snapshot,
    reviewItems,
  });
  return { attemptId: attempt._id.toString(), lesson, snapshot };
}
