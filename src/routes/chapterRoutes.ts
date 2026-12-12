import { Router } from 'express';
import { getChapters, getGeneratedChapterLesson } from '../controllers/chapterController.js';
import { attachUser } from '../middlewares/attachUser.js';
import { validate } from '../middlewares/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  chapterLessonRequestSchema,
  chapterListRequestSchema,
} from '../validators/chapterRequestValidator.js';

export const chapterRouter = Router();
chapterRouter.get('/', attachUser, validate(chapterListRequestSchema), asyncHandler(getChapters));
chapterRouter.get(
  '/:slug/lessons/:order',
  attachUser,
  validate(chapterLessonRequestSchema),
  asyncHandler(getGeneratedChapterLesson),
);
