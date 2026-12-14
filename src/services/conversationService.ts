import { isValidObjectId, type Types } from 'mongoose';
import { Conversation } from '../models/Conversation.js';
import { Chapter } from '../models/Chapter.js';
import { ChapterTranslation } from '../models/ChapterTranslation.js';
import { LessonAttempt } from '../models/LessonAttempt.js';
import { User } from '../models/User.js';
import { synthesizeSpeechToStoredAudio } from './speechService.js';
import type { UserDocument } from '../models/User.js';
import type { Language } from '../types/content.js';
import { ApiError } from '../utils/ApiError.js';
import { logger } from '../utils/logger.js';
import {
  buildFeedback,
  buildConversationFeedback,
  type ConversationFeedback,
} from './feedbackService.js';
import { stepScript, type ScriptState } from '../utils/scripted-lesson.js';
import { resolveLang } from './contentLanguage.js';
import type { ConversationTurnInput } from '../validators/conversationValidator.js';
import type { Correction } from '../types/learning.js';
import { assertChapterUnlocked } from './chapterService.js';
import { buildChallenge } from '../content/chapters/build.js';
import type { Chat, Sentence } from '../types/learning.js';

type ConversationMessage = {
  role: 'user' | 'ai';
  text: string;
  audioUrl?: string | null;
  correction?: Correction | null;
  turnIndex: number;
  revealHint?: boolean | null;
  outcome?: 'exact' | 'close' | 'off' | 'moved_on' | null;
  createdAt: Date;
};

type ConversationUser = Pick<UserDocument, 'nativeLanguage'> & { _id: Types.ObjectId };

function toConversationMessage(message: ConversationMessage) {
  return {
    role: message.role,
    text: message.text,
    audioUrl: message.audioUrl ?? null,
    correction: message.role === 'user' ? (message.correction ?? null) : undefined,
    turnIndex: message.turnIndex,
    outcome: message.role === 'user' ? message.outcome : undefined,
    revealHint: message.role === 'ai' ? message.revealHint : undefined,
    createdAt: message.createdAt,
  };
}

async function synthesizeConversationAudio(text: string): Promise<string | null> {
  try {
    const speech = await synthesizeSpeechToStoredAudio({
      text,
      language: 'en-IN',
    });

    return speech.audioUrl;
  } catch {
    return null;
  }
}

export async function startChapterChallengeConversation(
  userId: Types.ObjectId,
  slug: string,
  order: number,
  attemptId: string,
) {
  if (!isValidObjectId(attemptId)) throw new ApiError(400, 'Invalid attemptId');
  const user = await User.findById(userId);
  if (!user) throw new ApiError(404, 'User not found');
  await assertChapterUnlocked(user, slug);
  const chapter = await Chapter.findOne({ slug }).lean();
  const recipe = chapter?.lessons.find((lesson) => lesson.order === order);
  if (!chapter || !recipe || recipe.role !== 'challenge')
    throw new ApiError(404, 'Chapter Challenge not found');
  if (!chapter.dialogue) throw new ApiError(500, 'Chapter Challenge has no dialogue');
  const attempt = await LessonAttempt.findOne({
    _id: attemptId,
    userId,
    source: 'chapter',
    role: 'challenge',
    chapterSlug: slug,
    lessonOrder: order,
    lessonId: chapter._id,
  });
  const served = attempt?.chapterLesson as
    | { lessonId?: string; meta?: { chapterSlug?: string; order?: number; role?: string } }
    | undefined;
  if (
    !attempt ||
    attempt.completedAt ||
    served?.lessonId !== chapter._id.toString() ||
    served.meta?.chapterSlug !== slug ||
    served.meta.order !== order ||
    served.meta.role !== 'challenge'
  ) {
    throw new ApiError(400, 'Attempt does not belong to this Challenge and user');
  }
  if (await Conversation.exists({ attemptId: attempt._id }))
    throw new ApiError(409, 'Challenge attempt already has a conversation');
  const lang = resolveLang(undefined, user);
  const translation = await ChapterTranslation.findOne({
    chapterId: chapter._id,
    lang: lang as Language,
  }).lean();
  if (!translation)
    throw new ApiError(404, 'Chapter content translation not found', 'TRANSLATION_NOT_FOUND');
  const script = buildChallenge(chapter, translation.data);
  return createChapterConversation(userId, chapter._id, script.chat, attemptId, slug, order);
}

type ConversationScript = {
  title: string;
  chat: Chat;
  sentences: readonly Pick<Sentence, 'id' | 'text'>[];
};

