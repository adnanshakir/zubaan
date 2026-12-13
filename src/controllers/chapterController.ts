import type { RequestHandler } from 'express';
import { getChapterLesson, listChapters } from '../services/chapterService.js';
import type { ChapterLessonParams, ChapterQuery } from '../validators/chapterRequestValidator.js';
import type {
  ChapterConversationInput,
  ChapterProgressInput,
} from '../validators/chapterRequestValidator.js';
import { createChapterAttempt } from '../services/attemptService.js';
import { saveChallengeProgress, saveChapterProgress } from '../services/chapterProgressService.js';
import { startChapterChallengeConversation } from '../services/conversationService.js';

export const getChapters: RequestHandler = async (req, res) => {
  const { query } = res.locals.validated as { query: ChapterQuery };
  res.status(200).json(await listChapters(req.user!, query.lang));
};
export const getGeneratedChapterLesson: RequestHandler = async (req, res) => {
  const { params, query } = res.locals.validated as {
    params: ChapterLessonParams;
    query: ChapterQuery;
  };
  res.status(200).json(await getChapterLesson(params.slug, params.order, req.user!, query.lang));
};
export const startChapterAttempt: RequestHandler = async (req, res) => {
  const { params, query } = res.locals.validated as {
    params: ChapterLessonParams;
    query: ChapterQuery;
  };
  res
    .status(201)
    .json(await createChapterAttempt(req.user!, params.slug, params.order, query.lang));
};
export const recordChapterProgress: RequestHandler = async (req, res) => {
  const { params, body } = res.locals.validated as {
    params: ChapterLessonParams;
    body: ChapterProgressInput;
  };
  res
    .status(200)
    .json(
      'conversationId' in body
        ? await saveChallengeProgress(req.user!._id, params.slug, params.order, body.conversationId)
        : await saveChapterProgress(
            req.user!._id,
            params.slug,
            params.order,
            body.attemptId,
            body.score,
          ),
    );
};
export const startChapterConversation: RequestHandler = async (req, res) => {
  const { params, body } = res.locals.validated as {
    params: ChapterLessonParams;
    body: ChapterConversationInput;
  };
  res
    .status(201)
    .json(
      await startChapterChallengeConversation(
        req.user!._id,
        params.slug,
        params.order,
        body.attemptId,
      ),
    );
};
