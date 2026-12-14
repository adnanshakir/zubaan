import { Router } from 'express';
import {
  endConversation,
  getConversation,
  takeConversationTurn,
} from '../controllers/conversationController.js';
import { attachUser } from '../middlewares/attachUser.js';
import { validate } from '../middlewares/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  conversationIdRequestSchema,
  conversationTurnRequestSchema,
} from '../validators/conversationValidator.js';

export const conversationRouter = Router();

conversationRouter.post(
  '/:id/turns',
  attachUser,
  validate(conversationTurnRequestSchema),
  asyncHandler(takeConversationTurn),
);

conversationRouter.post(
  '/:id/end',
  attachUser,
  validate(conversationIdRequestSchema),
  asyncHandler(endConversation),
);

conversationRouter.get(
  '/:id',
  attachUser,
  validate(conversationIdRequestSchema),
  asyncHandler(getConversation),
);
