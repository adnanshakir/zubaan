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
    serverSelectionTimeoutMS: 5000,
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
    for (const { userId, path } of requests) {
      const response: Response = await fetch(`http://127.0.0.1:${address.port}${path}`, {
        headers: { 'x-user-id': userId },
      });
      assert.equal(response.status, 200, `${path} must succeed`);
      const body = await response.text();
      if (path === '/api/lessons') assert.equal(JSON.parse(body).length, 10);
      after.push({ userId, path, status: response.status, body });
    }
    if (capture) {
      await mkdir('node_modules/.cache', { recursive: true });
      await writeFile(snapshotPath, JSON.stringify(after, null, 2));
      console.log(`Captured ${after.length} live API responses before the model changes.`);
    } else {
      assert.deepEqual(after, before, 'API response status or body changed from the baseline.');
      console.log(
        `${after.length} live API responses are byte-for-byte identical to the baseline.`,
      );
    }
  } finally {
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
