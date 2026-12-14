import { z } from 'zod';
import { languages, levels } from '../types/content.js';
import type { Exercise } from '../types/learning.js';

const text = z.string().trim().min(1);
export const contentSlugSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const objectId = z.string().regex(/^[a-f\d]{24}$/i);
const reference = z.union([
  objectId,
  z.custom<{ toHexString(): string }>(
    (value) =>
      typeof value === 'object' &&
      value !== null &&
      'toHexString' in value &&
      typeof value.toHexString === 'function' &&
      objectId.safeParse(value.toHexString()).success,
  ),
]);
export const exerciseTypes = [
  'match_pairs',
  'mcq',
  'listen_pick',
  'gap',
  'order_words',
  'speak',
  'type_gap',
  'dictation',
  'reply_speak',
] as const satisfies readonly Exercise['type'][];
export const skills = ['read', 'listen', 'speak', 'write'] as const;
export const itemKinds = ['word', 'phrase', 'grammar'] as const;
export const recipeRoles = ['meet', 'build', 'speak', 'challenge'] as const;
const difficulty = z.number().int().min(1).max(5);
const mistakeType = z.enum(['grammar', 'tense', 'preposition', 'word_choice']).optional();
const options = z
  .array(text)
  .min(2)
  .refine((values) => new Set(values).size === values.length, 'Duplicate options');
const gapSentence = text.refine((value) => value.includes('___'), 'Gap must contain ___');
const fourWords = text.refine(
  (value) => value.split(/\s+/).length >= 4,
  'Needs at least four words',
);
const choice = { options, correct: text, explanation: text };

export const chapterDialogueSchema = z
  .strictObject({
    aiRole: text,
    userRole: text,
    situation: text,
    goal: text,
    turns: z
      .array(
        z.strictObject({
          id: contentSlugSchema,
          ai: text,
          phraseId: contentSlugSchema.optional(),
          target: text,
          alternatives: z.array(text).optional(),
          hint: text,
          repeat: text,
          knownMistakes: z
            .array(
              z.strictObject({
                wrong: text,
                explanation: text,
                type: z.enum(['grammar', 'tense', 'preposition', 'word_choice']),
              }),
            )
            .optional(),
          free: z.boolean().optional(),
        }),
      )
      .length(6),
    closingLine: text,
  })
  .superRefine((dialogue, ctx) => {
    const ids = dialogue.turns.map((turn) => turn.id);
    if (new Set(ids).size !== ids.length)
      ctx.addIssue({ code: 'custom', path: ['turns'], message: 'Duplicate dialogue turn IDs' });
    const sentenceTargets = new Map<string, string>();
    for (const [index, turn] of dialogue.turns.entries()) {
      const sentenceId = turn.phraseId ?? turn.id;
      const previousTarget = sentenceTargets.get(sentenceId);
      if (previousTarget !== undefined && previousTarget !== turn.target)
        ctx.addIssue({
          code: 'custom',
          path: ['turns', index, 'phraseId'],
          message: `Sentence ID ${sentenceId} is used by different targets`,
        });
      else sentenceTargets.set(sentenceId, turn.target);
      if (!turn.alternatives?.length && !turn.knownMistakes?.length)
        ctx.addIssue({
          code: 'custom',
          path: ['turns', index],
          message: 'Dialogue turn needs an alternative or known mistake',
        });
    }
  });

// Only native-language fields are removed from the existing exercise payloads.
// buildExercise restores their legacy names (including hi) for the current renderer.
export const exerciseContentSchemas = {
  match_pairs: z.strictObject({
    prompt: text,
    pairs: z
      .array(z.strictObject({ en: text }))
      .min(3)
      .max(6),
  }),
  mcq: z.strictObject({ prompt: text, ...choice, mistakeType }),
  listen_pick: z.strictObject({ prompt: text, text, ...choice }),
  gap: z.strictObject({ sentence: gapSentence, ...choice, mistakeType }),
  order_words: z.strictObject({
    answer: fourWords,
    extraWords: z.array(text).optional(),
    explanation: text,
    mistakeType,
  }),
  speak: z.strictObject({ sentenceId: contentSlugSchema }),
  type_gap: z.strictObject({
    sentence: gapSentence,
    accept: z.array(text).min(1),
    explanation: text,
    mistakeType,
  }),
  dictation: z.strictObject({ text: fourWords, explanation: text, mistakeType }),
  reply_speak: z.strictObject({
    ai: text,
    hint: z.strictObject({ en: text }),
    accept: z
      .array(
        text.refine((value) => value.split(/\s+/).length >= 2, 'Replies need at least two words'),
      )
      .min(1),
    explanation: text,
  }),
} satisfies Record<Exercise['type'], z.ZodType>;

const exerciseBase = {
  slug: contentSlugSchema,
  chapterSlug: contentSlugSchema,
  skill: z.enum(skills),
  difficulty,
  itemSlugs: z
    .array(contentSlugSchema)
    .min(1)
    .refine((values) => new Set(values).size === values.length, 'Duplicate item references'),
};

