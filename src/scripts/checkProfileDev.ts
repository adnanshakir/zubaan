import assert from 'node:assert/strict';
import { once } from 'node:events';
import mongoose from 'mongoose';
import app from '../app.js';
import { env } from '../config/env.js';
import { chapterSources } from '../content/chapters/index.js';
import { Chapter } from '../models/Chapter.js';
import { ChapterProgress } from '../models/ChapterProgress.js';
import { ChapterTranslation } from '../models/ChapterTranslation.js';
import { Conversation } from '../models/Conversation.js';
import { Exercise } from '../models/Exercise.js';
import { ExerciseTranslation } from '../models/ExerciseTranslation.js';
import { Item } from '../models/Item.js';
import { ItemTranslation } from '../models/ItemTranslation.js';
import { LearnerItem } from '../models/LearnerItem.js';
import { LessonAttempt } from '../models/LessonAttempt.js';
import { User } from '../models/User.js';
import type { listChapters } from '../services/chapterService.js';
import type { getUserProfile } from '../services/userService.js';

async function run() {
  const database = `jubaan_profile_${process.pid}_${Date.now()}`;
  const originalDevTools = env.DEV_TOOLS;
  let ownsDatabase = false;
  let server: ReturnType<typeof app.listen> | undefined;
  await mongoose.connect(env.MONGODB_URI, {
    dbName: database,
    autoCreate: false,
    autoIndex: false,
    serverSelectionTimeoutMS: 5000,
  });

  try {
    assert.equal((await mongoose.connection.db!.listCollections().toArray()).length, 0);
    ownsDatabase = true;
    const levels = {
      introductions: 'beginner',
      cafe: 'elementary',
      directions: 'intermediate',
    } as const;
    await LearnerItem.createIndexes();
    for (const source of chapterSources) {
      const level = levels[source.chapter.slug as keyof typeof levels];
      const chapter = await Chapter.create({ ...source.chapter, level });
      const tr = source.translations.hi!;
      await ChapterTranslation.create({ chapterId: chapter._id, lang: 'hi', data: tr.chapter });
      for (const item of source.items) {
        const saved = await Item.create(item);
        await ItemTranslation.create({ item: saved._id, lang: 'hi', text: tr.items[item.slug] });
      }
      for (const exercise of source.exercises) {
        const saved = await Exercise.create(exercise);
        await ExerciseTranslation.create({
          exerciseId: saved._id,
          lang: 'hi',
          data: tr.exercises[exercise.slug],
        });
      }
    }
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    assert(address && typeof address !== 'string');
    const base = `http://127.0.0.1:${address.port}/api`;

    async function request<T = unknown>(
      path: string,
      status: number,
      options: { method?: string; body?: unknown; userId?: string } = {},
    ): Promise<T> {
      const response = await fetch(base + path, {
        method: options.method ?? 'GET',
        headers: {
          ...(options.userId ? { 'x-user-id': options.userId } : {}),
          ...(options.body !== undefined ? { 'content-type': 'application/json' } : {}),
        },
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
      });
      assert.equal(response.status, status, `${options.method ?? 'GET'} ${path}`);
      return (await response.json()) as T;
    }
    const onboard = (name: string) =>
      request<{ userId: string }>('/onboarding', 201, {
        method: 'POST',
        body: { name, nativeLanguage: 'hi', goal: 'work', level: 'beginner' },
      });
    const { userId } = await onboard('Path Check');
    const { userId: otherId } = await onboard('Other Learner');
    const id = new mongoose.Types.ObjectId(userId);
    const other = new mongoose.Types.ObjectId(otherId);
    const get = <T>(path: string) => request<T>(path, 200, { userId });
    const me = () => get<ReturnType<typeof getUserProfile>>('/users/me');
    const path = () => get<Awaited<ReturnType<typeof listChapters>>>('/chapters');
    const patch = (body: unknown, status = 200) =>
      request('/users/me', status, { userId, method: 'PATCH', body });
    const post = (path: string, status: number, body?: unknown) =>
      request(path, status, { userId, method: 'POST', body });

    // Existing users do not need a database migration.
    await User.collection.updateOne({ _id: id }, { $unset: { settings: '' } });
    assert.deepEqual(await me(), {
      name: 'Path Check',
      nativeLanguage: 'hi',
      level: 'beginner',
      goal: 'work',
      dailyGoalMinutes: 10,
      placement: { measured: null, selfReported: 'beginner', source: null },
      settings: { unlockAll: false },
    });
    await request('/users/me', 401);
    for (const invalid of [
      { nativeLanguage: 'ta' },
      { goal: 'unknown' },
      { dailyGoalMinutes: 0 },
      { settings: { unlockAll: 'true' } },
      { level: 'advanced' },
    ])
      await patch(invalid, 400);
    await patch({
      name: '  Updated Learner  ',
      nativeLanguage: 'hi',
      goal: 'travel',
      dailyGoalMinutes: 25,
    });
    assert.equal((await me()).name, 'Updated Learner');
    assert.equal((await me()).goal, 'travel');
    assert.equal((await me()).dailyGoalMinutes, 25);

    await request('/placement/level', 200, {
      userId,
      method: 'PUT',
      body: { level: 'elementary', source: 'manual' },
    });
    assert.equal((await me()).level, 'elementary');
    assert.deepEqual((await me()).placement, {
      measured: 'elementary',
      selfReported: 'beginner',
      source: 'manual',
    });

    const [skipped, current, later] = await path();
    assert.equal(skipped.skippedBelowStart, true);
    assert.equal(skipped.passedLessons, 0);
    assert.deepEqual(
      skipped.lessons.map(({ status }) => status),
      Array(4).fill('locked'),
    );
    assert.equal(current.isCurrent, true);
    assert.deepEqual(
      current.lessons.map(({ status }) => status),
      ['available', 'locked', 'locked', 'locked'],
    );
    assert.equal(later.status, 'locked');
    await post('/chapters/introductions/lessons/2/attempts', 403);
    await request('/chapters/cafe/lessons/2', 403, { userId });
    await post('/chapters/cafe/lessons/2/attempts', 403);
    await post('/chapters/directions/lessons/3/attempts', 403);

    await ChapterProgress.create({
      userId: id,
      chapterSlug: 'introductions',
      lessonOrder: 1,
      passed: true,
      bestScore: 95,
    });
    assert.equal((await path())[0].passedLessons, 1);
    await patch({ settings: { unlockAll: true } });
    const unlocked = await path();
    assert.equal((await me()).settings.unlockAll, true);
    assert(unlocked.every((chapter) => chapter.status === 'available' && !chapter.completed));
    assert(unlocked.every((chapter) => chapter.lessons.every(({ status }) => status !== 'locked')));
    assert.equal(unlocked[0].lessons[0].status, 'completed');
    assert.equal(unlocked[0].passedLessons, 1);
    await post('/chapters/introductions/lessons/1/attempts', 201);
    const build = (await post('/chapters/cafe/lessons/2/attempts', 201)) as { attemptId: string };
    const buildRow = await LessonAttempt.findById(build.attemptId).orFail();
    await LessonAttempt.updateOne(
      { _id: buildRow._id },
      {
        $set: {
          completedAt: new Date(),
          results: buildRow.chapterSnapshot!.map((exercise) => ({
            exerciseId: exercise.exerciseId,
            stageId: exercise.stageId,
            type: exercise.type,
            result: ['speak', 'reply_speak'].includes(exercise.type ?? '') ? 'said' : 'correct',
          })),
        },
      },
    );
    const challenge = (await post('/chapters/cafe/lessons/4/attempts', 201)) as {
      attemptId: string;
      lesson: { chapterSlug: string; lessonOrder: number };
    };
    const conversation = await Conversation.create({
      userId: id,
      lessonId: (await Chapter.findOne({ slug: challenge.lesson.chapterSlug }))!._id,
      attemptId: challenge.attemptId,
      chapterSlug: 'cafe',
      lessonOrder: 4,
      status: 'completed',
    });
    await post('/chapters/directions/lessons/3/attempts', 201);
    await patch({ settings: { unlockAll: false } });
    const locked = {
      error: { message: 'Finish the available lesson to unlock this one.', code: 'LESSON_LOCKED' },
    };
    assert.deepEqual(await request('/chapters/cafe/lessons/2', 403, { userId }), locked);
    assert.deepEqual(await post('/chapters/cafe/lessons/2/attempts', 403), locked);
    assert.deepEqual(
      await post('/chapters/cafe/lessons/2/progress', 403, {
        attemptId: build.attemptId,
        score: 100,
      }),
      locked,
    );
    assert.deepEqual(
      await post('/chapters/cafe/lessons/4/conversations', 403, {
        attemptId: challenge.attemptId,
      }),
      locked,
    );
    assert.deepEqual(
      await post('/chapters/cafe/lessons/4/progress', 403, {
        conversationId: conversation._id.toString(),
      }),
      locked,
    );
    assert.deepEqual(await post('/chapters/directions/lessons/3/attempts', 403), locked);
    assert.equal((await path())[0].lessons[0].status, 'locked');
    assert.equal((await path())[0].lessons[0].bestScore, 95);
    const beforeReset = await me();

    env.DEV_TOOLS = false;
    await request('/dev/status', 404, { userId });
    await request('/dev/status', 404);
    await post('/dev/set-strengths', 404, { strength: 0 });
    await post('/dev/reset-progress', 404);
    assert.equal(await ChapterProgress.countDocuments({ userId: id }), 1);

    env.DEV_TOOLS = true;
    assert.deepEqual(await get('/dev/status'), { enabled: true });
    await request('/dev/status', 401);
    await post('/dev/set-strengths', 400, { strength: 6 });
    await post('/dev/set-strengths', 400, { strength: 1.5 });
    await post('/dev/set-strengths', 400, { strength: 3, ageDays: -1 });
    const item = await Item.findOne().orFail();
    const chapter = await Chapter.findOne({ slug: 'introductions' }).orFail();
    await LearnerItem.create({ userId: id, itemSlug: item.slug, correct: 2, wrong: 1 });
    await LearnerItem.create({ userId: other, itemSlug: item.slug, strength: 4 });
    const expectedSeenAt = Date.now() - 3 * 86_400_000;
    const count = await Item.countDocuments();
    const strengths = await request<{ itemCount: number; strength: number; lastSeenAt: string }>(
      '/dev/set-strengths',
      200,
      { userId, method: 'POST', body: { strength: 3, ageDays: 3 } },
    );
    assert.equal(strengths.itemCount, count);
    assert.equal(strengths.strength, 3);
    assert(Math.abs(Date.parse(strengths.lastSeenAt) - expectedSeenAt) < 10_000);
    const learnerItems = await LearnerItem.find({ userId: id }).lean();
    assert.equal(learnerItems.length, count);
    assert(
      learnerItems.every(
        (row) =>
          row.strength === 3 && Math.abs(row.lastSeenAt!.getTime() - expectedSeenAt) < 10_000,
      ),
    );
    const kept = learnerItems.find((row) => row.itemSlug === item.slug)!;
    assert.deepEqual([kept.correct, kept.wrong], [2, 1]);
    await post('/dev/set-strengths', 200, { strength: 5 });
    assert.equal(await LearnerItem.countDocuments({ userId: id, strength: 5 }), count);
    await Conversation.create({ userId: other, lessonId: chapter._id });
    await LessonAttempt.create({ userId: other, source: 'review' });
    await ChapterProgress.create({
      userId: other,
      chapterSlug: chapter.slug,
      lessonOrder: 4,
      passed: true,
      testedOut: true,
    });

    assert.deepEqual(await post('/dev/reset-progress', 200), {
      deleted: { chapterProgress: 1, learnerItems: count, attempts: 4, conversations: 1 },
    });
    for (const model of [ChapterProgress, LearnerItem, LessonAttempt, Conversation]) {
      assert.equal(await model.collection.countDocuments({ userId: id }), 0);
      assert.equal(await model.collection.countDocuments({ userId: other }), 1);
    }
    assert.deepEqual(await me(), beforeReset);
    assert.equal((await path())[0].passedLessons, 0);
    const otherPath = await request<Awaited<ReturnType<typeof listChapters>>>('/chapters', 200, {
      userId: otherId,
    });
    assert.equal(otherPath[0].completed, true);
    assert.equal(otherPath[0].passedLessons, 1);

    console.log(
      'Profile and dev checks passed: settings, both dev modes, reset isolation, strengths, chapter access and passed counts.',
    );
  } finally {
    env.DEV_TOOLS = originalDevTools;
    try {
      if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
      if (ownsDatabase) {
        assert.equal(mongoose.connection.name, database);
        await mongoose.connection.dropDatabase();
      }
    } finally {
      await mongoose.disconnect();
    }
  }
}

run().catch((error: unknown) => {
  console.error(
    error instanceof assert.AssertionError
      ? error.message
      : 'Profile and dev check could not finish.',
  );
  process.exitCode = 1;
});
