import type { RequestHandler } from 'express';
import { getUserProfile, updateUserProfile } from '../services/userService.js';
import type { UserPatchInput } from '../validators/userValidator.js';

export const getMe: RequestHandler = (req, res) => {
  res.json(getUserProfile(req.user!));
};

export const patchMe: RequestHandler = async (req, res) => {
  const { body } = res.locals.validated as { body: UserPatchInput };
  res.json(await updateUserProfile(req.user!, body));
};
