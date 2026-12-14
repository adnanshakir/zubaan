import { contractCapture } from './contractResponses.js';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import mongoose from 'mongoose';
import app from '../app.js';
import { env } from '../config/env.js';
import { Chapter } from '../models/Chapter.js';
import { ChapterTranslation } from '../models/ChapterTranslation.js';
import { ChapterProgress } from '../models/ChapterProgress.js';
import { User } from '../models/User.js';
import { chapterSources } from '../content/chapters/index.js';
import type { listChapters } from '../services/chapterService.js';
import { computeChapterPath } from '../utils/chapter-path.js';

const source = chapterSources.find(({ chapter }) => chapter.slug === 'introductions')!;
const hi = source.translations.hi!;
const specs = [
  { slug: 'introductions', level: 'beginner', order: 1 },
  { slug: 'cafe', level: 'beginner', order: 2 },
  { slug: 'directions', level: 'beginner', order: 3 },
  { slug: 'office', level: 'elementary', order: 1 },
  { slug: 'interview', level: 'intermediate', order: 1 },
] as const;
const chapters = specs.map((spec) => ({
  ...source.chapter,
  ...spec,
  title: spec.slug,
  lessons: source.chapter.lessons.map((lesson) => ({ ...lesson })),
}));
const row = (chapterSlug: string, lessonOrder: number, passed = true, testedOut = false) => ({
  chapterSlug,
  lessonOrder,
  passed,
  testedOut,
  bestScore: 90,
});
const initial = computeChapterPath([...chapters].reverse(), [], 'beginner');
assert.deepEqual(
  initial.items.map((item) => item.slug),
  specs.map((spec) => spec.slug),
);
assert.deepEqual(
  initial.items.map((item) => item.status),
  ['available', 'locked', 'locked', 'locked', 'locked'],
);
assert.equal(initial.recommendedChapterLesson?.lessonOrder, 1);
assert.deepEqual(initial, computeChapterPath(chapters, [], 'beginner'));
const interstitialChallenge = {
  ...chapters[0],
  lessons: [
    { order: 1, role: 'meet' as const, title: 'Meet', length: 1 },
    { order: 2, role: 'challenge' as const, title: 'Challenge', length: 1 },
    { order: 3, role: 'speak' as const, title: 'Speak', length: 1 },
  ],
};
const beforeChallenge = computeChapterPath([interstitialChallenge], [], 'beginner');
assert.deepEqual(
  beforeChallenge.items[0].lessons.map(({ status }) => status),
  ['available', 'locked', 'locked'],
);
const challengeAvailable = computeChapterPath(
  [interstitialChallenge],
  [row('introductions', 1)],
  'beginner',
);
assert.deepEqual(
  challengeAvailable.items[0].lessons.map(({ status }) => status),
  ['completed', 'available', 'locked'],
);
const practiceAvailable = computeChapterPath(
  [interstitialChallenge],
  [row('introductions', 1), row('introductions', 2)],
  'beginner',
);
assert.equal(practiceAvailable.items[0].lessons[2].status, 'available');
const introductionsPassed = source.chapter.lessons.map((lesson) =>
  row('introductions', lesson.order),
);
const oneDone = computeChapterPath(chapters, introductionsPassed, 'beginner');
assert.deepEqual(
  oneDone,
  computeChapterPath([...chapters].reverse(), [...introductionsPassed].reverse(), 'beginner'),
);
assert.equal(oneDone.items[1].status, 'available');
assert.equal(oneDone.chapterPath.currentChapterSlug, 'cafe');
const cafePassed = source.chapter.lessons.map((lesson) => row('cafe', lesson.order));
const twoDone = computeChapterPath(chapters, [...introductionsPassed, ...cafePassed], 'beginner');
assert.equal(twoDone.items[2].status, 'available');
assert.equal(twoDone.chapterPath.currentChapterSlug, 'directions');
const tested = computeChapterPath(
  chapters,
  [...introductionsPassed, ...cafePassed, row('directions', 4, true, true)],
  'beginner',
);
assert.equal(tested.items[2].status, 'completed');
assert.equal(tested.items[3].status, 'available');
const elementary = computeChapterPath(chapters, [], 'elementary');
assert.deepEqual(
  elementary.items.map((item) => item.status),
  ['locked', 'locked', 'locked', 'available', 'locked'],
);
assert.equal(elementary.items[0].skippedBelowStart, true);
assert.equal(elementary.chapterPath.totalChapters, 2);
const intermediate = computeChapterPath(chapters, [], 'intermediate');
assert.equal(intermediate.chapterPath.currentChapterSlug, 'interview');
assert.equal(intermediate.chapterPath.totalChapters, 1);
assert.equal(
  computeChapterPath(chapters, [row('interview', 4, true, true)], 'intermediate').chapterPath
    .allCompleted,
  true,
);
const lessonsOneToThree = source.chapter.lessons
  .slice(0, 3)
  .map((lesson) => row('introductions', lesson.order));
