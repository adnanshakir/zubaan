import { isValidObjectId, startSession, type Types } from 'mongoose';
import type { UserDocument } from '../models/User.js';
import { LessonAttempt, type LessonAttemptDocument } from '../models/LessonAttempt.js';
import { ApiError } from '../utils/ApiError.js';
import type { AttemptResultInput, CompleteAttemptInput } from '../validators/attemptValidator.js';
import { getChapterLesson } from './chapterService.js';
import { publicChapterSnapshot } from '../utils/api-contract.js';
import { LearnerItem } from '../models/LearnerItem.js';

function findAttempt(userId: Types.ObjectId, attemptId: string): Promise<LessonAttemptDocument> {
  if (!isValidObjectId(attemptId)) throw new ApiError(404, 'Attempt not found');
  return LessonAttempt.findOne({
    _id: attemptId,
    userId,
    source: { $in: ['chapter', 'review'] },
  }).then((attempt) => {
    if (!attempt) throw new ApiError(404, 'Attempt not found');
    return attempt;
  });
}

function response(attempt: LessonAttemptDocument) {
  return {
    attemptId: attempt._id.toString(),
    lang: (attempt.chapterLesson as { lang?: string } | undefined)?.lang ?? 'hi',

    startedAt: attempt.startedAt,
    completedAt: attempt.completedAt ?? null,
    bestStreak: attempt.bestStreak,
    results: attempt.results.map((result) => ({
      exerciseId: result.exerciseId,
      stageId: result.stageId,
      type: result.type,
      result: result.result,
      retryResult: result.retryResult,
    })),
    mistakes: attempt.results
      .filter((result) => result.original)
      .map((result) => ({
        exerciseId: result.exerciseId,
        original: result.original,
        corrected: result.corrected,
        explanation: result.explanation,
        mistakeType: result.mistakeType,
      })),
    ...(attempt.source === 'chapter'
      ? {
          chapterSlug: attempt.chapterSlug,
          lessonOrder: attempt.lessonOrder,
          role: attempt.role,
          chapterLesson: publicChapterSnapshot(attempt.chapterLesson),
        }
      : {}),
    ...(attempt.source === 'review'
      ? {
          source: 'review',
          chapterLesson: publicChapterSnapshot(attempt.chapterLesson),
          reviewItems: (attempt.reviewItems ?? []).map((item) => {
            const strengthAfter = attempt.results.reduce((strength, result) => {
              const exercise = attempt.chapterSnapshot?.find(
                (row) => row.exerciseId === result.exerciseId,
              );
              if (!exercise?.itemSlugs.includes(item.itemSlug!)) return strength;
              const delta = result.result === 'correct' || result.result === 'said' ? 1 : -1;
              return Math.max(0, Math.min(5, strength + delta));
            }, item.strengthBefore ?? 0);
            return {
              itemSlug: item.itemSlug,
              strengthBefore: item.strengthBefore,
              strengthAfter,
            };
          }),
        }
      : {}),
  };
}

type ChapterExerciseLesson = Exclude<
  Awaited<ReturnType<typeof getChapterLesson>>,
  { chapterSlug: string }
>;

