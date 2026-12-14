import { User } from '../models/User.js';
import type { OnboardingInput } from '../validators/onboardingValidator.js';
import { getChapterPathForUser } from './chapterService.js';
import { logger } from '../utils/logger.js';

export async function createOnboardingUser(input: OnboardingInput) {
  const user = await User.create({
    ...input,
    placement: {
      selfReported: input.level,
    },
  });

  let chapterAvailable = true;
  let recommendedChapterLesson:
    Awaited<ReturnType<typeof getChapterPathForUser>>['path']['recommendedChapterLesson'] | null =
    null;
  try {
    const chapter = await getChapterPathForUser(user);
    recommendedChapterLesson = chapter.path.recommendedChapterLesson;
  } catch (error) {
    chapterAvailable = false;
    logger.warn({ userId: user._id, error }, 'Chapter recommendation unavailable after onboarding');
  }

  return {
    userId: user._id.toString(),
    user,
    chapterAvailable,
    recommendedChapterLesson,
  };
}
