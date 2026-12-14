import assert from 'node:assert/strict';
import { Types } from 'mongoose';
import { chapterSources } from '../content/chapters/index.js';
import { buildChallenge, buildExercise, buildItemSentence } from '../content/chapters/build.js';
import { validateChapterContent } from '../content/chapters/validate.js';
import { Chapter } from '../models/Chapter.js';
import { ChapterTranslation } from '../models/ChapterTranslation.js';
import { Exercise } from '../models/Exercise.js';
import { ExerciseTranslation } from '../models/ExerciseTranslation.js';
import { Item } from '../models/Item.js';
import { ItemTranslation } from '../models/ItemTranslation.js';
import { LearnerItem } from '../models/LearnerItem.js';
import {
  chapterSchema,
  exerciseSchema,
  learnerItemSchema,
} from '../validators/chapterValidator.js';
import { nextStrength } from '../utils/item-strength.js';
import type { ChapterSource } from '../content/chapters/authoring.js';
import { publicChapterSnapshot } from '../utils/api-contract.js';

const source = chapterSources.find(({ chapter }) => chapter.slug === 'cafe')!;
const translation = source.translations.hi!;
const id = new Types.ObjectId();
{
  const historical = {
    lang: 'hi',
    sentences: [{ hi: 'meaning' }],
    stages: [
      {
        exercises: [
          {
            promptHi: 'prompt',
            pairs: [{ en: 'word', hi: 'meaning' }],
            hint: { hi: 'old', native: 'saved' },
          },
        ],
      },
    ],
  };
  const original = structuredClone(historical);
  assert.deepEqual(publicChapterSnapshot(historical), {
    lang: 'hi',
    sentences: [{ native: 'meaning' }],
    stages: [
      {
        exercises: [
          {
            promptNative: 'prompt',
            pairs: [{ en: 'word', native: 'meaning' }],
            hint: { native: 'saved' },
          },
        ],
      },
    ],
  });
  assert.deepEqual(historical, original);
}

const result = validateChapterContent(chapterSources);
assert.deepEqual(result.errors, []);
assert.deepEqual(result.warnings, []);
const sample = structuredClone(chapterSources);
sample[0].exercises = sample[0].exercises.slice(0, 9);
sample[0].translations.hi!.exercises = Object.fromEntries(
  Object.entries(sample[0].translations.hi!.exercises).filter(([slug]) =>
    sample[0].exercises.some((exercise) => exercise.slug === slug),
  ),
);
const sampleResult = validateChapterContent(sample, { samplePool: true });
assert.deepEqual(sampleResult.errors, []);
assert.equal(sampleResult.warnings.length, 3);
assert(validateChapterContent(sample).errors.some((error) => error.includes('eligible exercises')));

function invalidContent(change: (copy: ChapterSource[]) => void, expected: string): void {
  const copy = structuredClone(chapterSources);
  change(copy);
  assert(
    validateChapterContent(copy).errors.some((error) => error.includes(expected)),
    expected,
  );
}
invalidContent((copy) => copy.push(structuredClone(copy[0])), 'Duplicate chapter slug');
invalidContent((copy) => copy[0].items.push(copy[0].items[0]), 'Duplicate item slug');
invalidContent((copy) => copy[0].exercises.push(copy[0].exercises[0]), 'Duplicate exercise slug');
invalidContent((copy) => {
  copy[0].exercises[0].itemSlugs = ['missing-item'];
}, 'unknown item');
invalidContent((copy) => {
  const turn = copy[0].chapter.dialogue!.turns[0];
  copy[0].chapter.dialogue!.turns[1].phraseId = turn.id;
}, 'different targets');
invalidContent((copy) => {
  copy[0].exercises[0].chapterSlug = 'missing-chapter';
}, 'unknown or mismatched chapter');
invalidContent((copy) => {
  delete copy[0].chapter.dialogue;
}, 'missing chapter dialogue');
invalidContent((copy) => {
  copy[0].chapter.lessons[3].length = 5;
}, 'challenge length');
invalidContent((copy) => {
  copy[0].chapter.dialogue!.turns[0].target = '';
}, 'Too small');
invalidContent((copy) => {
  copy[0].chapter.dialogue!.turns[0].hint = '';
}, 'Too small');
invalidContent((copy) => {
  copy[0].chapter.dialogue!.turns[0].alternatives = [];
  copy[0].chapter.dialogue!.turns[0].knownMistakes = [];
}, 'Dialogue turn needs an alternative or known mistake');
invalidContent((copy) => {
  delete copy[0].translations.hi!.chapter.turns!.t1;
}, 'missing dialogue hint t1');
invalidContent((copy) => {
  delete copy.find(({ chapter }) => chapter.slug === 'cafe')!.translations.hi!.exercises[
    'cafe-gap-have'
  ].native;
}, 'Missing translation');
invalidContent((copy) => {
  delete copy.find(({ chapter }) => chapter.slug === 'cafe')!.translations.hi!.items['cafe-menu'];
}, 'missing item translation');
invalidContent((copy) => {
  copy[0].chapter.lessons[0].difficulty = { min: 4, max: 2 };
}, 'Minimum must not exceed');
invalidContent((copy) => {
  copy[0].chapter.lessons[1].order = 1;
}, 'Duplicate recipe order');
{
  const shared = structuredClone(chapterSources);
  const cafe = shared.find(({ chapter }) => chapter.slug === 'cafe')!;
  const introductions = shared.find(({ chapter }) => chapter.slug === 'introductions')!;
  const foreignItem = introductions.items[0];
  cafe.exercises.find((exercise) => exercise.type === 'mcq')!.itemSlugs = [foreignItem.slug];
  assert.deepEqual(validateChapterContent(shared).errors, []);
  delete introductions.translations.hi!.items[foreignItem.slug];
  assert(
    validateChapterContent(shared).errors.some((error) =>
      error.includes(`${foreignItem.slug}/hi: missing item translation`),
    ),
  );
}

