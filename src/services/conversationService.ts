import { isValidObjectId, type Types } from 'mongoose';
import { Conversation } from '../models/Conversation.js';
import { Chapter } from '../models/Chapter.js';
import { ChapterTranslation } from '../models/ChapterTranslation.js';
import { LessonAttempt } from '../models/LessonAttempt.js';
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
import { assertChapterLessonUnlocked, type ChapterUser } from './chapterService.js';
import { buildChallenge } from '../content/chapters/build.js';
import type { Chat, Sentence } from '../types/learning.js';
import { chapterSources } from '../content/chapters/index.js';
import { publicChapterSnapshot } from '../utils/api-contract.js';

type ConversationMessage = {
  role: 'user' | 'ai';
  text: string;
  native?: string | null;
  audioUrl?: string | null;
  correction?: Correction | null;
  turnIndex: number;
  revealHint?: boolean | null;
  outcome?: 'exact' | 'close' | 'off' | 'moved_on' | null;
  createdAt: Date;
};

type ConversationUser = Pick<UserDocument, 'nativeLanguage'> & { _id: Types.ObjectId };

function toConversationMessage(message: ConversationMessage, chat: Chat) {
  return {
    role: message.role,
    text: message.text,
    native:
      message.role === 'ai' ? (message.native ?? translatedLine(chat, message.text)) : undefined,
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
  user: ChapterUser,
  slug: string,
  order: number,
  attemptId: string,
) {
  if (!isValidObjectId(attemptId)) throw new ApiError(400, 'Invalid attemptId');
  await assertChapterLessonUnlocked(user, slug, order);
  const userId = user._id;
  const attempt = await LessonAttempt.findOne({
    _id: attemptId,
    userId,
    source: 'chapter',
    role: 'challenge',
    chapterSlug: slug,
    lessonOrder: order,
  });
  const served = attempt?.chapterLesson as
    | {
        lessonId?: string;
        chapterSlug?: string;
        lessonOrder?: number;
        meta?: { chapterSlug?: string; order?: number; role?: string };
      }
    | undefined;
  if (
    !attempt ||
    attempt.completedAt ||
    !attempt.lessonId ||
    (served?.lessonId
      ? served.lessonId !== attempt.lessonId.toString()
      : served?.chapterSlug !== slug || served.lessonOrder !== order) ||
    !served ||
    served.meta?.chapterSlug !== slug ||
    served.meta.order !== order ||
    served.meta.role !== 'challenge'
  ) {
    throw new ApiError(400, 'Attempt does not belong to this Challenge and user');
  }
  const script = attempt.challengeSnapshot as ChallengeSnapshot | undefined;
  if (
    !script ||
    !script.chat?.turns?.length ||
    script.turnCount !== script.chat.turns.length ||
    script.scoringRule !== 'first_attempt'
  )
    throw new ApiError(400, 'Challenge attempt has no valid script snapshot');
  if (await Conversation.exists({ attemptId: attempt._id }))
    throw new ApiError(409, 'Challenge attempt already has a conversation');
  return createChapterConversation(
    userId,
    attempt.lessonId,
    translatedScript(script, slug),
    attemptId,
    slug,
    order,
  );
}

type ConversationScript = {
  lang: string;
  title: string;
  chat: Chat;
  sentences: readonly Pick<Sentence, 'id' | 'text'>[];
};

function translatedLine(chat: Chat, text: string, fallback?: string): string {
  if (text === chat.closingLine) return chat.closingNative;
  for (const turn of chat.turns) {
    if (text === turn.ai) return turn.native;
    if (text === turn.repeat) return turn.repeatNative;
  }
  if (fallback !== undefined) return fallback;
  throw new ApiError(500, 'AI line has no translation', 'INVALID_CHAPTER_CONTENT');
}

function translatedScript(saved: ConversationScript, slug: string): ConversationScript {
  const script = publicChapterSnapshot(saved) as ConversationScript;
  if (
    script.chat.closingNative &&
    script.chat.turns.every((turn) => turn.native && turn.repeatNative)
  )
    return { ...script, lang: script.lang ?? 'hi' };
  // Enrich pre-contract snapshots by exact English text; never replace their played script.
  const source = chapterSources.find(({ chapter }) => chapter.slug === slug);
  if (!source)
    throw new ApiError(500, 'Challenge translation is missing', 'INVALID_CHAPTER_CONTENT');
  const current = buildChallenge(source.chapter, source.translations.hi!.chapter).chat;
  const legacyDirections = slug === 'directions';
  return {
    ...script,
    lang: script.lang ?? 'hi',
    chat: {
      ...script.chat,
      closingNative:
        script.chat.closingNative ??
        (legacyDirections
          ? current.closingNative
          : translatedLine(current, script.chat.closingLine)),
      turns: script.chat.turns.map((turn, index) => {
        const currentTurn = current.turns[index];
        return {
          ...turn,
          native: turn.native ?? translatedLine(current, turn.ai),
          repeatNative:
            turn.repeatNative ??
            translatedLine(
              current,
              turn.repeat,
              legacyDirections ? currentTurn?.repeatNative : undefined,
            ),
        };
      }),
    },
  };
}
type ChallengeSnapshot = ConversationScript & {
  turnCount: number;
  scoringRule: 'first_attempt';
};

function savedPlayedScript(conversation: {
  playedScript?: unknown;
  chapterSlug?: string | null;
}): ConversationScript | undefined {
  const script = conversation.playedScript as ConversationScript | undefined;
  return script?.title && script.chat?.turns?.length && Array.isArray(script.sentences)
    ? translatedScript(script, conversation.chapterSlug!)
    : undefined;
}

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
    lang,
    title: translation.data.lessons[String(order)]?.title ?? chapter.title,
    ...buildChallenge(chapter, translation.data),
  };
}

