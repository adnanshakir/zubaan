import { contractCapture } from './contractResponses.js';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import mongoose from 'mongoose';
import app from '../app.js';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { LearnerItem } from '../models/LearnerItem.js';
import { LessonAttempt } from '../models/LessonAttempt.js';
import { Exercise } from '../models/Exercise.js';
import { ChapterProgress } from '../models/ChapterProgress.js';
import { dueItems, selectReviewExercises } from '../utils/review.js';
import { exerciseRamp, type PoolExercise } from '../utils/chapter-generator.js';

const now = new Date('2026-12-13T00:00:00.000Z');
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);
const due = dueItems(
  [
    { itemSlug: 'never', strength: 0, lastSeenAt: null },
    { itemSlug: 'fading-five', strength: 5, lastSeenAt: daysAgo(7) },
    { itemSlug: 'fading-four', strength: 4, lastSeenAt: daysAgo(4) },
    { itemSlug: 'fading-three', strength: 3, lastSeenAt: daysAgo(2) },
    { itemSlug: 'not-due', strength: 3, lastSeenAt: new Date(now.getTime() - 2 * 86_400_000 + 1) },
    {
      itemSlug: 'not-due-four',
      strength: 4,
      lastSeenAt: new Date(now.getTime() - 4 * 86_400_000 + 1),
    },
    {
      itemSlug: 'not-due-five',
      strength: 5,
      lastSeenAt: new Date(now.getTime() - 7 * 86_400_000 + 1),
    },
    { itemSlug: 'weak-b', strength: 1, lastSeenAt: daysAgo(1) },
    { itemSlug: 'weak-a', strength: 1, lastSeenAt: daysAgo(1) },
    { itemSlug: 'weak-zero', strength: 0, lastSeenAt: daysAgo(1) },
  ],
  now,
);
assert.deepEqual(
  due.map((row) => row.itemSlug),
  ['weak-zero', 'weak-a', 'weak-b', 'fading-three', 'fading-four', 'fading-five'],
);
assert.deepEqual(due, dueItems([...due].reverse(), now));

const fake = (slug: string, type: PoolExercise['type'], difficulty: number): PoolExercise =>
  ({ slug, type, difficulty, itemSlugs: ['weak-a'], dto: { id: slug, type } }) as PoolExercise;
const pool = [fake('hard', 'mcq', 4), fake('exact', 'gap', 2), fake('near', 'speak', 3)];
const selected = selectReviewExercises([due[1]], pool);
assert.equal(selected.length, 2);
assert.deepEqual(new Set(selected.map((row) => row.slug)), new Set(['exact', 'near']));
assert.deepEqual(
  selected.map((row) => exerciseRamp[row.type]),
  [1, 2],
);
assert.deepEqual(selected, selectReviewExercises([due[1]], [...pool].reverse()));
const varied = selectReviewExercises(
  [due[1]],
  [fake('a-gap', 'gap', 2), fake('b-gap', 'gap', 2), fake('z-speak', 'speak', 2)],
);
assert.deepEqual(new Set(varied.map((row) => row.type)), new Set(['gap', 'speak']));
const ramped = selectReviewExercises(
  [due[1], due[3]],
  [
    fake('build', 'gap', 2),
    fake('speak', 'speak', 2),
    { ...fake('recognize', 'mcq', 4), itemSlugs: ['fading-three'] },
  ],
);
assert.deepEqual(
  ramped.map((row) => exerciseRamp[row.type]),
  [0, 1, 2],
);

const capture = contractCapture('review');

