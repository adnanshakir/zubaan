import type { Chat, Exercise, Sentence } from '../../types/learning.js';
import {
  chapterSchema,
  chapterTranslationDataSchema,
  exerciseSchema,
  exerciseTranslationDataSchema,
} from '../../validators/chapterValidator.js';
import type { ExerciseDef, ExerciseTranslationData, ItemDef } from './authoring.js';

function required(value: string | undefined, key: string): string {
  if (!value) throw new Error(`Missing translation: ${key}`);
  return value;
}

export function buildExercise(def: ExerciseDef, translation: ExerciseTranslationData): Exercise {
  exerciseSchema.parse(def);
  const tr = exerciseTranslationDataSchema.parse(translation);
  const id = def.slug;
  switch (def.type) {
    case 'match_pairs':
      return {
        id,
        type: def.type,
        ...def.content,
        promptNative: required(tr.promptNative, `${id}.promptNative`),
        pairs: def.content.pairs.map(({ en }) => ({
          en,
          native: required(tr.pairs?.[en], `${id}.pairs.${en}`),
        })),
      };
    case 'mcq':
      return {
        id,
        type: def.type,
        ...def.content,
        promptNative: tr.promptNative,
        explanation: tr.explanation ?? def.content.explanation,
      };
    case 'listen_pick':
      return {
        id,
        type: def.type,
        ...def.content,
        explanation: tr.explanation ?? def.content.explanation,
      };
    case 'dictation':
      return {
        id,
        type: def.type,
        ...def.content,
        explanation: tr.explanation ?? def.content.explanation,
      };
    case 'gap':
      return {
        id,
        type: def.type,
        ...def.content,
        native: required(tr.native, `${id}.native`),
        explanation: tr.explanation ?? def.content.explanation,
      };
    case 'type_gap':
      return {
        id,
        type: def.type,
        ...def.content,
        native: required(tr.native, `${id}.native`),
        explanation: tr.explanation ?? def.content.explanation,
      };
    case 'order_words':
      return {
        id,
        type: def.type,
        ...def.content,
        promptNative: required(tr.promptNative, `${id}.promptNative`),
        explanation: tr.explanation ?? def.content.explanation,
      };
    case 'speak':
      return { id, type: def.type, ...def.content };
    case 'reply_speak': {
      const nativeHint = required(tr.hint, `${id}.hint`);
      return {
        id,
        type: def.type,
        ...def.content,
        hint: { en: def.content.hint.en, native: nativeHint },
        explanation: tr.explanation ?? def.content.explanation,
      };
    }
  }
}

// Speak retains sentenceId; item slugs become stable sentence IDs in a future lesson build.
export function buildItemSentence(item: ItemDef, translation: string): Sentence {
  return {
    id: item.slug,
    text: item.text,
    native: required(translation, item.slug),
    meaning: translation,
    tip: 'Say the sentence aloud.',
    chunks: item.text.split(' '),
  };
}

export function buildChallenge(
  chapterDef: unknown,
  translationData: unknown,
): { chat: Chat; sentences: Pick<Sentence, 'id' | 'text'>[] } {
  const chapter = chapterSchema.parse(chapterDef);
  const tr = chapterTranslationDataSchema.parse(translationData);
  const dialogue = chapter.dialogue;
  if (!dialogue) throw new Error(`Missing chapter dialogue: ${chapter.slug}`);
  const sentences = new Map<string, string>();
  for (const turn of dialogue.turns) {
    const id = turn.phraseId ?? turn.id;
    const existing = sentences.get(id);
    if (existing !== undefined && existing !== turn.target)
      throw new Error(`Conflicting dialogue sentence ID: ${id}`);
    sentences.set(id, turn.target);
  }
  return {
    chat: {
      aiRole: dialogue.aiRole,
      userRole: dialogue.userRole,
      situation: dialogue.situation,
      goal: dialogue.goal,
      turns: dialogue.turns.map((turn) => {
        const nativeHint = required(tr.turns?.[turn.id]?.hint, `${chapter.slug}.${turn.id}.hint`);
        return {
          ai: turn.ai,
          native: required(tr.turns?.[turn.id]?.ai, `${chapter.slug}.${turn.id}.ai`),
          repeatNative: required(tr.turns?.[turn.id]?.repeat, `${chapter.slug}.${turn.id}.repeat`),
          sentenceId: turn.phraseId ?? turn.id,
          alternatives: turn.alternatives,
          hint: { en: turn.hint, native: nativeHint },
          repeat: turn.repeat,
          knownMistakes: turn.knownMistakes,
          free: turn.free,
        };
      }),
      closingLine: dialogue.closingLine,
      closingNative: required(tr.closingLine, `${chapter.slug}.closingLine`),
    },
    sentences: [...sentences].map(([id, text]) => ({ id, text })),
  };
}