async function getChapterScript(
  chapterId: Types.ObjectId,
  slug: string,
  order: number | null | undefined,
  lang: string,
): Promise<ConversationScript> {
  const chapter = await Chapter.findById(chapterId).lean();
  if (!chapter || chapter.slug !== slug) throw new ApiError(404, 'Chapter Challenge not found');
  const translation = await ChapterTranslation.findOne({
    chapterId: chapter._id,
    lang: lang as Language,
  }).lean();
  if (!translation)
    throw new ApiError(404, 'Chapter content translation not found', 'TRANSLATION_NOT_FOUND');
  return {
    title: translation.data.lessons[String(order)]?.title ?? chapter.title,
    ...buildChallenge(chapter, translation.data),
  };
}

async function createChapterConversation(
  userId: Types.ObjectId,
  chapterId: Types.ObjectId,
  chat: Chat,
  attemptId: string,
  chapterSlug: string,
  lessonOrder: number,
) {
  const opening = chat.turns[0];
  if (!opening) throw new ApiError(400, 'Lesson has no conversation turns');
  const openingAudioUrl = await synthesizeConversationAudio(opening.ai);

  const conversation = await Conversation.create({
    userId,
    lessonId: chapterId,
    attemptId,
    chapterSlug,
    lessonOrder,
    status: 'active',
    messages: [
      {
        role: 'ai',
        text: opening.ai,
        audioUrl: openingAudioUrl,
        turnIndex: 0,
      },
    ],
    script: { turnIndex: 0, attempts: 0 },
  });

  return {
    conversationId: conversation._id.toString(),
    attemptId: conversation.attemptId?.toString() ?? null,
    status: conversation.status,
    messages: conversation.messages.map(toConversationMessage),
    turnsRemaining: chat.turns.length * 3,
    chapterSlug,
    lessonOrder,
  };
}

function durationSince(startedAt: Date): number {
  return Math.max(0, Math.floor((Date.now() - startedAt.getTime()) / 1000));
}

async function findOwnedConversation(userId: Types.ObjectId, conversationId: string) {
  if (!isValidObjectId(conversationId)) {
    throw new ApiError(404, 'Conversation not found');
  }

  const conversation = await Conversation.findOne({
    _id: conversationId,
    userId,
  });

  if (!conversation?.chapterSlug || conversation.lessonOrder == null) {
    throw new ApiError(404, 'Conversation not found');
  }

  return {
    conversation,
    chapterSlug: conversation.chapterSlug,
    lessonOrder: conversation.lessonOrder,
  };
}

function countUserTurns(messages: ReadonlyArray<Pick<ConversationMessage, 'role'>>): number {
  return messages.filter((message) => message.role === 'user').length;
}

