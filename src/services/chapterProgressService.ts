import { isValidObjectId, startSession } from 'mongoose';
import { Chapter } from '../models/Chapter.js';
import { ChapterProgress } from '../models/ChapterProgress.js';
import { Conversation } from '../models/Conversation.js';
import { LessonAttempt } from '../models/LessonAttempt.js';
import { env } from '../config/env.js';
import { applyResult } from '../utils/chapter-result.js';
import { ApiError } from '../utils/ApiError.js';
import { assertChapterLessonUnlocked, type ChapterUser } from './chapterService.js';

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 11000;
}

async function withProgressTransaction(
  session: Awaited<ReturnType<typeof startSession>>,
  work: () => Promise<void>,
) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await session.withTransaction(work);
      return;
    } catch (error) {
      if (!isDuplicateKeyError(error) || attempt === 2) throw error;
    }
  }
}

export async function saveChapterProgress(
  user: ChapterUser,
  slug: string,
  order: number,
  attemptId: string,
  score: number,
) {
  if (!isValidObjectId(attemptId)) throw new ApiError(400, 'Invalid attemptId');
  await assertChapterLessonUnlocked(user, slug, order);
  const userId = user._id;
  const chapter = await Chapter.findOne({ slug })
    .select('testOutScore lessons.order lessons.role')
    .lean();
  if (!chapter) throw new ApiError(404, 'Chapter not found');
  const recipe = chapter.lessons.find((lesson) => lesson.order === order);
  if (!recipe) throw new ApiError(404, 'Chapter lesson not found');
  const attempt = await LessonAttempt.findOne({
    _id: attemptId,
    userId,
    source: 'chapter',
    chapterSlug: slug,
    lessonOrder: order,
  });
  if (!attempt) throw new ApiError(404, 'Attempt not found');
  if (!attempt.completedAt) throw new ApiError(400, 'Attempt must be completed');
  if (recipe.role === 'challenge')
    throw new ApiError(400, 'Challenge progress requires a completed conversation');
  if (
    attempt.chapterSnapshot?.some(
      (exercise) => !attempt.results.some((result) => result.exerciseId === exercise.exerciseId),
    )
  ) {
    throw new ApiError(400, 'All exercises need a result');
  }
  if (!attempt.chapterSnapshot?.length) throw new ApiError(400, 'Attempt has no exercises');
  const lessonOrders = chapter.lessons.map((lesson) => lesson.order);
  const session = await startSession();
  let response: ReturnType<typeof chapterProgressResponse> | undefined;
  try {
    await withProgressTransaction(session, async () => {
      let document = await ChapterProgress.findOne({
        userId,
        chapterSlug: slug,
        lessonOrder: order,
      }).session(session);
      if (document?.attemptIds.some((id) => id.equals(attempt._id))) {
        const rows = await ChapterProgress.find({ userId, chapterSlug: slug })
          .select('lessonOrder passed testedOut')
          .session(session)
          .lean();
        response = chapterProgressResponse(
          document,
          lessonOrders,
          false,
          chapterCompleted(chapter.lessons, rows),
        );
        return;
      }
      if (score !== chapterScore(attempt.chapterSnapshot ?? [], attempt.results))
        throw new ApiError(400, 'Score does not match the attempt results');
      const result = applyResult(
        document
          ? { bestScore: document.bestScore, attempts: document.attempts, passed: document.passed }
          : undefined,
        score,
        env.LESSON_PASS_SCORE,
      );
      if (!document)
        document = new ChapterProgress({ userId, chapterSlug: slug, lessonOrder: order });
      document.bestScore = result.next.bestScore;
      document.lastScore = score;
      document.attempts = result.next.attempts;
      document.passed = result.next.passed;
      if (result.newlyPassed) document.passedAt = new Date();
      document.attemptIds.push(attempt._id);
      await document.save({ session });
      const rows = await ChapterProgress.find({ userId, chapterSlug: slug })
        .select('lessonOrder passed testedOut')
        .session(session)
        .lean();
      response = chapterProgressResponse(
        document,
        lessonOrders,
        result.newlyPassed,
        chapterCompleted(chapter.lessons, rows),
      );
    });
  } finally {
    await session.endSession();
  }
  if (!response) throw new ApiError(500, 'Chapter progress was not saved');
  return response;
}

