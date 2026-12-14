import type { UserDocument } from '../models/User.js';
import type { Types } from 'mongoose';
import { getChapterPathForUser } from './chapterService.js';
import { getReviewSummary } from './reviewService.js';

export async function getHomeData(user: UserDocument & { _id: Types.ObjectId }) {
  const [chapter, review] = await Promise.all([
    getChapterPathForUser(user),
    getReviewSummary(user._id),
  ]);
  return {
    greetingName: user.name ?? 'there',
    placementDone: user.placement?.measured !== undefined,
    recommendedChapterLesson: chapter.path.recommendedChapterLesson,
    chapterPath: chapter.path.chapterPath,
    review,
  };
}