for (const def of source.exercises) {
  await new Exercise(def).validate();
  await new ExerciseTranslation({
    exerciseId: id,
    lang: 'hi',
    data: translation.exercises[def.slug],
  }).validate();
  assert.equal(
    exerciseSchema.safeParse({ ...def, content: {} }).success,
    false,
    `${def.type}: reject missing payload`,
  );
  assert.equal(
    exerciseSchema.safeParse({ ...def, content: { ...def.content, unexpected: true } }).success,
    false,
    `${def.type}: reject unknown payload fields`,
  );
  for (const difficulty of [0, 6, 1.5]) {
    assert.equal(exerciseSchema.safeParse({ ...def, difficulty }).success, false);
    await assert.rejects(new Exercise({ ...def, difficulty }).validate());
  }
}
await assert.rejects(
  new Exercise({
    ...source.exercises.find((exercise) => exercise.type === 'mcq')!,
    content: {
      ...source.exercises.find((exercise) => exercise.type === 'mcq')!.content,
      correct: 'not an option',
    },
  }).validate(),
);
await assert.rejects(
  new Exercise({
    ...source.exercises.find((exercise) => exercise.type === 'listen_pick')!,
    content: {
      ...source.exercises.find((exercise) => exercise.type === 'listen_pick')!.content,
      text: 'Different text.',
    },
  }).validate(),
);
await assert.rejects(
  new Exercise({
    ...source.exercises.find((exercise) => exercise.type === 'speak')!,
    content: { sentenceId: 'missing-item' },
  }).validate(),
);
for (const item of source.items) {
  await new Item(item).validate();
  await new ItemTranslation({
    item: id,
    lang: 'hi',
    text: translation.items[item.slug],
  }).validate();
}
await new Chapter(source.chapter).validate();
await new ChapterTranslation({ chapterId: id, lang: 'hi', data: translation.chapter }).validate();
for (const level of ['beginner', 'elementary', 'intermediate', 'advanced'] as const) {
  const def = { ...source.chapter, level, hintsDefault: undefined };
  assert.equal(chapterSchema.parse(def).hintsDefault, level === 'beginner');
  const chapter = new Chapter(def);
  await chapter.validate();
  assert.equal(chapter.hintsDefault, level === 'beginner');
}
assert.equal(chapterSchema.parse({ ...source.chapter, hintsDefault: false }).hintsDefault, false);
await assert.rejects(new Chapter({ ...source.chapter, testOutScore: 101 }).validate());
await assert.rejects(new Item({ ...source.items[0], kind: 'invalid' }).validate());

