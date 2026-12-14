import mongoose from 'mongoose';
import { env } from '../config/env.js';

const legacyCollections = ['lessons', 'lessontranslations', 'lessonprogresses'] as const;

async function run() {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== '--apply')) {
    console.error('Usage: npm run cleanup:legacy -- [--apply]');
    process.exitCode = 1;
    return;
  }
  const apply = args[0] === '--apply';
  await mongoose.connect(env.MONGODB_URI, {
    autoCreate: false,
    autoIndex: false,
    serverSelectionTimeoutMS: 5000,
  });
  try {
    const db = mongoose.connection.db!;
    const attempts = db.collection('lessonattempts');
    const conversations = db.collection('conversations');
    const legacyAttempts = { source: { $nin: ['chapter', 'review'] } };
    const chapterIds = await db.collection('chapters').distinct('_id');
    // Chapter conversations have a chapter slug and store the chapter ID in lessonId.
    const legacyConversations = {
      chapterSlug: { $in: [null, ''] },
      lessonId: { $type: 'objectId' as const, $nin: chapterIds },
    };
    const names = new Set(
      (await db.listCollections({}, { nameOnly: true }).toArray()).map(({ name }) => name),
    );
    console.log(`${apply ? 'APPLY' : 'DRY-RUN'} on database ${db.databaseName}`);
    console.log(
      `${apply ? 'Deleting' : 'Would delete'} ${await attempts.countDocuments(legacyAttempts)} legacy attempts (including missing source).`,
    );
    console.log(
      `${apply ? 'Deleting' : 'Would delete'} ${await conversations.countDocuments(legacyConversations)} legacy conversations.`,
    );
    for (const name of legacyCollections) {
      if (!names.has(name)) {
        console.log(`Skip ${name} (collection absent).`);
        continue;
      }
      const count = await db.collection(name).countDocuments();
      console.log(`${apply ? 'Dropping' : 'Would drop'} ${name} (${count} documents).`);
    }
    if (!apply) return;

    const deletedConversations = await conversations.deleteMany(legacyConversations);
    const deletedAttempts = await attempts.deleteMany(legacyAttempts);
    console.log(
      `Deleted ${deletedConversations.deletedCount} conversations and ${deletedAttempts.deletedCount} attempts.`,
    );
    for (const name of legacyCollections) {
      if (!names.has(name)) continue;
      try {
        await db.collection(name).drop();
      } catch (error) {
        if (!(error instanceof mongoose.mongo.MongoServerError) || error.code !== 26) throw error;
      }
    }
  } finally {
    await mongoose.disconnect();
  }
}

run().catch(() => {
  // Driver errors can expose connection details.
  console.error('Legacy cleanup could not finish. Check database access and permissions.');
  process.exitCode = 1;
});
