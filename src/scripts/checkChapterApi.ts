import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import mongoose from 'mongoose';
import app from '../app.js';
import { env } from '../config/env.js';

const snapshotPath = 'node_modules/.cache/chapter-api-before.json';
type Snapshot = { userId: string; path: string; status: number; body: string }[];

async function run(): Promise<void> {
  // Read-only: even automatic collection/index creation is disabled for this check.
  await mongoose.connect(env.MONGODB_URI, {
    autoCreate: false,
    autoIndex: false,
    monitorCommands: true,
    serverSelectionTimeoutMS: 5000,
  });
  let recording: string[] | undefined;
  mongoose.connection.getClient().on('commandStarted', (event) => {
    if (recording)
      recording.push(
        `${event.commandName}:${String(event.command.find ?? event.command.aggregate ?? '')}`,
      );
  });
  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address();
    assert(address && typeof address !== 'string');
    const capture = process.argv.includes('--capture');
    const before: Snapshot = capture ? [] : JSON.parse(await readFile(snapshotPath, 'utf8'));
    const users = capture
      ? await mongoose.connection
          .collection('users')
          .find({}, { projection: { _id: 1 } })
          .limit(10)
          .toArray()
      : [];
    const requests = capture
      ? users.flatMap((user) =>
          ['/api/home', '/api/lessons'].map((path) => ({ userId: String(user._id), path })),
        )
      : before;
    assert(requests.length > 0, 'API comparison requires an existing user; it never creates one.');
    const after: Snapshot = [];
    let acceptedDiff: unknown;
    let measuredHome = false;
    for (const { userId, path } of requests) {
      recording = [];
      const response: Response = await fetch(`http://127.0.0.1:${address.port}${path}`, {
        headers: { 'x-user-id': userId },
      });
      assert.equal(response.status, 200, `${path} must succeed`);
      const body = await response.text();
      const operations = recording;
      recording = undefined;
      if (!capture && path === '/api/home' && !measuredHome) {
        measuredHome = true;
        recording = [];
        const warm: Response = await fetch(`http://127.0.0.1:${address.port}${path}`, {
          headers: { 'x-user-id': userId },
        });
        assert.equal(warm.status, 200);
        assert.equal(await warm.text(), body);
        const warmOperations = recording;
        recording = undefined;
        for (const sample of [operations, warmOperations]) {
          assert.equal(
            sample.filter((operation) => operation === 'find:chapterprogresses').length,
            1,
          );
          assert.equal(sample.filter((operation) => operation === 'find:learneritems').length, 1);
        }
        console.log(`Home cold: ${operations.length} queries (${operations.join(', ')}).`);
        console.log(`Home warm: ${warmOperations.length} queries (${warmOperations.join(', ')}).`);
      }
      if (path === '/api/lessons') assert.equal(JSON.parse(body).length, 10);
      if (!capture && path === '/api/home') {
        const expected = JSON.parse(
          before.find((row) => row.userId === userId && row.path === path)!.body,
        ) as Record<string, unknown>;
        const actual = JSON.parse(body) as Record<string, unknown>;
        assert.deepEqual(
          Object.keys(actual)
            .filter((key) => !(key in expected))
            .sort(),
          ['chapterPath', 'recommendedChapterLesson', 'review'],
        );
        const legacy = Object.fromEntries(Object.keys(expected).map((key) => [key, actual[key]]));
        assert.deepEqual(legacy, expected, 'Existing Home fields changed');
        acceptedDiff ??= Object.fromEntries(
          ['recommendedChapterLesson', 'chapterPath', 'review'].map((key) => [key, actual[key]]),
        );
        after.push({ userId, path, status: response.status, body: JSON.stringify(legacy) });
      } else {
        after.push({ userId, path, status: response.status, body });
      }
    }
    if (capture) {
      await mkdir('node_modules/.cache', { recursive: true });
      await writeFile(snapshotPath, JSON.stringify(after, null, 2));
      console.log(`Captured ${after.length} live API responses before the model changes.`);
    } else {
      assert.deepEqual(after, before, 'API response status or body changed from the baseline.');
      console.log(
        `${after.length} live API responses preserve every baseline field; Lessons responses remain byte-for-byte identical.`,
      );
      console.log(`Accepted additive Home diff: ${JSON.stringify(acceptedDiff)}`);
    }
  } finally {
    recording = undefined;
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    await mongoose.disconnect();
  }
}

run().catch((error: unknown) => {
  // Connection errors can contain credentials or host details; do not print them.
  console.error(
    error instanceof assert.AssertionError
      ? error.message
      : 'API comparison could not finish. Check database access and the saved baseline.',
  );
  process.exitCode = 1;
});
