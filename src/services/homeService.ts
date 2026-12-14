import type { UserDocument } from '../models/User.js';
import type { Types } from 'mongoose';
import { getChapterPathForUser } from './chapterService.js';
import { getReviewSummary } from './reviewService.js';
import { logger } from '../utils/logger.js';

export async function getHomeData(user: UserDocument & { _id: Types.ObjectId }) {
  const [chapter, review] = await Promise.all([
    getChapterPathForUser(user).catch((error: unknown) => {
      logger.warn({ userId: user._id, error }, 'Chapter path unavailable for Home');
      return null;
    }),
    getReviewSummary(user._id),
  ]);
  return {
    greetingName: user.name ?? 'there',
    placementDone: user.placement?.measured !== undefined,
    chapterAvailable: chapter !== null,
    recommendedChapterLesson: chapter?.path.recommendedChapterLesson ?? null,
    chapterPath: chapter?.path.chapterPath ?? null,
    review,
  };
}
