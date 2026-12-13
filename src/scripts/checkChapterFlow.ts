import assert from 'node:assert/strict';
import { once } from 'node:events';
import mongoose from 'mongoose';
import app from '../app.js';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { LessonAttempt } from '../models/LessonAttempt.js';
import { LearnerItem } from '../models/LearnerItem.js';
import { ChapterProgress } from '../models/ChapterProgress.js';
import { Conversation } from '../models/Conversation.js';
import { Chapter } from '../models/Chapter.js';

async function run() {
  await mongoose.connect(env.MONGODB_URI, {
    serverSelectionTimeoutMS: 5000,
    monitorCommands: true,
  });
  let recording: string[] | undefined;
  mongoose.connection.getClient().on('commandStarted', (event) => {
    if (recording)
      recording.push(
        `${event.commandName}:${String(event.command.update ?? event.command.find ?? event.command.insert ?? '')}`,
      );
  });
  const users: mongoose.Types.ObjectId[] = [];
  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address();
    assert(address && typeof address !== 'string');
    const base = `http://127.0.0.1:${address.port}/api`;
    const user = await User.create({
      nativeLanguage: 'hi',
      level: 'beginner',
      goal: 'daily_conversation',
      placement: { selfReported: 'beginner' },
    });
    const other = await User.create({
      nativeLanguage: 'hi',
      level: 'beginner',
      goal: 'daily_conversation',
      placement: { selfReported: 'beginner' },
    });
    const testoutUser = await User.create({
      nativeLanguage: 'hi',
      level: 'beginner',
      goal: 'daily_conversation',
      placement: { selfReported: 'beginner' },
    });
    users.push(user._id, other._id, testoutUser._id);
    async function request(
      userId: mongoose.Types.ObjectId,
      path: string,
      method = 'GET',
      body?: unknown,
    ) {
      recording = [];
      const response = await fetch(base + path, {
        method,
        headers: {
          'x-user-id': userId.toString(),
          ...(body ? { 'content-type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      const operations = recording ?? [];
      const result = {
        status: response.status,
        body: (await response.json()) as Record<string, unknown>,
        commands: operations,
      };
      recording = undefined;
      if (
        path.includes('/attempts') ||
        path.includes('/progress') ||
        path.includes('/conversations') ||
        path === '/chapters'
      ) {
        console.log(
          `${method} ${path.replace(/\/[a-f0-9]{24}/g, '/:id')}: ${operations.length} DB commands (${operations.join(', ')})`,
        );
      }
      return result;
    }
    const list = await request(user._id, '/chapters');
    assert.equal(list.status, 200);
    const chapters = list.body as unknown as {
      slug: string;
      completed: boolean;
      testedOut: boolean;
      lessons: { order: number; status: string; role: string }[];
    }[];
    const chapter = chapters.find((row) => row.lessons.length >= 4);
    assert(chapter, 'Seed a chapter before running this check');
    assert.equal(chapter.lessons[0].status, 'available');
    assert.equal(chapter.lessons[1].status, 'locked');
    assert.equal(chapter.lessons.at(-1)?.status, 'available');
    const first = `/chapters/${chapter.slug}/lessons/${chapter.lessons[0].order}`;
    assert.equal(
      (
        await request(
          user._id,
          `/chapters/${chapter.slug}/lessons/${chapter.lessons[1].order}/attempts`,
          'POST',
        )
      ).status,
      403,
    );
    const started = await request(user._id, `${first}/attempts`, 'POST');
    assert.equal(started.status, 201);
    const replay = await request(user._id, `${first}/attempts`, 'POST');
    assert.equal(replay.status, 201);
    assert.notEqual(replay.body.attemptId, started.body.attemptId);
    const attemptId = started.body.attemptId as string;
    const lesson = started.body.lesson as {
      meta: { picks: { exerciseSlug: string; itemSlugs: string[] }[] };
      stages: { id: string; exercises: { id: string; type: string }[] }[];
    };
    const stored = await LessonAttempt.findById(attemptId).lean();
    assert(stored?.chapterSnapshot?.length);
    assert.deepEqual(stored.chapterLesson, lesson);
    const multi = lesson.meta.picks.find((pick) => pick.itemSlugs.length > 1);
    assert(multi, 'Expected a multi-item generated exercise');
    const exercises = lesson.stages.flatMap((stage) => stage.exercises);
    const target = exercises.find((exercise) => exercise.id === multi.exerciseSlug)!;
    const wrong = ['speak', 'reply_speak'].includes(target.type) ? 'missed' : 'wrong';
    const firstResult = await request(user._id, `/attempts/${attemptId}/results`, 'POST', {
      exerciseId: target.id,
      result: wrong,
    });
    assert.equal(firstResult.status, 200);
    assert.equal(
      firstResult.commands.filter((command) => command === 'update:learneritems').length,
      1,
      'One bulk write updates every item',
    );
    const before = await LearnerItem.find({
      userId: user._id,
      itemSlug: { $in: multi.itemSlugs },
    }).lean();
    assert.equal(before.length, multi.itemSlugs.length);
    assert(before.every((item) => item.wrong === 1 && item.strength === 0));
    const duplicate = await request(user._id, `/attempts/${attemptId}/results`, 'POST', {
      exerciseId: target.id,
      result: wrong,
    });
    assert.equal(duplicate.body.recorded, false);
    assert.equal(
      duplicate.commands.filter((command) => command === 'update:learneritems').length,
      0,
    );
    assert.equal(
      (
        await request(user._id, `/attempts/${attemptId}/results`, 'POST', {
          exerciseId: 'outside-snapshot',
          result: 'correct',
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await request(user._id, `/attempts/${attemptId}/results`, 'POST', {
          exerciseId: target.id,
          result: 'correct',
          retry: true,
        })
      ).status,
      200,
    );
    const after = await LearnerItem.find({
      userId: user._id,
      itemSlug: { $in: multi.itemSlugs },
    }).lean();
    assert.deepEqual(
      after.map((item) => [item.strength, item.wrong, item.correct]),
      before.map((item) => [item.strength, item.wrong, item.correct]),
    );
    const savedAttempt = await request(user._id, `/attempts/${attemptId}`);
    assert.deepEqual(savedAttempt.body.chapterLesson, lesson);
    for (const exercise of exercises.filter((row) => row.id !== target.id)) {
      const result = ['speak', 'reply_speak'].includes(exercise.type) ? 'said' : 'correct';
      assert.equal(
        (
          await request(user._id, `/attempts/${attemptId}/results`, 'POST', {
            exerciseId: exercise.id,
            result,
          })
        ).status,
        200,
      );
    }
    assert(
      (await LearnerItem.find({ userId: user._id }).lean()).some(
        (item) => item.correct > 0 && item.strength > 0,
      ),
    );
    assert.equal((await request(other._id, `/attempts/${attemptId}`)).status, 404);
    assert.equal(
      (
        await request(other._id, `/attempts/${attemptId}/results`, 'POST', {
          exerciseId: target.id,
          result: wrong,
        })
      ).status,
      404,
    );
    assert.equal(
      (await request(user._id, `/attempts/${attemptId}/complete`, 'POST', { bestStreak: 2 }))
        .status,
      200,
    );
    const parts = [
      {
        weight: 0.14,
        rows:
          lesson.stages
            .find((stage) => stage.id === 'words')
            ?.exercises.filter((exercise) => !['speak', 'reply_speak'].includes(exercise.type)) ??
          [],
      },
      {
        weight: 0.25,
        rows:
          lesson.stages
            .find((stage) => stage.id === 'sentences')
            ?.exercises.filter((exercise) => !['speak', 'reply_speak'].includes(exercise.type)) ??
          [],
      },
      {
        weight: 0.21,
        rows: exercises.filter((exercise) => ['speak', 'reply_speak'].includes(exercise.type)),
      },
    ].filter((part) => part.rows.length > 0);
    const totalWeight = parts.reduce((sum, part) => sum + part.weight, 0);
    const score = Math.round(
      100 *
        parts.reduce(
          (sum, part) =>
            sum +
            ((part.weight / totalWeight) *
              part.rows.filter((exercise) => exercise.id !== target.id).length) /
              part.rows.length,
          0,
        ),
    );
    assert(score >= env.LESSON_PASS_SCORE);
    assert.equal(
      (await request(user._id, `${first}/progress`, 'POST', { attemptId, score: 0 })).status,
      400,
    );
    const saved = await request(user._id, `${first}/progress`, 'POST', {
      attemptId,
      score,
    });
    assert.equal(saved.status, 200);
    assert.equal(saved.body.passed, true);
    assert.equal(
      (await request(user._id, `${first}/progress`, 'POST', { attemptId, score: 0 })).body.attempts,
      1,
    );
    assert.equal(
      (await request(other._id, `${first}/progress`, 'POST', { attemptId, score: 100 })).status,
      404,
    );
    const nextList = await request(user._id, '/chapters');
    const nextChapter = (nextList.body as unknown as typeof chapters).find(
      (row) => row.slug === chapter.slug,
    )!;
    assert.equal(nextChapter.lessons[1].status, 'available');

    for (let index = 1; index <= 3; index += 1) {
      const practice = await request(other._id, `${first}/attempts`, 'POST');
      assert.equal(practice.status, 201);
      const practiceId = practice.body.attemptId as string;
      const row = await LessonAttempt.findById(practiceId).lean();
      assert(row?.chapterSnapshot?.length);
      await LessonAttempt.updateOne(
        { _id: practiceId },
        {
          $set: {
            results: row.chapterSnapshot.map((exercise) => ({
              exerciseId: exercise.exerciseId,
              stageId: exercise.stageId,
              type: exercise.type,
              result: ['speak', 'reply_speak'].includes(exercise.type ?? '') ? 'missed' : 'wrong',
            })),
            completedAt: new Date(),
          },
        },
      );
      const progress = await request(other._id, `${first}/progress`, 'POST', {
        attemptId: practiceId,
        score: 0,
      });
      assert.equal(progress.status, 200);
      assert.equal(progress.body.attempts, index);
      assert.equal(progress.body.passed, index === 3);
    }
    const fallbackList = await request(other._id, '/chapters');
    const fallbackChapter = (fallbackList.body as unknown as typeof chapters).find(
      (row) => row.slug === chapter.slug,
    )!;
    assert.equal(fallbackChapter.lessons[1].status, 'available');

    const challengeOrder = chapter.lessons.at(-1)!.order;
    const chapterSlug = chapter.slug;
    const challengePath = `/chapters/${chapterSlug}/lessons/${challengeOrder}`;
    const chapterRow = await Chapter.findOne({ slug: chapter.slug }).lean();
    assert(chapterRow);
    async function finishChallenge(
      challengeUserId: mongoose.Types.ObjectId,
      exactTurns: number,
      closeTurns = 0,
    ) {
      const started = await request(challengeUserId, `${challengePath}/attempts`, 'POST');
      assert.equal(started.status, 201);
      const challengeAttemptId = started.body.attemptId as string;
      const challengeLesson = started.body.lesson as {
        lessonId: string;
        meta: { picked: number; role: string };
      };
      assert.equal(challengeLesson.meta.role, 'challenge');
      const legacyStart = await request(challengeUserId, '/conversations', 'POST', {
        lessonId: challengeLesson.lessonId,
        attemptId: challengeAttemptId,
      });
      assert.notEqual(legacyStart.status, 201, 'Legacy start must not bypass its lesson path');
      assert.equal(
        (
          await request(
            other._id === challengeUserId ? user._id : other._id,
            `${challengePath}/conversations`,
            'POST',
            { attemptId: challengeAttemptId },
          )
        ).status,
        400,
      );
      const conversationStart = await request(
        challengeUserId,
        `${challengePath}/conversations`,
        'POST',
        { attemptId: challengeAttemptId },
      );
      assert.equal(conversationStart.status, 201);
      assert.equal(conversationStart.body.attemptId, challengeAttemptId);
      assert.equal(conversationStart.body.chapterSlug, chapterSlug);
      const conversationId = conversationStart.body.conversationId as string;
      assert.equal(
        (
          await request(challengeUserId, `${challengePath}/conversations`, 'POST', {
            attemptId: challengeAttemptId,
          })
        ).status,
        409,
      );
      const active = await request(challengeUserId, `/conversations/${conversationId}`);
      assert.equal(active.body.chapterSlug, chapterSlug);
      assert.equal(active.body.lessonOrder, challengeOrder);
      assert.equal(
        (await request(challengeUserId, `${challengePath}/progress`, 'POST', { conversationId }))
          .status,
        400,
      );
      await Conversation.updateOne(
        { _id: conversationId },
        {
          $push: {
            messages: {
              $each: Array.from({ length: challengeLesson.meta.picked }, (_, turnIndex) => ({
                role: 'user',
                text: `Answer ${turnIndex}`,
                turnIndex,
                outcome:
                  turnIndex < exactTurns
                    ? 'exact'
                    : turnIndex < exactTurns + closeTurns
                      ? 'close'
                      : 'off',
                createdAt: new Date(),
              })),
            },
          },
          $set: { status: 'completed', endedAt: new Date(), durationSec: 1 },
        },
      );
      const result = await request(challengeUserId, `${challengePath}/progress`, 'POST', {
        conversationId,
      });
      assert.equal(result.status, 200);
      assert.equal(
        result.body.score,
        Math.round((100 * (exactTurns + 0.7 * closeTurns)) / challengeLesson.meta.picked),
      );
      const repeated = await request(challengeUserId, `${challengePath}/progress`, 'POST', {
        conversationId,
      });
      assert.equal(repeated.status, 200);
      assert.equal(repeated.body.attempts, 1);
      assert.equal(repeated.body.newlyPassed, false);
      assert.equal(
        (
          await request(
            other._id === challengeUserId ? user._id : other._id,
            `${challengePath}/progress`,
            'POST',
            { conversationId },
          )
        ).status,
        404,
      );
      return result.body;
    }
    const passing = await finishChallenge(user._id, 3, 1);
    assert(
      (passing.score as number) >= env.LESSON_PASS_SCORE &&
        (passing.score as number) < chapterRow.testOutScore,
    );
    assert.equal(passing.passed, true);
    assert.equal(passing.testedOut, false);
    assert.equal(passing.completed, false);
    const testout = await finishChallenge(testoutUser._id, 5);
    assert((testout.score as number) >= chapterRow.testOutScore);
    assert.equal(testout.passed, true);
    assert.equal(testout.testedOut, true);
    assert.equal(testout.completed, true);
    const testoutRows = await ChapterProgress.find({
      userId: testoutUser._id,
      chapterSlug: chapter.slug,
    }).lean();
    assert.equal(testoutRows.length, 1);
    assert.equal(testoutRows[0].lessonOrder, challengeOrder);
    const testoutList = await request(testoutUser._id, '/chapters');
    const completedChapter = (testoutList.body as unknown as typeof chapters).find(
      (row) => row.slug === chapterSlug,
    )!;
    assert.equal(completedChapter.completed, true);
    assert.equal(completedChapter.testedOut, true);
    assert(completedChapter.lessons.slice(0, -1).every((row) => row.status !== 'completed'));
    console.log(
      'Chapter flow passed: snapshot, batched memory, retry, idempotency, fallback, Challenge pass/test-out, ownership.',
    );
  } finally {
    await Promise.all([
      LessonAttempt.deleteMany({ userId: { $in: users } }),
      LearnerItem.deleteMany({ userId: { $in: users } }),
      ChapterProgress.deleteMany({ userId: { $in: users } }),
      Conversation.deleteMany({ userId: { $in: users } }),
    ]);
    await User.deleteMany({ _id: { $in: users } });
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await mongoose.disconnect();
  }
}

run().catch(() => {
  console.error('Chapter flow check failed. Check seeded content and database access.');
  process.exitCode = 1;
});
