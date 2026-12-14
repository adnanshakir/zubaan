import { Router } from 'express';
import { getMe, patchMe } from '../controllers/userController.js';
import { attachUser } from '../middlewares/attachUser.js';
import { validate } from '../middlewares/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { userPatchRequestSchema } from '../validators/userValidator.js';

export const userRouter = Router();
userRouter.get('/me', attachUser, getMe);
userRouter.patch('/me', attachUser, validate(userPatchRequestSchema), asyncHandler(patchMe));
