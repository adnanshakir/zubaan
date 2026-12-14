import { Router } from 'express';
import { env } from '../config/env.js';
import { getDevStatus, resetUserProgress, setItemStrengths } from '../controllers/devController.js';
import { attachUser } from '../middlewares/attachUser.js';
import { validate } from '../middlewares/validate.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { setStrengthsRequestSchema } from '../validators/devValidator.js';

export const devRouter = Router();
devRouter.use((_req, _res, next) => {
  if (!env.DEV_TOOLS) return next(new ApiError(404, 'Not found'));
  next();
});
devRouter.get('/status', attachUser, getDevStatus);
devRouter.post('/reset-progress', attachUser, asyncHandler(resetUserProgress));
devRouter.post(
  '/set-strengths',
  attachUser,
  validate(setStrengthsRequestSchema),
  asyncHandler(setItemStrengths),
);
