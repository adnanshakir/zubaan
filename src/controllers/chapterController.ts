import type { RequestHandler } from 'express';
import { getChapterLesson, listChapters } from '../services/chapterService.js';
import type { ChapterLessonParams, ChapterQuery } from '../validators/chapterRequestValidator.js';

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
