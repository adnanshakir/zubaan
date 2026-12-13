import { User } from '../models/User.js';
import type { OnboardingInput } from '../validators/onboardingValidator.js';
import { getRecommended } from './lessonService.js';
import { getChapterPathForUser } from './chapterService.js';

export async function createOnboardingUser(input: OnboardingInput) {
  const user = await User.create({
    ...input,
    placement: {
      selfReported: input.level,
    },
  });

  const [recommendedLesson, chapter] = await Promise.all([
    getRecommended(user),
    getChapterPathForUser(user),
  ]);

  return {
    userId: user._id.toString(),
    user,
    recommendedLesson,
    recommendedChapterLesson: chapter.path.recommendedChapterLesson,
  };
}
