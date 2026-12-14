import type { RequestHandler } from 'express';
import { resetProgress, setStrengths } from '../services/devService.js';
import type { SetStrengthsInput } from '../validators/devValidator.js';

export const getDevStatus: RequestHandler = (_req, res) => {
  res.json({ enabled: true });
};

export const resetUserProgress: RequestHandler = async (req, res) => {
  res.json(await resetProgress(req.user!._id));
};

export const setItemStrengths: RequestHandler = async (req, res) => {
  const { body } = res.locals.validated as { body: SetStrengthsInput };
  res.json(await setStrengths(req.user!._id, body));
};