function chapterScore(
  exercises: readonly {
    exerciseId?: string | null;
    stageId?: string | null;
    type?: string | null;
  }[],
  results: readonly { exerciseId: string; result: string }[],
) {
  const byId = new Map(results.map((result) => [result.exerciseId, result.result]));
  const speaking = (exercise: { type?: string | null }) =>
    exercise.type === 'speak' || exercise.type === 'reply_speak';
  const parts = [
    {
      weight: 0.14,
      rows: exercises.filter((exercise) => exercise.stageId === 'words' && !speaking(exercise)),
      credit: (id: string) => (byId.get(id) === 'correct' ? 1 : 0),
    },
    {
      weight: 0.25,
      rows: exercises.filter((exercise) => exercise.stageId === 'sentences' && !speaking(exercise)),
      credit: (id: string) => (byId.get(id) === 'correct' ? 1 : 0),
    },
    {
      weight: 0.21,
      rows: exercises.filter(speaking),
      credit: (id: string) => (byId.get(id) === 'said' ? 1 : byId.get(id) === 'close' ? 0.6 : 0),
    },
  ].filter((part) => part.rows.length > 0);
  const totalWeight = parts.reduce((sum, part) => sum + part.weight, 0);
  return Math.round(
    100 *
      parts.reduce(
        (sum, part) =>
          sum +
          ((part.weight / totalWeight) *
            part.rows.reduce((earned, row) => earned + part.credit(row.exerciseId ?? ''), 0)) /
            part.rows.length,
        0,
      ),
  );
}

function chapterCompleted(
  lessons: { order: number }[],
  rows: { lessonOrder: number; passed: boolean; testedOut: boolean }[],
) {
  return (
    rows.some((row) => row.testedOut) ||
    lessons.every((lesson) => rows.some((row) => row.lessonOrder === lesson.order && row.passed))
  );
}

function chapterProgressResponse(
  document: InstanceType<typeof ChapterProgress>,
  lessonOrders: readonly number[],
  newlyPassed: boolean,
  completed: boolean,
) {
  const nextLessonOrder = lessonOrders
    .filter((order) => order > document.lessonOrder)
    .sort((a, b) => a - b)[0];
  return {
    chapterSlug: document.chapterSlug,
    lessonOrder: document.lessonOrder,
    bestScore: document.bestScore,
    attempts: document.attempts,
    passed: document.passed,
    newlyPassed,
    passScore: env.LESSON_PASS_SCORE,
    nextLessonOrder: document.passed ? (nextLessonOrder ?? null) : null,
    completed,
    testedOut: document.testedOut,
  };
}

