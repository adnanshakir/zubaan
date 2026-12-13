import assert from 'node:assert/strict';
import { spawn, execFileSync, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import mongoose from 'mongoose';
import app from '../app.js';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { LessonAttempt } from '../models/LessonAttempt.js';
import { LessonProgress } from '../models/LessonProgress.js';
import { Conversation } from '../models/Conversation.js';
import { getPathForUser, type ProgressUser } from '../services/progressService.js';
import { getBuiltLesson } from '../services/lessonBuilder.js';

const fixedTime = Date.parse('2026-01-01T00:00:00.000Z');
const root = process.cwd();
const legacyDir = path.resolve(root, `.legacy-api-check-${process.pid}`);
assert(legacyDir.startsWith(path.resolve(root) + path.sep));

async function freePort(): Promise<number> {
  const server = net.createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert(address && typeof address !== 'string');
  const port = address.port;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

async function waitForHealth(port: number, child: ChildProcess, startupError: () => string) {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (child.exitCode !== null)
      throw new Error(`Committed backend exited during startup: ${startupError()}`);
    try {
      const response = await fetch(`http://127.0.0.1:${port}/health`);
      if (response.ok) return;
    } catch {
      /* Server is still starting. */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error('Committed backend did not become ready');
}

async function run() {
  await mkdir(legacyDir, { recursive: false });
  const archive = path.join(legacyDir, 'head.tar');
  execFileSync('git', ['archive', '--format=tar', `--output=${archive}`, 'HEAD'], { cwd: root });
  execFileSync('tar', ['-xf', archive, '-C', legacyDir], { cwd: root });
  const bootstrap = path.join(legacyDir, 'bootstrap.mjs');
  await writeFile(
    bootstrap,
    `import mongoose from 'mongoose'; import app from './src/app.ts'; import { env } from './src/config/env.ts'; await mongoose.connect(env.MONGODB_URI); const RealDate = Date; const fixed = ${fixedTime}; globalThis.Date = class extends RealDate { constructor(value) { super(value === undefined ? fixed : value); } static now() { return fixed; } }; app.listen(env.PORT);`,
  );
  const legacyPort = await freePort();
  const legacy = spawn(process.execPath, ['--import', 'tsx', bootstrap], {
    cwd: root,
    env: { ...process.env, PORT: String(legacyPort) },
    stdio: ['ignore', 'ignore', 'pipe'],
    windowsHide: true,
  });
  let baselineError = '';
  legacy.stderr?.on('data', (chunk: Buffer) => {
    baselineError += chunk.toString().slice(0, 2000);
  });
  const current = app.listen(0, '127.0.0.1');
  const currentReady = once(current, 'listening');
  let userId: mongoose.Types.ObjectId | undefined;
  try {
    await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
    await Promise.all([
      currentReady,
      waitForHealth(legacyPort, legacy, () => baselineError.slice(0, 600)),
    ]);
    const address = current.address();
    assert(address && typeof address !== 'string');
    const currentBase = `http://127.0.0.1:${address.port}`;
    const legacyBase = `http://127.0.0.1:${legacyPort}`;
    const user = await User.create({
      nativeLanguage: 'hi',
      level: 'beginner',
      goal: 'daily_conversation',
      placement: { selfReported: 'beginner' },
    });
    userId = user._id;
    const pathInfo = await getPathForUser(user as ProgressUser);
    const first = pathInfo.lessons.find(
      (lesson) => pathInfo.items.get(lesson.id)?.status === 'available',
    );
    assert(first, 'No legacy lesson is available');
    const built = await getBuiltLesson(first.id, 'hi');
    const exercise = built.stages
      .flatMap((stage) => stage.exercises)
      .find((row) =>
        ['mcq', 'gap', 'listen_pick', 'type_gap', 'dictation', 'order_words'].includes(row.type),
      );
    assert(exercise, 'No legacy exercise is available');
    const attempt = await LessonAttempt.create({ userId, lessonId: first.id });
    const conversation = await Conversation.create({
      userId,
      lessonId: first.id,
      attemptId: attempt._id,
      status: 'completed',
      startedAt: new Date(fixedTime - 60_000),
      endedAt: new Date(fixedTime - 30_000),
      durationSec: 30,
      messages: [
        { role: 'ai', text: 'Hello', turnIndex: 0, createdAt: new Date(fixedTime - 60_000) },
        {
          role: 'user',
          text: 'Hello',
          turnIndex: 0,
          outcome: 'exact',
          createdAt: new Date(fixedTime - 50_000),
        },
      ],
    });
    async function raw(base: string, route: string, method = 'GET', body?: unknown) {
      const response = await fetch(base + route, {
        method,
        headers: {
          'x-user-id': userId!.toString(),
          ...(body ? { 'content-type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      assert.equal(response.status, 200, `${method} ${route} returned ${response.status}`);
      return response.text();
    }
    async function compare(label: string, route: string, method = 'GET', body?: unknown) {
      const before = await raw(legacyBase, route, method, body);
      const after = await raw(currentBase, route, method, body);
      assert.equal(after, before, `${label} changed from the committed backend`);
      console.log(`${label}: ${before.length} response bytes identical`);
    }
    await compare('Attempt read', `/api/attempts/${attempt._id}`);
    const resultRoute = `/api/attempts/${attempt._id}/results`;
    const resultBody = { exerciseId: exercise.id, result: 'correct' };
    const oldResult = await raw(legacyBase, resultRoute, 'POST', resultBody);
    await LessonAttempt.updateOne({ _id: attempt._id }, { $set: { results: [] } });
    assert.equal(
      await raw(currentBase, resultRoute, 'POST', resultBody),
      oldResult,
      'Result response changed',
    );
    console.log(`Result write: ${oldResult.length} response bytes identical`);
    const completedRoute = `/api/attempts/${attempt._id}/complete`;
    const completedBefore = await raw(legacyBase, completedRoute, 'POST', { bestStreak: 2 });
    await LessonAttempt.updateOne(
      { _id: attempt._id },
      { $unset: { completedAt: 1 }, $set: { bestStreak: 0 } },
    );
    const RealDate = Date;
    class FrozenDate extends RealDate {
      constructor(value?: string | number) {
        super(value === undefined ? fixedTime : value);
      }
      static override now() {
        return fixedTime;
      }
    }
    globalThis.Date = FrozenDate as DateConstructor;
    let completedAfter: string;
    try {
      completedAfter = await raw(currentBase, completedRoute, 'POST', { bestStreak: 2 });
    } finally {
      globalThis.Date = RealDate;
    }
    assert.equal(completedAfter, completedBefore, 'Attempt completion response changed');
    console.log(`Attempt completion: ${completedBefore.length} response bytes identical`);
    await compare('Conversation read', `/api/conversations/${conversation._id}`);
    await compare('Conversation end', `/api/conversations/${conversation._id}/end`, 'POST');
    const progressRoute = `/api/lessons/${first.id}/progress`;
    const progressBody = {
      score: env.LESSON_PASS_SCORE,
      conversationId: conversation._id.toString(),
    };
    const progressBefore = await raw(legacyBase, progressRoute, 'POST', progressBody);
    await LessonProgress.deleteMany({ userId, lessonId: first.id });
    const progressAfter = await raw(currentBase, progressRoute, 'POST', progressBody);
    assert.equal(progressAfter, progressBefore, 'Legacy progress response changed');
    console.log(`Legacy progress: ${progressBefore.length} response bytes identical`);
  } finally {
    if (userId) {
      await Promise.all([
        LessonAttempt.deleteMany({ userId }),
        LessonProgress.deleteMany({ userId }),
        Conversation.deleteMany({ userId }),
      ]);
      await User.deleteOne({ _id: userId });
    }
    await new Promise<void>((resolve) => current.close(() => resolve()));
    legacy.kill('SIGTERM');
    await mongoose.disconnect();
    assert(legacyDir.startsWith(path.resolve(root) + path.sep));
    await rm(legacyDir, { recursive: true, force: true });
  }
}

run().catch((error: unknown) => {
  console.error(
    error instanceof Error
      ? `${error.name}: ${error.message.replace(/mongodb(?:\+srv)?:\/\/[^\s]+/g, '[database]')}`
      : 'Legacy API comparison failed.',
  );
  process.exitCode = 1;
});
