import { buildLesson } from '../../seed/lessons/build.js';
import { lessonSources } from '../../seed/lessons/index.js';
import type { Exercise, LessonContent, Sentence } from '../../seed/lessons/types.js';
import {
  exerciseSchema,
  exerciseTranslationDataSchema,
} from '../../validators/chapterValidator.js';
import type { ChapterDef, ExerciseDef, ExerciseTranslationData, ItemDef } from './authoring.js';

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
        pairs: def.content.pairs.map(({ en }) => ({
          en,
          hi: required(tr.pairs?.[en], `${id}.pairs.${en}`),
        })),
      };
    case 'mcq':
      return {
        id,
        type: def.type,
        ...def.content,
        promptHi: tr.promptHi,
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
        hi: required(tr.hi, `${id}.hi`),
        explanation: tr.explanation ?? def.content.explanation,
      };
    case 'type_gap':
      return {
        id,
        type: def.type,
        ...def.content,
        hi: required(tr.hi, `${id}.hi`),
        explanation: tr.explanation ?? def.content.explanation,
      };
    case 'order_words':
      return {
        id,
        type: def.type,
        ...def.content,
        promptHi: required(tr.promptHi, `${id}.promptHi`),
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
        hint: { en: def.content.hint.en, hi: nativeHint, native: nativeHint },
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
    hi: required(translation, item.slug),
    meaning: translation,
    tip: 'Say the sentence aloud.',
    chunks: item.text.split(' '),
  };
}

export function buildChallenge(
  recipe: ChapterDef['lessons'][number],
  lang: string,
  sources = lessonSources,
): Pick<LessonContent, 'chat' | 'sentences'> {
  const source = sources.find(({ def }) => def.slug === recipe.dialogueLessonSlug);
  if (recipe.role !== 'challenge' || !source)
    throw new Error(`Unknown challenge dialogue: ${recipe.dialogueLessonSlug}`);
  const translation = source.translations[lang];
  if (!translation) throw new Error(`Missing challenge translation: ${lang}`);
  const lesson = buildLesson(source.def, translation);
  return { chat: lesson.chat, sentences: lesson.sentences };
}
