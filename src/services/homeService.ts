import type { UserDocument } from '../models/User.js';
import type { Types } from 'mongoose';
import { listLessons } from './lessonService.js';
import { getChapterPathForUser } from './chapterService.js';
import { getReviewSummary } from './reviewService.js';

export async function getHomeData(user: UserDocument & { _id: Types.ObjectId }) {
  const [lessons, chapter, review] = await Promise.all([
    listLessons({}, user),
    getChapterPathForUser(user),
    getReviewSummary(user._id),
  ]);
  const recommendedLesson = lessons.find((lesson) => lesson.isCurrent) ?? null;
  const completed = lessons.filter((lesson) => lesson.progress?.status === 'completed').length;

  return {
    greetingName: user.name ?? 'there',
    recommendedLesson,
    pathProgress: {
      completed,
      total: lessons.length,
    },
    placementDone: user.placement?.measured !== undefined,
    allCompleted: recommendedLesson === null,
    recommendedChapterLesson: chapter.path.recommendedChapterLesson,
    chapterPath: chapter.path.chapterPath,
    review,
  };
}
