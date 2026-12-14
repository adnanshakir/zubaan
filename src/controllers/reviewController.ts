import type { RequestHandler } from 'express';
import { createReviewAttempt, getReview } from '../services/reviewService.js';

export const listReview: RequestHandler = async (req, res) => {
  res.status(200).json(await getReview(req.user!));
};

export const startReviewAttempt: RequestHandler = async (req, res) => {
  res.status(201).json(await createReviewAttempt(req.user!));
};
