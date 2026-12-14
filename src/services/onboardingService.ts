import { User } from '../models/User.js';
import type { OnboardingInput } from '../validators/onboardingValidator.js';
import { getChapterPathForUser } from './chapterService.js';

export async function createOnboardingUser(input: OnboardingInput) {
  const user = await User.create({
    ...input,
    placement: {
      selfReported: input.level,
    },
  });

  const chapter = await getChapterPathForUser(user);

  return {
    userId: user._id.toString(),
    user,
    recommendedChapterLesson: chapter.path.recommendedChapterLesson,
  };
}