assert.equal(
  computeChapterPath(chapters, lessonsOneToThree, 'beginner').recommendedChapterLesson?.lessonRole,
  'challenge',
);

const capture = contractCapture('path');

async function run() {
  const testDatabase = `jubaan_path_${process.pid}_${Date.now()}`;
  await mongoose.connect(env.MONGODB_URI, {
    dbName: testDatabase,
    autoCreate: false,
    autoIndex: false,
    monitorCommands: true,
    serverSelectionTimeoutMS: 5000,
  });
  let server: ReturnType<typeof app.listen> | undefined;
  let ownsDatabase = false;
  let recording: string[] | null = null;
  mongoose.connection.getClient().on('commandStarted', (event) => {
    if (recording)
      recording.push(
        `${event.commandName}:${String(event.command.find ?? event.command.aggregate ?? event.command.insert ?? '')}`,
      );
  });
  try {
    assert.equal((await mongoose.connection.db!.listCollections().toArray()).length, 0);
    ownsDatabase = true;
    for (const chapter of chapters) {
      const created = await Chapter.create({ ...chapter, version: '1' });
      await ChapterTranslation.create({
        chapterId: created._id,
        lang: 'hi',
        data: {
          ...hi.chapter,
          title: chapter.title,
        },
      });
    }
    const beginner = await User.create({
      nativeLanguage: 'hi',
      level: 'beginner',
      goal: 'work',
      placement: { selfReported: 'beginner' },
    });
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    assert(address && typeof address !== 'string');
    const base = `http://127.0.0.1:${address.port}/api`;
    async function request(path: string, userId = beginner._id, method = 'GET', body?: unknown) {
      recording = [];
      const response = await fetch(base + path, {
        method,
        headers: {
          'x-user-id': userId.toString(),
          ...(body ? { 'content-type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      const commands = recording;
      recording = null;
      return {
        status: response.status,
        body: capture.record(path, (await response.json()) as Record<string, unknown>),
        commands,
      };
    }
    const listCold = await request('/chapters');
    const listWarm = await request('/chapters');
    assert.equal(listCold.status, 200);
    type Listing = Awaited<ReturnType<typeof listChapters>>;
    const listed = listCold.body as unknown as Listing;
    function assertFreshPath(listing: Listing, currentSlug: string) {
      assert.deepEqual(
        listing.flatMap((chapter) =>
          chapter.lessons
            .filter(({ status }) => status === 'available')
            .map(({ order }) => [chapter.slug, order]),
        ),
        [[currentSlug, 1]],
      );
      for (const chapter of listing) {
        if (!chapter.skippedBelowStart) continue;
        assert.equal(chapter.status, 'locked');
        assert(chapter.lessons.every(({ status }) => status === 'locked'));
      }
    }
    assert.equal(listed[0].isCurrent, true);
    assertFreshPath(listed, 'introductions');
    const elementaryUser = await User.create({
      nativeLanguage: 'hi',
      level: 'elementary',
      goal: 'work',
      placement: { selfReported: 'elementary' },
    });
    assertFreshPath(
      (await request('/chapters', elementaryUser._id)).body as unknown as Listing,
      'office',
    );
    for (const suffix of [
      '/chapters/interview/lessons/1',
      '/chapters/interview/lessons/1/attempts',
    ]) {
      assert.equal(
        (await request(suffix, beginner._id, suffix.endsWith('attempts') ? 'POST' : 'GET')).status,
        403,
      );
    }
    assert.equal(
      (
        await request('/chapters/interview/lessons/4/conversations', beginner._id, 'POST', {
          attemptId: new mongoose.Types.ObjectId().toString(),
        })
      ).status,
      403,
    );
    await Chapter.updateMany({}, { $set: { version: '2' } });
    const homeCold = await request('/home');
    const homeWarm = await request('/home');
    assert.equal(homeCold.status, 200);
    assert.deepEqual(homeCold.body.recommendedChapterLesson, {
      chapterSlug: 'introductions',
      chapterTitle: 'introductions',
      lessonOrder: 1,
      lessonRole: 'meet',
      lessonTitle: hi.chapter.lessons['1'].title,
    });
    const tamilOnboarding = await fetch(base + '/onboarding', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ nativeLanguage: 'ta', goal: 'work', level: 'beginner' }),
    });
    assert.equal(tamilOnboarding.status, 201);
    const tamilUser = capture.record('/onboarding', await tamilOnboarding.json()) as {
      userId: string;
      recommendedChapterLesson: unknown;
    };
    assert.deepEqual(tamilUser.recommendedChapterLesson, homeCold.body.recommendedChapterLesson);
    const post = await fetch(base + '/onboarding', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ nativeLanguage: 'hi', goal: 'work', level: 'beginner' }),
    });
    assert.equal(post.status, 201);
    const onboarded = capture.record('/onboarding', await post.json()) as {
      userId: string;
      chapterAvailable: boolean;
      recommendedChapterLesson: unknown;
    };
    assert.deepEqual(onboarded.recommendedChapterLesson, homeCold.body.recommendedChapterLesson);
    assert.equal(onboarded.chapterAvailable, true);
    assert.deepEqual(Object.keys(onboarded).sort(), [
      'chapterAvailable',
      'recommendedChapterLesson',
      'user',
      'userId',
    ]);
    assert.deepEqual(
      (await request('/home', new mongoose.Types.ObjectId(onboarded.userId))).body
        .recommendedChapterLesson,
      onboarded.recommendedChapterLesson,
    );
    for (const lesson of source.chapter.lessons)
      await ChapterProgress.create({
        userId: beginner._id,
        chapterSlug: 'introductions',
        lessonOrder: lesson.order,
        passed: true,
      });
    assert.equal(
      ((await request('/chapters')).body as unknown as Array<{ status: string }>)[1].status,
      'available',
    );
    for (const lesson of source.chapter.lessons)
      await ChapterProgress.create({
        userId: beginner._id,
        chapterSlug: 'cafe',
        lessonOrder: lesson.order,
        passed: true,
      });
    assert.equal(
      ((await request('/chapters')).body as unknown as Array<{ status: string }>)[2].status,
      'available',
    );
    await ChapterProgress.create({
      userId: beginner._id,
      chapterSlug: 'directions',
      lessonOrder: 4,
      passed: true,
      testedOut: true,
    });
    assert.equal(
      ((await request('/chapters')).body as unknown as Array<{ status: string }>)[3].status,
      'available',
    );
    const measured = await User.create({
      nativeLanguage: 'hi',
      level: 'beginner',
      goal: 'work',
      placement: { selfReported: 'beginner', measured: 'advanced' },
    });
    const measuredHome = await request('/home', measured._id);
    assert.equal(
      (measuredHome.body.chapterPath as { currentChapterSlug: string }).currentChapterSlug,
      'interview',
    );
    const measuredList = (await request('/chapters', measured._id)).body as unknown as Listing;
    assertFreshPath(measuredList, 'interview');
    const sample = (listing: Listing) =>
      listing.map((chapter) => ({
        slug: chapter.slug,
        status: chapter.status,
        isCurrent: chapter.isCurrent,
        skippedBelowStart: chapter.skippedBelowStart,
        lessons: chapter.lessons.map(({ role, status }) => ({ role, status })),
      }));
    console.log(`Fresh beginner: ${JSON.stringify(sample(listed))}`);
    console.log(`Above last chapter: ${JSON.stringify(sample(measuredList))}`);
    assert.deepEqual(
      measuredList.map((chapter) => chapter.skippedBelowStart),
      [true, true, true, true, false],
    );
    await ChapterProgress.create({
      userId: measured._id,
      chapterSlug: 'interview',
      lessonOrder: 4,
      passed: true,
      testedOut: true,
    });
    assert.equal(
      ((await request('/home', measured._id)).body.chapterPath as { allCompleted: boolean })
        .allCompleted,
      true,
    );
    const introduction = await Chapter.findOne({ slug: 'introductions' }).select('_id').lean();
    assert(introduction);
    await ChapterTranslation.deleteOne({ chapterId: introduction._id, lang: 'hi' });
    await Chapter.updateMany({}, { $set: { version: 'fallback-check' } });
    const unavailableHome = await request('/home');
    assert.equal(unavailableHome.status, 200);
    assert.equal(unavailableHome.body.chapterAvailable, false);
    assert.equal(unavailableHome.body.chapterPath, null);
    assert.equal(unavailableHome.body.recommendedChapterLesson, null);
    const unavailableOnboarding = await fetch(base + '/onboarding', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ nativeLanguage: 'hi', goal: 'work', level: 'beginner' }),
    });
    assert.equal(unavailableOnboarding.status, 201);
    const onboardingFallback = capture.record(
      '/onboarding',
      await unavailableOnboarding.json(),
    ) as {
      userId: string;
      chapterAvailable: boolean;
      recommendedChapterLesson: unknown;
    };
    assert.equal(onboardingFallback.chapterAvailable, false);
    assert.equal(onboardingFallback.recommendedChapterLesson, null);
    assert(await User.exists({ _id: onboardingFallback.userId }));
    const count = (commands: string[]) =>
      commands.filter((command) => command === 'find:chapterprogresses').length;
    assert.equal(count(listCold.commands), 1);
    assert.equal(count(homeCold.commands), 1);
    assert.equal(homeCold.commands.filter((command) => command === 'find:learneritems').length, 1);
    console.log(
      `Chapter path check passed. Chapters cold: ${listCold.commands.join(', ')}; warm: ${listWarm.commands.join(', ')}.`,
    );
    console.log(
      `Home cold: ${homeCold.commands.join(', ')}; warm: ${homeWarm.commands.join(', ')}.`,
    );
    console.log(
      `Sample Home additions: ${JSON.stringify({
        recommendedChapterLesson: homeCold.body.recommendedChapterLesson,
        chapterPath: homeCold.body.chapterPath,
        review: homeCold.body.review,
      })}`,
    );
  } finally {
    recording = null;
    const cleanupErrors: unknown[] = [];
    if (server) {
      try {
        await new Promise<void>((resolve, reject) =>
          server!.close((error) => (error ? reject(error) : resolve())),
        );
      } catch (error) {
        cleanupErrors.push(error);
      }
    }
    if (ownsDatabase) {
      try {
        assert.equal(mongoose.connection.name, testDatabase);
        assert(testDatabase.startsWith('jubaan_path_'));
        await mongoose.connection.dropDatabase();
        console.log('Deleted the isolated chapter path test database.');
      } catch (error) {
        cleanupErrors.push(error);
      }
    }
    try {
      await mongoose.disconnect();
    } catch (error) {
      cleanupErrors.push(error);
    }
    if (cleanupErrors.length > 0) {
      console.error('Chapter path cleanup failed.', cleanupErrors);
      process.exitCode = 1;
    }
  }
}
run()
  .then(() => capture.finish())
  .catch((error: unknown) => {
    console.error('Chapter path check failed.', error);
    process.exitCode = 1;
  });
