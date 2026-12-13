import { isValidObjectId, startSession, type Types } from 'mongoose';
import { Lesson } from '../models/Lesson.js';
import type { UserDocument } from '../models/User.js';
import { User } from '../models/User.js';
import { getBuiltLesson, resolveLang } from './lessonBuilder.js';
import { LessonAttempt, type LessonAttemptDocument } from '../models/LessonAttempt.js';
import { ApiError } from '../utils/ApiError.js';
import { assertLessonUnlocked, type ProgressUser } from './progressService.js';
import type { AttemptResultInput, CompleteAttemptInput } from '../validators/attemptValidator.js';
import type { Correction } from './conversationLlmService.js';
import { getChapterLesson } from './chapterService.js';
import { LearnerItem } from '../models/LearnerItem.js';
import { chapterLessonStatus } from './chapterProgressService.js';

type Exercise = {
  id: string;
  type: string;
  mistakeType?: Correction['type'];
  sentence?: string;
  correct?: string;
  answer?: string;
  accept?: readonly string[];
  text?: string;
  explanation?: string;
};

type Stage = { id: string; exercises: readonly Exercise[] };

function findAttempt(userId: Types.ObjectId, attemptId: string): Promise<LessonAttemptDocument> {
  if (!isValidObjectId(attemptId)) throw new ApiError(404, 'Attempt not found');
  return LessonAttempt.findOne({ _id: attemptId, userId }).then((attempt) => {
    if (!attempt) throw new ApiError(404, 'Attempt not found');
    return attempt;
  });
}

async function getExercise(
  attempt: LessonAttemptDocument,
  exerciseId: string,
  user: Pick<UserDocument, 'nativeLanguage'>,
) {
  const lesson = await getBuiltLesson(attempt.lessonId!.toString(), resolveLang(undefined, user));
  const stages = lesson.stages as readonly Stage[];
  for (const stage of stages) {
    const exercise = stage.exercises.find((candidate) => candidate.id === exerciseId);
    if (exercise) return { lesson, stage, exercise };
  }
  throw new ApiError(400, 'Exercise does not belong to this lesson');
}

function validateAnswer(exercise: Exercise, answer: string | string[] | undefined): void {
  if (answer === undefined) return;
  if (
    ['mcq', 'gap', 'listen_pick', 'type_gap', 'dictation', 'reply_speak'].includes(exercise.type) &&
    typeof answer !== 'string'
  ) {
    throw new ApiError(400, 'answer must be a string');
  }
  if (typeof answer === 'string') {
    const storedText =
      ['gap', 'type_gap'].includes(exercise.type) && exercise.sentence
        ? exercise.sentence.replace('___', answer)
        : answer;
    const maxLength = ['type_gap', 'dictation'].includes(exercise.type) ? 200 : 500;
    if (storedText.length > maxLength) {
      throw new ApiError(400, `answer must produce text of at most ${maxLength} characters`);
    }
  }
  if (exercise.type === 'order_words') {
    if (
      !Array.isArray(answer) ||
      answer.length > 30 ||
      answer.some((word) => word.length > 40) ||
      answer.join(' ').length > 500
    ) {
      throw new ApiError(400, 'answer must be an array of up to 30 words of 40 characters');
    }
  }
}

function mistakeText(
  exercise: Exercise,
  answer: string | string[],
): { original: string; corrected: string } {
  if (exercise.type === 'gap' || exercise.type === 'type_gap') {
    return {
      original: exercise.sentence!.replace('___', String(answer)),
      corrected: exercise.sentence!.replace(
        '___',
        exercise.type === 'type_gap' ? exercise.accept![0] : exercise.correct!,
      ),
    };
  }
  if (exercise.type === 'dictation') {
    return { original: String(answer), corrected: exercise.text! };
  }
  if (exercise.type === 'order_words') {
    return { original: (answer as string[]).join(' '), corrected: exercise.answer! };
  }
  return { original: String(answer), corrected: exercise.correct! };
}

