import { Router } from 'express';
import {
  getChapters,
  getGeneratedChapterLesson,
  startChapterAttempt,
  recordChapterProgress,
  startChapterConversation,
} from '../controllers/chapterController.js';
import { attachUser } from '../middlewares/attachUser.js';
import { validate } from '../middlewares/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  chapterLessonRequestSchema,
  chapterListRequestSchema,
  chapterAttemptRequestSchema,
  chapterConversationRequestSchema,
  chapterProgressRequestSchema,
} from '../validators/chapterRequestValidator.js';

export const chapterRouter = Router();
chapterRouter.get('/', attachUser, validate(chapterListRequestSchema), asyncHandler(getChapters));
chapterRouter.get(
  '/:slug/lessons/:order',
  attachUser,
  validate(chapterLessonRequestSchema),
  asyncHandler(getGeneratedChapterLesson),
);
chapterRouter.post(
  '/:slug/lessons/:order/attempts',
  attachUser,
  validate(chapterAttemptRequestSchema),
  asyncHandler(startChapterAttempt),
);
chapterRouter.post(
  '/:slug/lessons/:order/conversations',
  attachUser,
  validate(chapterConversationRequestSchema),
  asyncHandler(startChapterConversation),
);
chapterRouter.post(
  '/:slug/lessons/:order/progress',
  attachUser,
  validate(chapterProgressRequestSchema),
  asyncHandler(recordChapterProgress),
);
