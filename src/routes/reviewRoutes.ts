import { Router } from 'express';
import { listReview, startReviewAttempt } from '../controllers/reviewController.js';
import { attachUser } from '../middlewares/attachUser.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const reviewRouter = Router();
reviewRouter.get('/', attachUser, asyncHandler(listReview));
reviewRouter.post('/attempts', attachUser, asyncHandler(startReviewAttempt));
