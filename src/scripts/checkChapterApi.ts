import assert from 'node:assert/strict';
import { once } from 'node:events';
import mongoose from 'mongoose';
import app from '../app.js';
import { env } from '../config/env.js';
import type { listChapters } from '../services/chapterService.js';

async function run(): Promise<void> {
  // This check reads live content and progress without creating users or indexes.
  await mongoose.connect(env.MONGODB_URI, {
    autoCreate: false,
    autoIndex: false,
    monitorCommands: true,
    serverSelectionTimeoutMS: 5000,
  });
  const commands: string[] = [];
  mongoose.connection.getClient().on('commandStarted', (event) => {
    commands.push(
      `${event.commandName}:${String(event.command.find ?? event.command.aggregate ?? '')}`,
    );
  });
  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address();
    assert(address && typeof address !== 'string');
    const users = await mongoose.connection
      .collection('users')
      .find({}, { projection: { _id: 1 } })
      .limit(10)
      .toArray();
    assert(users.length > 0, 'API check requires an existing user');
    const base = `http://127.0.0.1:${address.port}/api`;
    for (const [index, user] of users.entries()) {
      const headers = { 'x-user-id': String(user._id) };
      async function get<T>(path: string): Promise<T> {
        const response = await fetch(base + path, { headers });
        assert.equal(response.status, 200, `${path} must succeed`);
        return (await response.json()) as T;
      }

      commands.length = 0;
      const currentDateNow = Date.now;
      const fixedNow = Date.now();
      Date.now = () => fixedNow;
      let home: Record<string, unknown>;
      let cold: string[];
      let warm: string[];
      try {
        home = await get<Record<string, unknown>>('/home');
        cold = commands.slice();
        commands.length = 0;
        assert.deepEqual(await get('/home'), home);
        warm = commands.slice();
      } finally {
        Date.now = currentDateNow;
      }
      for (const sample of [cold, warm]) {
        assert.equal(sample.filter((op) => op === 'find:chapterprogresses').length, 1);
        assert.equal(sample.filter((op) => op === 'find:learneritems').length, 1);
        assert(!sample.some((op) => /:(lessons|lessontranslations|lessonprogresses)$/.test(op)));
      }
      assert.deepEqual(Object.keys(home).sort(), [
        'chapterAvailable',
        'chapterPath',
        'greetingName',
        'placementDone',
        'recommendedChapterLesson',
        'review',
      ]);
      assert.equal(typeof home.greetingName, 'string');
      assert.equal(typeof home.placementDone, 'boolean');

      const chapters = await get<Awaited<ReturnType<typeof listChapters>>>('/chapters');
      const current = chapters.find((chapter) => chapter.isCurrent);
      const activePath = chapters.filter((chapter) => !chapter.skippedBelowStart);
      const recommended =
        current?.lessons.find((row) => row.role !== 'challenge' && row.status === 'available') ??
        current?.lessons.find((row) => row.role === 'challenge' && row.status === 'available');
      assert.deepEqual(home.chapterPath, {
        completedChapters: activePath.filter((chapter) => chapter.completed).length,
        totalChapters: activePath.length,
        currentChapterSlug: current?.slug ?? null,
        allCompleted: chapters.length > 0 && !current,
      });
      assert.deepEqual(
        home.recommendedChapterLesson,
        current && recommended
          ? {
              chapterSlug: current.slug,
              chapterTitle: current.title,
              lessonOrder: recommended.order,
              lessonRole: recommended.role,
              lessonTitle: recommended.title,
            }
          : null,
      );
      const review = await get<{ available: boolean; dueCount: number }>('/review');
      assert.equal(typeof review.available, 'boolean');
      assert.equal((await fetch(base + '/lessons', { headers })).status, 404);
      if (index === 0) {
        console.log(`Home cold: ${cold.length} queries (${cold.join(', ')}).`);
        console.log(`Home warm: ${warm.length} queries (${warm.join(', ')}).`);
      }
    }
    console.log(`Home, chapters, and review contracts passed for ${users.length} existing users.`);
  } finally {
    try {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    } finally {
      await mongoose.disconnect();
    }
  }
}

run().catch((error: unknown) => {
  console.error(
    error instanceof assert.AssertionError
      ? error.message
      : 'Chapter API check could not finish. Check database access.',
  );
  process.exitCode = 1;
});