export const exerciseSchema = z
  .discriminatedUnion('type', [
    z.object({
      ...exerciseBase,
      type: z.literal('match_pairs'),
      content: exerciseContentSchemas.match_pairs,
    }),
    z.object({ ...exerciseBase, type: z.literal('mcq'), content: exerciseContentSchemas.mcq }),
    z.object({
      ...exerciseBase,
      type: z.literal('listen_pick'),
      content: exerciseContentSchemas.listen_pick,
    }),
    z.object({ ...exerciseBase, type: z.literal('gap'), content: exerciseContentSchemas.gap }),
    z.object({
      ...exerciseBase,
      type: z.literal('order_words'),
      content: exerciseContentSchemas.order_words,
    }),
    z.object({ ...exerciseBase, type: z.literal('speak'), content: exerciseContentSchemas.speak }),
    z.object({
      ...exerciseBase,
      type: z.literal('type_gap'),
      content: exerciseContentSchemas.type_gap,
    }),
    z.object({
      ...exerciseBase,
      type: z.literal('dictation'),
      content: exerciseContentSchemas.dictation,
    }),
    z.object({
      ...exerciseBase,
      type: z.literal('reply_speak'),
      content: exerciseContentSchemas.reply_speak,
    }),
  ])
  .superRefine((exercise, ctx) => {
    if (exercise.type === 'mcq' || exercise.type === 'gap' || exercise.type === 'listen_pick') {
      if (!exercise.content.options.includes(exercise.content.correct)) {
        ctx.addIssue({
          code: 'custom',
          path: ['content', 'correct'],
          message: 'Correct answer must be in options',
        });
      }
    }
    if (exercise.type === 'listen_pick' && exercise.content.text !== exercise.content.correct) {
      ctx.addIssue({
        code: 'custom',
        path: ['content', 'correct'],
        message: 'Correct answer must equal spoken text',
      });
    }
    if (exercise.type === 'speak' && !exercise.itemSlugs.includes(exercise.content.sentenceId)) {
      ctx.addIssue({
        code: 'custom',
        path: ['content', 'sentenceId'],
        message: 'Sentence must reference an exercise item',
      });
    }
  });

export const itemSchema = z.object({
  slug: contentSlugSchema,
  kind: z.enum(itemKinds),
  level: z.enum(levels),
  topics: z.array(contentSlugSchema).min(1),
  text,
  traps: z.array(z.strictObject({ wrong: text, note: text })).default([]),
});
export const itemTranslationSchema = z.object({ item: reference, lang: z.enum(languages), text });

export const exerciseTranslationDataSchema = z.strictObject({
  promptHi: text.optional(),
  hi: text.optional(),
  hint: text.optional(),
  explanation: text.optional(),
  // Keyed by English text, so translations cannot silently drift when pairs are reordered.
  pairs: z.record(text, text).optional(),
});
export const exerciseTranslationSchema = z.object({
  exerciseId: reference,
  lang: z.enum(languages),
  data: exerciseTranslationDataSchema,
});

export const recipeSchema = z
  .object({
    order: z.number().int().min(1),
    role: z.enum(recipeRoles),
    title: text,
    length: z.number().int().min(1),
    exerciseTypes: z
      .array(z.enum(exerciseTypes))
      .refine((values) => new Set(values).size === values.length, 'Duplicate exercise types'),
    difficulty: z
      .strictObject({ min: difficulty, max: difficulty })
      .refine((value) => value.min <= value.max, 'Minimum must not exceed maximum'),
    dialogueLessonSlug: contentSlugSchema.optional(),
  })
  .superRefine((recipe, ctx) => {
    if (recipe.role === 'challenge') {
      if (recipe.exerciseTypes.length)
        ctx.addIssue({
          code: 'custom',
          path: ['exerciseTypes'],
          message: 'Challenge uses dialogue turns, not pooled exercises',
        });
    } else {
      if (recipe.dialogueLessonSlug)
        ctx.addIssue({
          code: 'custom',
          path: ['dialogueLessonSlug'],
          message: 'Only a challenge references a dialogue',
        });
      if (!recipe.exerciseTypes.length)
        ctx.addIssue({
          code: 'custom',
          path: ['exerciseTypes'],
          message: 'Recipe needs exercise types',
        });
    }
  });
export const chapterSchema = z
  .object({
    slug: contentSlugSchema,
    title: text,
    canDo: text.refine((value) => !/[\r\n]/.test(value), 'Outcome must be one line'),
    level: z.enum(levels),
    order: z.number().int().min(1),
    hintsDefault: z.boolean().optional(),
    testOutScore: z.number().int().min(1).max(100),
    exerciseSlugs: z.array(contentSlugSchema).optional(),
    dialogue: chapterDialogueSchema.optional(),
    lessons: z
      .array(recipeSchema)
      .min(1)
      .refine(
        (recipes) => new Set(recipes.map((recipe) => recipe.order)).size === recipes.length,
        'Duplicate recipe order',
      ),
  })
  .transform((chapter) => ({
    ...chapter,
    hintsDefault: chapter.hintsDefault ?? chapter.level === 'beginner',
  }));

export const chapterTranslationDataSchema = z.strictObject({
  title: text,
  canDo: text,
  lessons: z.record(z.string().regex(/^[1-9]\d*$/), z.strictObject({ title: text })),
  turns: z.record(contentSlugSchema, z.strictObject({ hint: text })).optional(),
});
export const chapterTranslationSchema = z.object({
  chapterId: reference,
  lang: z.enum(languages),
  data: chapterTranslationDataSchema,
});
export const learnerItemSchema = z.object({
  userId: reference,
  itemSlug: contentSlugSchema,
  strength: z.number().int().min(0).max(5).default(0),
  correct: z.number().int().min(0).default(0),
  wrong: z.number().int().min(0).default(0),
  lastSeenAt: z.date().nullable().default(null),
});