export async function createChapterAttempt(
  user: UserDocument & { _id: Types.ObjectId },
  slug: string,
  order: number,
  lang?: string,
) {
  const lesson = await getChapterLesson(slug, order, user, lang, {
    includeChallengeSnapshot: true,
  });
  if ('chapterSlug' in lesson) {
    const publicLesson = {
      chapterSlug: slug,
      lessonOrder: order,
      lang: lesson.lang,
      meta: lesson.meta,
    };
    const challengeSnapshot = 'challengeSnapshot' in lesson ? lesson.challengeSnapshot : undefined;
    if (!challengeSnapshot)
      throw new ApiError(500, 'Challenge script snapshot is missing', 'INVALID_CHAPTER_CONTENT');
    const attempt = await LessonAttempt.create({
      userId: user._id,
      source: 'chapter',
      role: 'challenge',
      chapterSlug: slug,
      lessonOrder: order,
      lessonId: 'challengeChapterId' in lesson ? lesson.challengeChapterId : undefined,
      chapterLesson: publicLesson,
      chapterSnapshot: [],
      challengeSnapshot,
    });
    return { attemptId: attempt._id.toString(), lesson: publicLesson };
  }
  const exerciseLesson = lesson as ChapterExerciseLesson;
  const picks = new Map(exerciseLesson.meta.picks.map((pick) => [pick.exerciseSlug, pick]));
  const chapterSnapshot = exerciseLesson.stages.flatMap((stage) =>
    stage.exercises.map((exercise) => {
      const pick = picks.get(exercise.id);
      if (!pick)
        throw new ApiError(500, 'Generated exercise has no pick', 'INVALID_CHAPTER_CONTENT');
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
  const attempt = await LessonAttempt.create({
    userId: user._id,
    source: 'chapter',
    role: lesson.meta.role,
    chapterSlug: slug,
    lessonOrder: order,
    chapterLesson: lesson,
    chapterSnapshot,
  });
  return { attemptId: attempt._id.toString(), lesson };
}

export async function recordAttemptResult(
  userId: Types.ObjectId,
  attemptId: string,
  input: AttemptResultInput,
) {
  const attempt = await findAttempt(userId, attemptId);
  return recordChapterResult(attempt, input);
}

async function recordChapterResult(attempt: LessonAttemptDocument, input: AttemptResultInput) {
  const exercise = attempt.chapterSnapshot?.find((row) => row.exerciseId === input.exerciseId);
  if (!exercise) throw new ApiError(400, 'Exercise does not belong to this lesson');
  const allowed = ['speak', 'reply_speak'].includes(exercise.type ?? '')
    ? ['said', 'close', 'missed', 'skipped']
    : ['correct', 'wrong'];
  if (!allowed.includes(input.result)) throw new ApiError(400, 'Invalid result for exercise type');
  if (input.retry) {
    if (!['correct', 'wrong'].includes(input.result))
      throw new ApiError(400, 'Invalid retry result');
    const updated = await LessonAttempt.updateOne(
      {
        _id: attempt._id,
        results: { $elemMatch: { exerciseId: input.exerciseId, retryResult: { $exists: false } } },
      },
      { $set: { 'results.$.retryResult': input.result } },
    );
    return { recorded: updated.modifiedCount > 0 };
  }
  const correct = input.result === 'correct' || input.result === 'said';
  const session = await startSession();
  let recorded = false;
  try {
    await session.withTransaction(async () => {
      const updated = await LessonAttempt.updateOne(
        {
          _id: attempt._id,
          userId: attempt.userId,
          'results.exerciseId': { $ne: input.exerciseId },
          completedAt: { $exists: false },
        },
        {
          $push: {
            results: {
              exerciseId: input.exerciseId,
              stageId: exercise.stageId,
              type: exercise.type,
              result: input.result,
            },
          },
        },
        { session },
      );
      recorded = updated.modifiedCount > 0;
      if (!recorded) return;
      await LearnerItem.bulkWrite(
        exercise.itemSlugs.map((itemSlug) => ({
          updateOne: {
            filter: { userId: attempt.userId, itemSlug },
            update: [
              {
                $set: {
                  strength: {
                    $min: [
                      5,
                      { $max: [0, { $add: [{ $ifNull: ['$strength', 0] }, correct ? 1 : -1] }] },
                    ],
                  },
                  correct: { $add: [{ $ifNull: ['$correct', 0] }, correct ? 1 : 0] },
                  wrong: { $add: [{ $ifNull: ['$wrong', 0] }, correct ? 0 : 1] },
                  lastSeenAt: new Date(),
                },
              },
            ],
            upsert: true,
          },
        })),
        { session },
      );
    });
  } finally {
    await session.endSession();
  }
  return { recorded };
}

export async function completeAttempt(
  userId: Types.ObjectId,
  attemptId: string,
  input: CompleteAttemptInput,
) {
  const attempt = await findAttempt(userId, attemptId);
  attempt.completedAt = new Date();
  attempt.bestStreak = input.bestStreak;
  await attempt.save();
  return response(attempt);
}

export async function getAttempt(userId: Types.ObjectId, attemptId: string) {
  return response(await findAttempt(userId, attemptId));
}