export async function takeConversationTurn(
  user: ConversationUser,
  conversationId: string,
  input: ConversationTurnInput,
) {
  const { conversation, chapterSlug, lessonOrder } = await findOwnedConversation(
    user._id,
    conversationId,
  );
  const lesson = await getChapterScript(
    conversation.lessonId,
    chapterSlug,
    lessonOrder,
    resolveLang(undefined, user),
  );
  const chat = lesson.chat;
  const maxTurns = chat.turns.length * 3;

  // Atomic conditional update: append user message only if conversation is
  // active and current user turns are below maxTurns.
  const userMessage = {
    role: 'user' as const,
    text: input.text,
    audioUrl: null,
    createdAt: new Date(),
  };

  const updatedConversation = await Conversation.findOneAndUpdate(
    {
      _id: conversationId,
      userId: user._id,
      status: 'active',
      // Only match if the number of user messages is below maxTurns
      $expr: {
        $lt: [
          {
            $size: {
              $filter: {
                input: '$messages',
                as: 'msg',
                cond: { $eq: ['$$msg.role', 'user'] },
              },
            },
          },
          maxTurns,
        ],
      },
    },
    {
      $push: { messages: userMessage },
    },
    { returnDocument: 'after' },
  );

  if (!updatedConversation) {
    throw new ApiError(
      409,
      'Cannot take turn: conversation is not active or has reached the maximum number of turns',
    );
  }

  const completedUserTurns = countUserTurns(updatedConversation.messages);
  const turnsRemaining = Math.max(0, maxTurns - completedUserTurns);

  const lastUserMsg = [...updatedConversation.messages].reverse().find((m) => m.role === 'user');
  const scriptState: ScriptState = updatedConversation.script
    ? {
        turnIndex: updatedConversation.script.turnIndex,
        attempts: updatedConversation.script.attempts,
      }
    : { turnIndex: 0, attempts: 0 };
  const step = stepScript(
    {
      turns: chat.turns.map((turn) => ({
        ai: turn.ai,
        sentenceId: turn.sentenceId,
        alternatives: turn.alternatives,
        repeat: turn.repeat,
        free: turn.free,
        knownMistakes: turn.knownMistakes?.map((mistake) => ({
          wrong: mistake.wrong,
          explanation: mistake.explanation,
          type: mistake.type,
        })),
      })),
      closingLine: chat.closingLine,
    },
    lesson.sentences.map((sentence) => ({ id: sentence.id, text: sentence.text })),
    scriptState,
    input.text,
  );
  if (!lastUserMsg) {
    throw new ApiError(500, 'Conversation user message was not saved');
  }
  lastUserMsg.turnIndex = scriptState.turnIndex;
  lastUserMsg.outcome = step.outcome;
  updatedConversation.script = step.state;

  const correction =
    step.outcome !== 'moved_on' && step.check.corrected
      ? {
          corrected: step.check.corrected,
          explanation: step.check.explanation,
          type: step.check.mistakeType,
        }
      : null;
  lastUserMsg.correction = correction;
  const aiAudioUrl = await synthesizeConversationAudio(step.reply);
  updatedConversation.messages.push({
    role: 'ai',
    text: step.reply,
    audioUrl: aiAudioUrl,
    turnIndex: step.finished ? chat.turns.length - 1 : step.state.turnIndex,
    revealHint: step.revealHint,
    createdAt: new Date(),
  });

  if (step.finished) {
    updatedConversation.status = 'completed';
    updatedConversation.endedAt = new Date();
    updatedConversation.durationSec = durationSince(updatedConversation.startedAt);
  }
  let feedback: ConversationFeedback | null = null;
  if (step.finished) {
    try {
      feedback = await buildConversationFeedback(updatedConversation, chapterSlug);
    } catch (error) {
      logger.warn(
        { conversationId, error },
        'Conversation completed but feedback could not be built',
      );
    }
  }
  await updatedConversation.save();
  return {
    reply: step.reply,
    audioUrl: aiAudioUrl,
    endConversation: step.finished,
    turnsRemaining,
    progress: {
      current: Math.min(step.state.turnIndex + 1, chat.turns.length),
      total: chat.turns.length,
    },
    hasMistake: correction !== null,
    corrected: correction?.corrected ?? '',
    explanation: correction?.explanation ?? '',
    mistakeType: correction?.type ?? 'other',
    correction,
    revealHint: step.revealHint,
    feedback,
  };
}

export async function endConversation(user: ConversationUser, conversationId: string) {
  const { conversation, chapterSlug } = await findOwnedConversation(user._id, conversationId);

  if (conversation.status === 'abandoned') {
    throw new ApiError(409, 'Conversation is not active');
  }

  let feedback: ConversationFeedback;
  if (conversation.status === 'active') {
    conversation.status = 'completed';
    conversation.endedAt = new Date();
    conversation.durationSec = durationSince(conversation.startedAt);
    feedback = await buildConversationFeedback(conversation, chapterSlug);
    await conversation.save();
  } else {
    feedback = await buildConversationFeedback(conversation, chapterSlug);
  }

  return {
    conversationId: conversation._id.toString(),
    attemptId: conversation.attemptId?.toString() ?? null,
    status: conversation.status,
    durationSec: conversation.durationSec ?? 0,
    userTurns: countUserTurns(conversation.messages),
    feedback,
  };
}

export async function getConversation(user: ConversationUser, conversationId: string) {
  const { conversation, chapterSlug, lessonOrder } = await findOwnedConversation(
    user._id,
    conversationId,
  );
  const lesson = await getChapterScript(
    conversation.lessonId,
    chapterSlug,
    lessonOrder,
    resolveLang(undefined, user),
  );
  const feedback =
    conversation.status === 'completed'
      ? buildFeedback(
          conversation.messages,
          lesson.sentences.map((sentence) => sentence.text),
          conversation.durationSec ?? null,
        )
      : null;

  return {
    conversationId: conversation._id.toString(),
    lessonId: conversation.lessonId.toString(),
    attemptId: conversation.attemptId?.toString() ?? null,
    status: conversation.status,
    messages: conversation.messages.map(toConversationMessage),
    startedAt: conversation.startedAt,
    endedAt: conversation.endedAt,
    durationSec: conversation.durationSec,
    feedback,
    chapterSlug,
    lessonOrder,
    lesson,
  };
}
