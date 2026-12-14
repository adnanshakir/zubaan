import { startSession, type Types } from 'mongoose';
import { ChapterProgress } from '../models/ChapterProgress.js';
import { Conversation } from '../models/Conversation.js';
import { Item } from '../models/Item.js';
import { LearnerItem } from '../models/LearnerItem.js';
import { LessonAttempt } from '../models/LessonAttempt.js';
import type { SetStrengthsInput } from '../validators/devValidator.js';

export async function resetProgress(userId: Types.ObjectId) {
  const session = await startSession();
  try {
    return await session.withTransaction(async () => {
      const progress = await ChapterProgress.deleteMany({ userId }, { session });
      const items = await LearnerItem.deleteMany({ userId }, { session });
      const attempts = await LessonAttempt.deleteMany({ userId }, { session });
      const conversations = await Conversation.deleteMany({ userId }, { session });
      return {
        deleted: {
          chapterProgress: progress.deletedCount,
          learnerItems: items.deletedCount,
          attempts: attempts.deletedCount,
          conversations: conversations.deletedCount,
        },
      };
    });
  } finally {
    await session.endSession();
  }
}

export async function setStrengths(userId: Types.ObjectId, input: SetStrengthsInput) {
  const itemSlugs = await Item.distinct('slug');
  const lastSeenAt = new Date(Date.now() - input.ageDays * 86_400_000);
  if (itemSlugs.length) {
    await LearnerItem.bulkWrite(
      itemSlugs.map((itemSlug) => ({
        updateOne: {
          filter: { userId, itemSlug },
          update: { $set: { strength: input.strength, lastSeenAt } },
          upsert: true,
        },
      })),
    );
  }
  return { itemCount: itemSlugs.length, strength: input.strength, lastSeenAt };
}
