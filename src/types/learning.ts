import type { MistakeType } from '../utils/text.js';

export interface Sentence {
  id: string; // 's1', 's2', ...
  text: string;
  native: string; // Native-language meaning
  meaning: string; // Native-language meaning
  tip: string; // how to say it / grammar note
  chunks: readonly string[]; // chunks.join(' ') must equal text
}

export interface McqExercise {
  id: string;
  type: 'mcq';
  mistakeType?: MistakeKind;
  prompt: string;
  promptNative?: string;
  options: readonly string[]; // the app shuffles them
  correct: string; // must be one of options
  explanation: string;
}

export interface GapExercise {
  id: string;
  type: 'gap';
  mistakeType?: MistakeKind;
  sentence: string; // contains ___
  native: string;
  options: readonly string[];
  correct: string;
  explanation: string;
}

export interface ListenPickExercise {
  id: string;
  type: 'listen_pick';
  prompt: string;
  text: string; // spoken with TTS, must equal `correct`
  options: readonly string[];
  correct: string;
  explanation: string;
}

export interface MatchPairsExercise {
  id: string;
  type: 'match_pairs';
  prompt: string;
  promptNative: string;
  pairs: readonly { en: string; native: string }[]; // 3 to 6 pairs
}

export interface OrderWordsExercise {
  id: string;
  type: 'order_words';
  mistakeType?: MistakeKind;
  promptNative: string; // the native-language sentence to build in English
  answer: string; // tiles = answer.split(' '), punctuation stays on its word
  extraWords?: readonly string[]; // wrong tiles mixed in
  explanation: string;
}

export interface SpeakExercise {
  id: string;
  type: 'speak';
  sentenceId: string; // says the sentence out loud with colored feedback
}

export interface TypeGapExercise {
  id: string;
  type: 'type_gap';
  sentence: string;
  native: string;
  accept: readonly string[];
  explanation: string;
  mistakeType?: MistakeKind;
}

export interface DictationExercise {
  id: string;
  type: 'dictation';
  text: string;
  explanation: string;
  mistakeType?: MistakeKind;
}

export interface ReplySpeakExercise {
  id: string;
  type: 'reply_speak';
  ai: string;
  hint: { en: string; native: string };
  accept: readonly string[];
  explanation: string;
}

export type Exercise =
  | McqExercise
  | GapExercise
  | ListenPickExercise
  | MatchPairsExercise
  | OrderWordsExercise
  | SpeakExercise
  | TypeGapExercise
  | DictationExercise
  | ReplySpeakExercise;

export interface Stage {
  id: 'words' | 'sentences';
  title: string;
  intro: string;
  exercises: readonly Exercise[];
}

export type MistakeKind = 'grammar' | 'tense' | 'preposition' | 'word_choice';

export interface KnownMistake {
  /** Words the learner may say wrongly, matched as a whole-word phrase after normalizing. */
  wrong: string;
  explanation: string;
  type: MistakeKind;
}

export interface ChatTurn {
  native: string;
  repeatNative: string;
  ai: string; // what the AI says before the learner answers
  sentenceId: string; // the sentence the learner should say
  alternatives?: readonly string[]; // other accepted answers (count as exact)
  hint: { en: string; native: string }; // always visible; the sentence is behind a tap
  repeat: string; // AI re-asks in character after an unrelated answer
  knownMistakes?: readonly KnownMistake[]; // beat the automatic explanation
  free?: boolean; // "say it your own way"
}

export interface Chat {
  aiRole: string;
  userRole: string;
  situation: string;
  goal: string;
  turns: readonly ChatTurn[];
  closingLine: string;
  closingNative: string;
}

export interface Correction {
  corrected: string;
  explanation: string;
  type: MistakeType;
}
