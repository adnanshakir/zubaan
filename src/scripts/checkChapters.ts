import assert from 'node:assert/strict';
import { Types } from 'mongoose';
import { chapterSources } from '../content/chapters/index.js';
import { buildChallenge, buildExercise, buildItemSentence } from '../content/chapters/build.js';
import { validateChapterContent } from '../content/chapters/validate.js';
import { buildLesson } from '../seed/lessons/build.js';
import { cafeLesson } from '../seed/lessons/cafe/lesson.js';
import { cafeHi } from '../seed/lessons/cafe/hi.js';
import { validateLesson } from '../seed/lessons/validate.js';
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

const source = chapterSources.find(({ chapter }) => chapter.slug === 'cafe')!;
const translation = source.translations.hi!;
const id = new Types.ObjectId();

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
  ].hi;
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

// Keep the legacy lesson fixture while validating every chapter exercise above.
const existing = buildLesson(cafeLesson, cafeHi);
const exercises = source.exercises
  .slice(-9)
  .map((def) => buildExercise(def, translation.exercises[def.slug]));
const tea = source.items.find((item) => item.slug === 'cafe-ask-for-tea')!;
const sentence = buildItemSentence(tea, translation.items[tea.slug]);
assert.deepEqual(
  validateLesson({
    ...existing,
    sentences: [...existing.sentences, sentence],
    stages: existing.stages.map((stage) =>
      stage.id === 'words' ? { ...stage, exercises: [...stage.exercises, ...exercises] } : stage,
    ),
    chat: {
      ...existing.chat,
      turns: [...existing.chat.turns, { ...existing.chat.turns[0], sentenceId: sentence.id }],
    },
  }),
  [],
);
assert.deepEqual(buildChallenge(source.chapter, translation.chapter), {
  chat: existing.chat,
  sentences: existing.sentences.map(({ id, text }) => ({ id, text })),
});
for (const [index, { target, ...turn }] of source.chapter.dialogue!.turns.entries()) {
  assert.deepEqual(turn, cafeLesson.dialogue.turns[index]);
  assert.equal(target, cafeLesson.phrases[index].text);
}
assert.deepEqual(translation.chapter.turns, cafeHi.turns);
console.log(
  'Chapter checks passed: models, indexes, defaults, strength boundaries, invalid content, all nine legacy exercise shapes and unchanged café dialogue.',
);