function response(attempt: LessonAttemptDocument) {
  return {
    attemptId: attempt._id.toString(),
    lessonId: attempt.lessonId?.toString() ?? null,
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
          chapterLesson: attempt.chapterLesson,
        }
      : {}),
    ...(attempt.source === 'review'
      ? {
          source: 'review',
          chapterLesson: attempt.chapterLesson,
          reviewItems: (attempt.reviewItems ?? []).map((item) => {
            const change = attempt.results.reduce((sum, result) => {
              const exercise = attempt.chapterSnapshot?.find(
                (row) => row.exerciseId === result.exerciseId,
              );
              if (!exercise?.itemSlugs.includes(item.itemSlug!)) return sum;
              return sum + (result.result === 'correct' || result.result === 'said' ? 1 : -1);
            }, 0);
            return {
              itemSlug: item.itemSlug,
              strengthBefore: item.strengthBefore,
              strengthAfter: Math.max(0, Math.min(5, (item.strengthBefore ?? 0) + change)),
            };
          }),
        }
      : {}),
  };
}

type ChapterExerciseLesson = Exclude<
  Awaited<ReturnType<typeof getChapterLesson>>,
  { lessonId: string }
>;

export async function createChapterAttempt(
  user: UserDocument & { _id: Types.ObjectId },
  slug: string,
  order: number,
  lang?: string,
) {
  const status = await chapterLessonStatus(user._id, slug, order);
  if (status === 'locked')
    throw new ApiError(
      403,
      'Finish the previous chapter lesson to unlock this one.',
      'LESSON_LOCKED',
    );
  const lesson = await getChapterLesson(slug, order, user, lang);
  if ('lessonId' in lesson) {
    const attempt = await LessonAttempt.create({
      userId: user._id,
      source: 'chapter',
      role: 'challenge',
      chapterSlug: slug,
      lessonOrder: order,
      lessonId: lesson.lessonId,
      chapterLesson: lesson,
      chapterSnapshot: [],
    });
    return { attemptId: attempt._id.toString(), lesson };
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

export async function createAttempt(userId: Types.ObjectId, lessonId: string) {
  const user = await User.findById(userId);
  if (!user) throw new ApiError(404, 'User not found');
  await assertLessonUnlocked(user as ProgressUser, lessonId);
  if (!isValidObjectId(lessonId) || !(await Lesson.exists({ _id: lessonId }))) {
    throw new ApiError(404, 'Lesson not found');
  }
  const attempt = await LessonAttempt.create({ lessonId, userId });
  return { attemptId: attempt._id.toString() };
}

export async function recordAttemptResult(
  userId: Types.ObjectId,
  attemptId: string,
  input: AttemptResultInput,
) {
  const attempt = await findAttempt(userId, attemptId);
  if (attempt.source === 'chapter' || attempt.source === 'review')
    return recordChapterResult(attempt, input);
  const user = await User.findById(userId).select('nativeLanguage').lean();
  if (!user) throw new ApiError(404, 'User not found');
  const { stage, exercise } = await getExercise(attempt, input.exerciseId, user);
  validateAnswer(exercise, input.answer);
  const allowed = [
    'mcq',
    'gap',
    'listen_pick',
    'order_words',
    'match_pairs',
    'type_gap',
    'dictation',
  ].includes(exercise.type)
    ? ['correct', 'wrong']
    : exercise.type === 'reply_speak' || exercise.type === 'speak'
      ? ['said', 'close', 'missed', 'skipped']
      : [];
  if (!allowed.includes(input.result)) throw new ApiError(400, 'Invalid result for exercise type');

  const existing = attempt.results.find((result) => result.exerciseId === input.exerciseId);
  if (input.retry) {
    if (!existing || !['correct', 'wrong'].includes(input.result)) {
      throw new ApiError(400, 'Invalid retry result');
    }
    existing.retryResult = input.result as 'correct' | 'wrong';
    await attempt.save();
    return { recorded: true };
  }
  if (existing) return { recorded: false };

  const result = {
    exerciseId: input.exerciseId,
    stageId: stage.id,
    type: exercise.type,
    result: input.result,
  } as LessonAttemptDocument['results'][number];
  if (input.result === 'wrong' && exercise.mistakeType && input.answer !== undefined) {
    const text = mistakeText(exercise, input.answer);
    result.original = text.original;
    result.corrected = text.corrected;
    result.explanation = exercise.explanation;
    result.mistakeType = exercise.mistakeType;
  }
  attempt.results.push(result);
  await attempt.save();
  return { recorded: true };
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