async function run() {
  await mongoose.connect(env.MONGODB_URI, {
    serverSelectionTimeoutMS: 5000,
    monitorCommands: true,
    autoCreate: false,
    autoIndex: false,
  });
  let commands: string[] | null = null;
  mongoose.connection.getClient().on('commandStarted', (event) => {
    if (commands) commands.push(event.commandName);
  });
  const server = app.listen(0, '127.0.0.1');
  let userId: mongoose.Types.ObjectId | undefined;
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
    userId = user._id;
    async function request(path: string, method = 'GET', body?: unknown, owner = user._id) {
      commands = [];
      const response = await fetch(base + path, {
        method,
        headers: {
          'x-user-id': owner.toString(),
          ...(body ? { 'content-type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      const operations = commands;
      const count = operations.length;
      commands = null;
      return {
        status: response.status,
        body: capture.record(path, (await response.json()) as Record<string, unknown>),
        count,
        operations,
      };
    }
    const empty = await request('/review');
    assert.equal(empty.status, 200);
    assert.equal(empty.body.available, false);
    assert.equal((await request('/review/attempts', 'POST')).status, 409);
    const home = (await request('/home')).body;
    assert.deepEqual(home.review, { available: false, dueCount: 0 });
    const exercise = await Exercise.findOne().lean();
    assert(exercise, 'Seed chapter exercises before running the Review check');
    await LearnerItem.create({
      userId,
      itemSlug: exercise.itemSlugs[0],
      strength: 1,
      lastSeenAt: daysAgo(1),
    });
    await LearnerItem.create({ userId, itemSlug: 'never', strength: 0, lastSeenAt: null });
    const available = await request('/review');
    assert.equal(available.status, 200);
    assert.equal(available.body.dueCount, 1);
    const started = await request('/review/attempts', 'POST');
    assert.equal(started.status, 201);
    const warm = await request('/review/attempts', 'POST');
    assert.equal(warm.status, 201);
    assert(warm.count < started.count, 'Warm content should skip item and translation queries');
    const attemptId = started.body.attemptId as string;
    const snapshot = started.body.snapshot as Array<{ exerciseId: string; itemSlugs: string[] }>;
    assert(snapshot.length > 0 && snapshot.length <= 2);
    assert.equal(new Set(snapshot.map((row) => row.exerciseId)).size, snapshot.length);
    assert((started.body.lesson as { stages: unknown[] }).stages.length > 0);
    assert((started.body.lesson as { meta: { warnings: string[] } }).meta.warnings.length > 0);
    const first = snapshot[0];
    const focusItemSlug = first?.itemSlugs[0];
    assert(focusItemSlug);
    const result = await request(`/attempts/${attemptId}/results`, 'POST', {
      exerciseId: first.exerciseId,
      result: 'correct',
    });
    assert.equal(result.status, 200);
    assert.equal(result.body.recorded, true);
    const duplicate = await request(`/attempts/${attemptId}/results`, 'POST', {
      exerciseId: first.exerciseId,
      result: 'wrong',
    });
    assert.equal(duplicate.body.recorded, false);
    const memory = await LearnerItem.findOne({ userId, itemSlug: exercise.itemSlugs[0] }).lean();
    assert.equal(memory?.strength, 2);
    assert.equal(await ChapterProgress.countDocuments({ userId }), 0);
    const updatedHome = (await request('/home')).body;
    const updatedReview = (await request('/review')).body;
    assert.equal(updatedReview.available, true);
    assert.deepEqual(updatedHome, {
      ...home,
      review: { available: updatedReview.available, dueCount: updatedReview.dueCount },
    });
    const detail = await request(`/attempts/${attemptId}`);
    assert.equal(detail.status, 200);
    assert.equal(
      (detail.body.reviewItems as Array<{ strengthBefore: number; strengthAfter: number }>)[0]
        .strengthBefore,
      1,
    );
    assert.equal(
      (detail.body.reviewItems as Array<{ strengthBefore: number; strengthAfter: number }>)[0]
        .strengthAfter,
      2,
    );
    const boundaryAttempt = await LessonAttempt.create({
      userId,
      source: 'review',
      reviewItems: [{ itemSlug: focusItemSlug, strengthBefore: 5 }],
      chapterSnapshot: [
        {
          exerciseId: 'review-sequence-correct',
          stageId: 'sentences',
          slug: 'review-sequence-correct',
          type: 'gap',
          difficulty: 1,
          itemSlugs: [focusItemSlug],
        },
        {
          exerciseId: 'review-sequence-wrong',
          stageId: 'sentences',
          slug: 'review-sequence-wrong',
          type: 'gap',
          difficulty: 1,
          itemSlugs: [focusItemSlug],
        },
      ],
      results: [
        {
          exerciseId: 'review-sequence-correct',
          stageId: 'sentences',
          type: 'gap',
          result: 'correct',
        },
        {
          exerciseId: 'review-sequence-wrong',
          stageId: 'sentences',
          type: 'gap',
          result: 'wrong',
        },
      ],
    });
    const sequential = await request(`/attempts/${boundaryAttempt._id}`);
    assert.equal(
      (sequential.body.reviewItems as Array<{ strengthAfter: number }>)[0].strengthAfter,
      4,
    );
    const completed = await request(`/attempts/${attemptId}/complete`, 'POST', { bestStreak: 1 });
    assert.equal(completed.status, 200);
    assert(completed.body.completedAt);
    const other = await User.create({
      nativeLanguage: 'hi',
      level: 'beginner',
      goal: 'daily_conversation',
      placement: { selfReported: 'beginner' },
    });
    try {
      assert.equal(
        (await request(`/attempts/${attemptId}`, 'GET', undefined, other._id)).status,
        404,
      );
      assert.equal(
        (
          await request(
            `/attempts/${attemptId}/results`,
            'POST',
            {
              exerciseId: first.exerciseId,
              result: 'wrong',
            },
            other._id,
          )
        ).status,
        404,
      );
    } finally {
      await User.deleteOne({ _id: other._id });
    }
    console.log(
      `Review check passed. GET: ${available.operations.join(', ')}; POST cold: ${started.operations.join(', ')}; POST warm: ${warm.operations.join(', ')}.`,
    );
    console.log(`Sample GET /api/review: ${JSON.stringify(available.body)}`);
    console.log(`Sample POST /api/review/attempts snapshot: ${JSON.stringify(snapshot)}`);
  } finally {
    if (userId) {
      await LessonAttempt.deleteMany({ userId });
      await LearnerItem.deleteMany({ userId });
      await User.deleteOne({ _id: userId });
    }
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    await mongoose.disconnect();
  }
}
run()
  .then(() => capture.finish())
  .catch((error: unknown) => {
    console.error(
      error instanceof assert.AssertionError
        ? error.message
        : 'Review check failed; check database and seed content.',
    );
    process.exitCode = 1;
  });