async function createChapterConversation(
  userId: Types.ObjectId,
  chapterId: Types.ObjectId,
  lesson: ConversationScript,
  attemptId: string,
  chapterSlug: string,
  lessonOrder: number,
) {
  const opening = lesson.chat.turns[0];
  if (!opening) throw new ApiError(400, 'Lesson has no conversation turns');
  const openingAudioUrl = await synthesizeConversationAudio(opening.ai);

  const conversation = await Conversation.create({
    userId,
    lessonId: chapterId,
    attemptId,
    chapterSlug,
    lessonOrder,
    status: 'active',
    playedScript: lesson,
    messages: [
      {
        role: 'ai',
        text: opening.ai,
        native: opening.native,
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
    lang: lesson.lang,
    messages: conversation.messages.map((message) => toConversationMessage(message, lesson.chat)),
    turnsRemaining: lesson.chat.turns.length * 3,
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
  const lesson =
    savedPlayedScript(conversation) ??
    (await getChapterScript(
      conversation.lessonId,
      chapterSlug,
      lessonOrder,
      resolveLang(undefined, user),
    ));
  const chat = lesson.chat;
  const maxTurns = chat.turns.length * 3;
  const scriptState: ScriptState = conversation.script
    ? { turnIndex: conversation.script.turnIndex, attempts: conversation.script.attempts }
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
  const correction =
    step.outcome !== 'moved_on' && step.check.corrected
      ? {
          corrected: step.check.corrected,
          explanation: step.check.explanation,
          type: step.check.mistakeType,
        }
      : null;
  const aiAudioUrl = await synthesizeConversationAudio(step.reply);
  const native = step.finished
    ? chat.closingNative
    : step.state.turnIndex === scriptState.turnIndex
      ? chat.turns[scriptState.turnIndex].repeatNative
      : chat.turns[step.state.turnIndex].native;
  const now = new Date();
  const messages = [
    {
      role: 'user' as const,
      text: input.text,
      audioUrl: null,
      correction,
      turnIndex: scriptState.turnIndex,
      outcome: step.outcome,
      createdAt: now,
    },
    {
      role: 'ai' as const,
      text: step.reply,
      native,
      audioUrl: aiAudioUrl,
      turnIndex: step.finished ? chat.turns.length - 1 : step.state.turnIndex,
      revealHint: step.revealHint,
      createdAt: now,
    },
  ];
  const revisionFilter = conversation.script
    ? {
        'script.turnIndex': scriptState.turnIndex,
        'script.attempts': scriptState.attempts,
      }
    : { 'script.turnIndex': { $exists: false } };
  const set: Record<string, unknown> = { script: step.state };
  if (step.finished) {
    set.status = 'completed';
    set.endedAt = now;
    set.durationSec = durationSince(conversation.startedAt);
  }
  const updatedConversation = await Conversation.findOneAndUpdate(
    {
      _id: conversation._id,
      userId: user._id,
      status: 'active',
      ...revisionFilter,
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
    { $push: { messages: { $each: messages } }, $set: set },
    { returnDocument: 'after' },
  );
  if (!updatedConversation) throw new ApiError(409, 'Challenge turn revision was already consumed');
  const turnsRemaining = Math.max(0, maxTurns - countUserTurns(updatedConversation.messages));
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
  return {
    reply: step.reply,
    native,
    lang: lesson.lang,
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
  const lesson =
    savedPlayedScript(conversation) ??
    (await getChapterScript(
      conversation.lessonId,
      chapterSlug,
      lessonOrder,
      resolveLang(undefined, user),
    ));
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
    attemptId: conversation.attemptId?.toString() ?? null,
    status: conversation.status,
    lang: lesson.lang,
    messages: conversation.messages.map((message) => toConversationMessage(message, lesson.chat)),
    startedAt: conversation.startedAt,
    endedAt: conversation.endedAt,
    durationSec: conversation.durationSec,
    feedback,
    chapterSlug,
    lessonOrder,
    lesson,
  };
}