const learner = new LearnerItem({ userId: id, itemSlug: source.items[0].slug });
await learner.validate();
assert.equal(learner.strength, 0);
assert.equal(learner.correct, 0);
assert.equal(learner.wrong, 0);
assert.equal(learner.lastSeenAt, null);
assert.deepEqual(learnerItemSchema.parse({ userId: id, itemSlug: source.items[0].slug }), {
  userId: id,
  itemSlug: source.items[0].slug,
  strength: 0,
  correct: 0,
  wrong: 0,
  lastSeenAt: null,
});
for (const value of [-1, 6, 1.5, NaN])
  await assert.rejects(
    new LearnerItem({ userId: id, itemSlug: 'cafe-menu', strength: value }).validate(),
  );
await assert.rejects(
  new LearnerItem({ userId: id, itemSlug: 'cafe-menu', correct: -1 }).validate(),
);
await assert.rejects(new LearnerItem({ userId: id, itemSlug: 'cafe-menu', wrong: 0.5 }).validate());
for (let current = 0; current <= 5; current += 1) {
  assert.equal(nextStrength(current, true), Math.min(5, current + 1));
  assert.equal(nextStrength(current, false), Math.max(0, current - 1));
}
assert(
  LearnerItem.schema
    .indexes()
    .some(([fields, options]) => fields.userId === 1 && fields.itemSlug === 1 && options.unique),
);
for (const model of [Item, Exercise, Chapter])
  assert(model.schema.indexes().some(([fields, options]) => fields.slug === 1 && options.unique));
for (const [schema, field] of [
  [ItemTranslation.schema, 'item'],
  [ExerciseTranslation.schema, 'exerciseId'],
  [ChapterTranslation.schema, 'chapterId'],
] as const)
  assert(
    schema
      .indexes()
      .some(([fields, options]) => fields[field] === 1 && fields.lang === 1 && options.unique),
  );

const exerciseTypes = new Set(
  chapterSources.flatMap(({ exercises, translations }) =>
    exercises.map((def) => {
      const exercise = buildExercise(def, translations.hi!.exercises[def.slug]);
      assert.equal(exercise.id, def.slug);
      assert.equal(exercise.type, def.type);
      return exercise.type;
    }),
  ),
);
assert.deepEqual([...exerciseTypes].sort(), [
  'dictation',
  'gap',
  'listen_pick',
  'match_pairs',
  'mcq',
  'order_words',
  'reply_speak',
  'speak',
  'type_gap',
]);
const tea = source.items.find((item) => item.slug === 'cafe-ask-for-tea')!;
const sentence = buildItemSentence(tea, translation.items[tea.slug]);
assert.equal(sentence.id, tea.slug);
assert.equal(sentence.text, tea.text);
assert.equal(sentence.native, translation.items[tea.slug]);
assert.equal(sentence.chunks.join(' '), tea.text);
for (const { chapter, translations } of chapterSources) {
  const tr = translations.hi!.chapter;
  const { chat, sentences } = buildChallenge(chapter, tr);
  const dialogue = chapter.dialogue!;
  assert.equal(chat.turns.length, dialogue.turns.length);
  assert.equal(chat.closingLine, dialogue.closingLine);
  assert.equal(chat.closingNative, tr.closingLine);
  for (const [index, turn] of dialogue.turns.entries()) {
    const built = chat.turns[index];
    assert.equal(built.ai, turn.ai);
    assert.equal(built.native, tr.turns![turn.id].ai);
    assert.equal(built.repeatNative, tr.turns![turn.id].repeat);
    assert.equal(built.repeat, turn.repeat);
    assert.deepEqual(built.alternatives, turn.alternatives);
    assert.deepEqual(built.knownMistakes, turn.knownMistakes);
    assert.deepEqual(built.hint, {
      en: turn.hint,
      native: tr.turns![turn.id].hint,
    });
    assert.deepEqual(sentences[index], { id: built.sentenceId, text: turn.target });
  }
}
{
  const chapter = structuredClone(source.chapter);
  const turns = chapter.dialogue!.turns;
  const sharedId = turns[0].phraseId ?? turns[0].id;
  turns[1].phraseId = sharedId;
  turns[1].target = turns[0].target;
  const built = buildChallenge(chapter, translation.chapter);
  assert.equal(built.sentences.length, turns.length - 1);
  assert.equal(built.chat.turns[0].sentenceId, built.chat.turns[1].sentenceId);
}
console.log(
  'Chapter checks passed: models, indexes, defaults, strength boundaries, invalid content, exercise shapes and scripted dialogues.',
);