export async function saveChallengeProgress(
  user: ChapterUser,
  slug: string,
  order: number,
  conversationId: string,
) {
  if (!isValidObjectId(conversationId)) throw new ApiError(400, 'Invalid conversationId');
  await assertChapterLessonUnlocked(user, slug, order);
  const userId = user._id;
  const chapter = await Chapter.findOne({ slug }).select('testOutScore lessons').lean();
  const recipe = chapter?.lessons.find((lesson) => lesson.order === order);
  if (!chapter || !recipe || recipe.role !== 'challenge')
    throw new ApiError(404, 'Chapter Challenge not found');
  const conversation = await Conversation.findOne({
    _id: conversationId,
    userId,
    chapterSlug: slug,
    lessonOrder: order,
  });
  if (!conversation) throw new ApiError(404, 'Challenge conversation not found');
  if (conversation.status !== 'completed')
    throw new ApiError(400, 'Conversation must be completed');
  const attempt = await LessonAttempt.findOne({
    _id: conversation.attemptId,
    userId,
    source: 'chapter',
    role: 'challenge',
    chapterSlug: slug,
    lessonOrder: order,
    lessonId: conversation.lessonId,
  });
  if (!attempt) throw new ApiError(404, 'Challenge attempt not found');
  const served = attempt.chapterLesson as
    | {
        lessonId?: string;
        chapterSlug?: string;
        lessonOrder?: number;
        meta?: { chapterSlug?: string; order?: number; role?: string; picked?: number };
      }
    | undefined;
  const challengeSnapshot = attempt.challengeSnapshot as
    { turnCount?: number; scoringRule?: string } | undefined;
  if (
    (served?.lessonId
      ? served.lessonId !== conversation.lessonId.toString()
      : served?.chapterSlug !== slug || served.lessonOrder !== order) ||
    !served ||
    served.meta?.chapterSlug !== slug ||
    served.meta.order !== order ||
    served.meta.role !== 'challenge' ||
    !Number.isSafeInteger(served.meta.picked) ||
    (served.meta.picked ?? 0) < 1 ||
    !challengeSnapshot ||
    typeof challengeSnapshot.turnCount !== 'number' ||
    challengeSnapshot.turnCount !== served.meta.picked ||
    challengeSnapshot.scoringRule !== 'first_attempt' ||
    conversation.lessonId.toString() !== chapter._id.toString()
  ) {
    throw new ApiError(400, 'Challenge attempt does not match the chapter lesson');
  }
  const score = challengeScore(
    conversation.messages,
    challengeSnapshot.turnCount,
    challengeSnapshot.scoringRule,
  );
  const session = await startSession();
  let response: ReturnType<typeof chapterProgressResponse> | undefined;
  try {
    await withProgressTransaction(session, async () => {
      let document = await ChapterProgress.findOne({
        userId,
        chapterSlug: slug,
        lessonOrder: order,
      }).session(session);
      if (document?.attemptIds.some((id) => id.equals(attempt._id))) {
        const rows = await ChapterProgress.find({ userId, chapterSlug: slug })
          .select('lessonOrder passed testedOut')
          .session(session)
          .lean();
        response = chapterProgressResponse(
          document,
          chapter.lessons.map((lesson) => lesson.order),
          false,
          chapterCompleted(chapter.lessons, rows),
        );
        return;
      }
      const previousPassed = document?.passed ?? false;
      if (!document)
        document = new ChapterProgress({ userId, chapterSlug: slug, lessonOrder: order });
      document.bestScore = Math.max(document.bestScore, score);
      document.lastScore = score;
      document.attempts += 1;
      document.passed = previousPassed || score >= env.LESSON_PASS_SCORE;
      document.testedOut =
        document.testedOut || (user.settings?.unlockAll === true && score >= chapter.testOutScore);
      if (document.passed && !previousPassed) document.passedAt = new Date();
      document.attemptIds.push(attempt._id);
      await document.save({ session });
      await LessonAttempt.updateOne(
        { _id: attempt._id, completedAt: { $exists: false } },
        { $set: { completedAt: conversation.endedAt ?? new Date() } },
        { session },
      );
      const rows = await ChapterProgress.find({ userId, chapterSlug: slug })
        .select('lessonOrder passed testedOut')
        .session(session)
        .lean();
      response = chapterProgressResponse(
        document,
        chapter.lessons.map((lesson) => lesson.order),
        document.passed && !previousPassed,
        chapterCompleted(chapter.lessons, rows),
      );
    });
  } finally {
    await session.endSession();
  }
  return { ...response!, score };
}

function challengeScore(
  messages: readonly { role: string; turnIndex: number; outcome?: string | null }[],
  turnCount: number,
  scoringRule: string,
) {
  if (scoringRule !== 'first_attempt')
    throw new ApiError(400, 'Unsupported challenge scoring rule');
  let earned = 0;
  for (let index = 0; index < turnCount; index += 1) {
    const outcome = messages.find(
      (message) => message.role === 'user' && message.turnIndex === index,
    )?.outcome;
    earned += outcome === 'exact' ? 1 : outcome === 'close' ? 0.7 : 0;
  }
  return Math.round((100 * earned) / turnCount);
}
