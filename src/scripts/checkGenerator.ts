import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import mongoose from 'mongoose';
import app from '../app.js';
import { env } from '../config/env.js';
import { chapterSources } from '../content/chapters/index.js';
import { buildExercise, buildItemSentence } from '../content/chapters/build.js';
import { Chapter } from '../models/Chapter.js';
import { ChapterTranslation } from '../models/ChapterTranslation.js';
import { Exercise } from '../models/Exercise.js';
import { ExerciseTranslation } from '../models/ExerciseTranslation.js';
import { Item } from '../models/Item.js';
import { ItemTranslation } from '../models/ItemTranslation.js';
import { LearnerItem } from '../models/LearnerItem.js';
import { User } from '../models/User.js';
import {
  compareSlugs,
  exerciseRamp,
  generateChapterLesson,
  selectChapterExercises,
  type GeneratorInput,
  type PoolExercise,
  type Recipe,
} from '../utils/chapter-generator.js';

const source = chapterSources.find(({ chapter }) => chapter.slug === 'cafe')!;
const tr = source.translations.hi!;
const input: GeneratorInput = {
  chapter: source.chapter,
  recipe: source.chapter.lessons[1],
  lang: 'hi',
  learnerItems: [],
  items: source.items.map((item) => ({
    ...item,
    sentence: buildItemSentence(item, tr.items[item.slug]),
  })),
  pool: source.exercises.map((exercise) => ({
    ...exercise,
    dto: buildExercise(exercise, tr.exercises[exercise.slug]),
  })),
};

function assertPlan(value: GeneratorInput): void {
  const original = structuredClone(value);
  const plan = selectChapterExercises(value);
  const lesson = generateChapterLesson(value);
  assert.deepEqual(
    lesson.meta.picks,
    plan.exercises.map((exercise) => ({
      exerciseSlug: exercise.slug,
      type: exercise.type,
      difficulty: exercise.difficulty,
      itemSlugs: exercise.itemSlugs,
    })),
  );
  assert.deepEqual(
    lesson.meta.picks.map((pick) => pick.exerciseSlug),
    lesson.stages.flatMap((stage) => stage.exercises.map((exercise) => exercise.id)),
  );
  assert(plan.exercises.length <= value.recipe.length);
  assert(plan.exercises.length <= value.pool.length);
  assert.equal(
    new Set(plan.exercises.map((exercise) => exercise.slug)).size,
    plan.exercises.length,
  );
  const exposures = new Map<string, number>();
  for (const [index, exercise] of plan.exercises.entries()) {
    assert(value.recipe.exerciseTypes.includes(exercise.type));
    assert.equal(exercise.chapterSlug, value.chapter.slug);
    assert(
      exercise.difficulty >= value.recipe.difficulty.min &&
        exercise.difficulty <= value.recipe.difficulty.max,
    );
    const previous = plan.exercises[index - 1];
    if (previous) {
      assert(exerciseRamp[previous.type] <= exerciseRamp[exercise.type]);
      if (exerciseRamp[previous.type] === exerciseRamp[exercise.type])
        assert(previous.difficulty <= exercise.difficulty);
    }
    for (const slug of exercise.itemSlugs) exposures.set(slug, (exposures.get(slug) ?? 0) + 1);
  }
  for (const row of value.learnerItems)
    if (row.strength >= 4) assert((exposures.get(row.itemSlug) ?? 0) <= 1);
  assert.deepEqual(generateChapterLesson(value), generateChapterLesson(value));
  assert.deepEqual(
    generateChapterLesson(value),
    generateChapterLesson({
      ...value,
      pool: [...value.pool].reverse(),
      items: [...value.items].reverse(),
      learnerItems: [...value.learnerItems].reverse(),
    }),
  );
  assert.deepEqual(value, original, 'Generator must not mutate its inputs');
}

for (const recipe of source.chapter.lessons.filter((recipe) => recipe.role !== 'challenge')) {
  assertPlan({ ...input, recipe });
  assertPlan({
    ...input,
    recipe,
    learnerItems: input.items.map((item) => ({ itemSlug: item.slug, strength: 5 })),
  });
}
for (const recipe of source.chapter.lessons.filter((row) => row.role !== 'challenge')) {
  const eligible = source.exercises.filter(
    (exercise) =>
      recipe.exerciseTypes.includes(exercise.type) &&
      exercise.difficulty >= recipe.difficulty.min &&
      exercise.difficulty <= recipe.difficulty.max,
  ).length;
  console.log(`${recipe.title}: ${eligible} eligible exercises.`);
  for (const [learner, learnerItems] of [
    ['new', []],
    [
      'mixed',
      input.items.map((item, index) => ({ itemSlug: item.slug, strength: index % 2 ? 3 : 1 })),
    ],
    ['strong', input.items.map((item) => ({ itemSlug: item.slug, strength: 5 }))],
  ] as const) {
    const plan = selectChapterExercises({ ...input, recipe, learnerItems });
    console.log(
      `${recipe.title}/${learner}: requested ${recipe.length}, picked ${plan.exercises.length}; warnings: ${plan.warnings.join(' | ') || 'none'}.`,
    );
  }
}
const introductions = chapterSources.find(({ chapter }) => chapter.slug === 'introductions')!;
const introductionsHi = introductions.translations.hi!;
const introductionsInput: GeneratorInput = {
  chapter: introductions.chapter,
  recipe: introductions.chapter.lessons[0],
  lang: 'hi',
  learnerItems: [],
  items: introductions.items.map((item) => ({
    ...item,
    sentence: buildItemSentence(item, introductionsHi.items[item.slug]),
  })),
  pool: introductions.exercises.map((exercise) => ({
    ...exercise,
    dto: buildExercise(exercise, introductionsHi.exercises[exercise.slug]),
  })),
};
for (const recipe of introductions.chapter.lessons.filter((row) => row.role !== 'challenge')) {
  assertPlan({ ...introductionsInput, recipe });
  const eligible = introductions.exercises.filter(
    (exercise) =>
      recipe.exerciseTypes.includes(exercise.type) &&
      exercise.difficulty >= recipe.difficulty.min &&
      exercise.difficulty <= recipe.difficulty.max,
  ).length;
  console.log(`Introductions ${recipe.title}: ${eligible} eligible exercises.`);
  for (const [learner, learnerItems] of [
    ['new', []],
    [
      'mixed',
      introductions.items.map((item, index) => ({
        itemSlug: item.slug,
        strength: index % 2 ? 3 : 1,
      })),
    ],
    ['strong', introductions.items.map((item) => ({ itemSlug: item.slug, strength: 5 }))],
  ] as const) {
    const plan = selectChapterExercises({ ...introductionsInput, recipe, learnerItems });
    assert.equal(plan.exercises.length, recipe.length);
    assert.deepEqual(plan.warnings, []);
    console.log(
      `Introductions ${recipe.title}/${learner}: picked ${plan.exercises.length}/${recipe.length}; warnings: none.`,
    );
  }
}
const directions = chapterSources.find(({ chapter }) => chapter.slug === 'directions')!;
const directionsHi = directions.translations.hi!;
const directionsInput: GeneratorInput = {
  chapter: directions.chapter,
  recipe: directions.chapter.lessons[0],
  lang: 'hi',
  learnerItems: [],
  items: directions.items.map((item) => ({
    ...item,
    sentence: buildItemSentence(item, directionsHi.items[item.slug]),
  })),
  pool: directions.exercises.map((exercise) => ({
    ...exercise,
    dto: buildExercise(exercise, directionsHi.exercises[exercise.slug]),
  })),
};
for (const recipe of directions.chapter.lessons.filter((row) => row.role !== 'challenge')) {
  const eligible = directions.exercises.filter(
    (exercise) =>
      recipe.exerciseTypes.includes(exercise.type) &&
      exercise.difficulty >= recipe.difficulty.min &&
      exercise.difficulty <= recipe.difficulty.max,
  ).length;
  console.log(`Directions ${recipe.title}: ${eligible} eligible exercises.`);
  for (const [learner, learnerItems] of [
    ['new', []],
    [
      'mixed',
      directions.items.map((item, index) => ({
        itemSlug: item.slug,
        strength: index % 2 ? 3 : 1,
      })),
    ],
    ['strong', directions.items.map((item) => ({ itemSlug: item.slug, strength: 5 }))],
  ] as const) {
    const value = { ...directionsInput, recipe, learnerItems };
    assertPlan(value);
    const plan = selectChapterExercises(value);
    assert.equal(plan.exercises.length, recipe.length);
    assert.deepEqual(plan.warnings, []);
    console.log(
      `Directions ${recipe.title}/${learner}: picked ${plan.exercises.length}/${recipe.length}; warnings: none.`,
    );
  }
}
assert.equal(selectChapterExercises(input).exercises.length, input.recipe.length);
assert.deepEqual(selectChapterExercises(input).warnings, []);
assert.equal(selectChapterExercises({ ...input, pool: [] }).exercises.length, 0);
assert(selectChapterExercises({ ...input, pool: [] }).warnings.length > 0);
assert.equal(
  selectChapterExercises({ ...input, recipe: source.chapter.lessons[3] }).exercises.length,
  0,
);

function fixture(
  slug: string,
  type: PoolExercise['type'],
  difficulty: number,
  itemSlugs: string[],
): PoolExercise {
  const template = source.exercises.find((exercise) => exercise.type === type)!;
  const def = structuredClone({ ...template, slug, difficulty, itemSlugs });
  if (def.type === 'speak') def.content.sentenceId = itemSlugs[0];
  return { ...def, dto: buildExercise(def, tr.exercises[template.slug]) };
}
const variedItems = Array.from({ length: 12 }, (_, index) => {
  const item = { ...source.items[0], slug: `test-item-${String(index).padStart(2, '0')}` };
  return { ...item, sentence: buildItemSentence(item, tr.items[source.items[0].slug]) };
});
const recipe: Recipe = {
  order: 1,
  role: 'meet',
  title: 'Test',
  length: 4,
  exerciseTypes: ['mcq', 'listen_pick'],
  difficulty: { min: 1, max: 5 },
};
const adaptive: GeneratorInput = {
  ...input,
  recipe,
  items: variedItems.slice(0, 4),
  pool: variedItems
    .slice(0, 4)
    .flatMap((item, index) => [
      fixture(`easy-${index}`, 'mcq', 1, [item.slug]),
      fixture(`hard-${index}`, 'mcq', 5, [item.slug]),
    ]),
};
const strong = {
  ...adaptive,
  learnerItems: adaptive.items.map((item) => ({ itemSlug: item.slug, strength: 5 })),
};
assert.equal(selectChapterExercises(adaptive).targetDifficulty, 1);
assert.equal(selectChapterExercises(strong).targetDifficulty, 5);
assert(selectChapterExercises(adaptive).exercises.every((exercise) => exercise.difficulty === 1));
assert(selectChapterExercises(strong).exercises.every((exercise) => exercise.difficulty === 5));
assertPlan(adaptive);
assertPlan(strong);
const mixed = {
  ...adaptive,
  recipe: { ...recipe, length: 1 },
  learnerItems: adaptive.items.map((item, index) => ({
    itemSlug: item.slug,
    strength: index === 3 ? 0 : 5,
  })),
};
assert(selectChapterExercises(mixed).exercises[0].itemSlugs.includes(variedItems[3].slug));
const repeated = {
  ...input,
  items: variedItems.slice(0, 2),
  recipe,
  pool: [
    ...Array.from({ length: 4 }, (_, index) =>
      fixture(`repeat-${index}`, 'mcq', 1, [variedItems[0].slug]),
    ),
    ...Array.from({ length: 4 }, (_, index) =>
      fixture(`second-${index}`, 'mcq', 1, [variedItems[1].slug]),
    ),
  ],
};
const bounded = selectChapterExercises(repeated);
assert.equal(bounded.exercises.length, 4);
for (const item of repeated.items)
  assert.equal(
    bounded.exercises.filter((exercise) => exercise.itemSlugs.includes(item.slug)).length,
    2,
  );
assert.equal(bounded.warnings.length, 0);
const crowded = {
  ...repeated,
  pool: repeated.pool.map((exercise) => ({ ...exercise, itemSlugs: [variedItems[0].slug] })),
};
assert.equal(
  selectChapterExercises(crowded).exercises.length,
  2,
  'A large pool does not permit relaxing the weak-item cap',
);
assert(
  selectChapterExercises(crowded).warnings.some((warning) => warning.includes('exposure limits')),
);
const variety = {
  ...input,
  items: variedItems,
  recipe: { ...recipe, length: 9 },
  pool: variedItems
    .slice(0, 9)
    .map((item, index) =>
      fixture(
        `${index < 3 ? 'a-listen' : 'z-mcq'}-${index}`,
        index < 3 ? 'listen_pick' : 'mcq',
        2,
        [item.slug],
      ),
    ),
};
const varied = selectChapterExercises(variety).exercises;
for (let index = 2; index < varied.length; index += 1)
  assert(
    !(
      varied[index].type === varied[index - 1].type && varied[index].type === varied[index - 2].type
    ),
  );
assertPlan(variety);
const shortVariety = {
  ...variety,
  recipe: { ...recipe, length: 3 },
  pool: variedItems
    .slice(0, 6)
    .map((item, index) =>
      fixture(
        `${index < 4 ? 'a-mcq' : 'z-listen'}-${index}`,
        index < 4 ? 'mcq' : 'listen_pick',
        2,
        [item.slug],
      ),
    ),
};
assert.equal(
  new Set(selectChapterExercises(shortVariety).exercises.map((exercise) => exercise.type)).size,
  2,
);
assertPlan(shortVariety);
const distractors = {
  ...adaptive,
  pool: [
    ...adaptive.pool,
    fixture('excluded-type', 'dictation', 2, [adaptive.items[0].slug]),
    {
      ...fixture('excluded-chapter', 'mcq', 1, [adaptive.items[0].slug]),
      chapterSlug: 'elsewhere',
    },
    fixture('excluded-difficulty', 'mcq', 5, [adaptive.items[0].slug]),
  ],
  recipe: { ...recipe, difficulty: { min: 1, max: 2 } },
};
assertPlan(distractors);
assert(
  selectChapterExercises(distractors).exercises.every(
    (exercise) => !exercise.slug.startsWith('excluded'),
  ),
);
// Each reference on a multi-item exercise consumes one exposure, including strong items.
const multi = {
  ...input,
  recipe: { ...recipe, length: 5 },
  pool: [
    fixture('a-multi', 'mcq', 1, [source.items[0].slug, source.items[1].slug]),
    fixture('b-single', 'mcq', 1, [source.items[0].slug]),
    fixture('c-single', 'mcq', 1, [source.items[1].slug]),
  ],
  learnerItems: [{ itemSlug: source.items[0].slug, strength: 4 }],
};
assertPlan(multi);
assert.equal(
  selectChapterExercises(multi).exercises.filter((exercise) =>
    exercise.itemSlugs.includes(source.items[0].slug),
  ).length,
  1,
);
assert.equal(
  generateChapterLesson({ ...input, chapter: { ...input.chapter, hintsDefault: false } }).meta
    .showHints,
  false,
);
console.log(
  'Pure generator assertions passed: filtering, ramp, adaptation, caps, variety, shortages, determinism and input immutability.',
);

async function checkEndpoints(): Promise<void> {
  // A dedicated fresh database keeps test users/content completely separate from real data.
  const testDatabase = `jubaan_gen_${process.pid}_${Date.now()}`;
  await mongoose.connect(env.MONGODB_URI, {
    dbName: testDatabase,
    autoCreate: false,
    autoIndex: false,
    monitorCommands: true,
    serverSelectionTimeoutMS: 5000,
  });
  let server: ReturnType<typeof app.listen> | undefined;
  let ownsDatabase = false;
  let recording: string[] | undefined;
  try {
    assert.equal((await mongoose.connection.db!.listCollections().toArray()).length, 0);
    ownsDatabase = true;
    const user = await User.create({
      name: 'Generator check',
      settings: { unlockAll: true },
      nativeLanguage: 'hi',
      level: 'beginner',
      goal: 'daily_conversation',
      placement: { selfReported: 'beginner' },
    });
    const otherUser = await User.create({
      name: 'Generator isolation check',
      nativeLanguage: 'hi',
      level: 'beginner',
      goal: 'daily_conversation',
      placement: { selfReported: 'beginner' },
    });
    const chapter = await Chapter.create({ ...source.chapter, version: 'fixture-v1' });
    await ChapterTranslation.create({ chapterId: chapter._id, lang: 'hi', data: tr.chapter });
    for (const def of source.items) {
      const item = await Item.create(def);
      await ItemTranslation.create({ item: item._id, lang: 'hi', text: tr.items[def.slug] });
    }
    for (const def of source.exercises) {
      const exercise = await Exercise.create(def);
      await ExerciseTranslation.create({
        exerciseId: exercise._id,
        lang: 'hi',
        data: tr.exercises[def.slug],
      });
    }
    for (const [slug, level, order] of [
      ['zeta', 'beginner', 3],
      ['alpha', 'elementary', 1],
      ['omega', 'advanced', 1],
    ] as const) {
      const extra = await Chapter.create({ ...source.chapter, slug, level, order });
      await ChapterTranslation.create({ chapterId: extra._id, lang: 'hi', data: tr.chapter });
    }
    await LearnerItem.create(
      source.items.map((item) => ({ userId: otherUser._id, itemSlug: item.slug, strength: 5 })),
    );
    mongoose.connection.getClient().on('commandStarted', (event) => {
      if (event.databaseName === testDatabase && recording)
        recording.push(`${event.commandName}:${String(event.command[event.commandName])}`);
    });
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    assert(address && typeof address !== 'string');
    const url = `http://127.0.0.1:${address.port}`;
    async function request(
      label: string,
      path: string,
      expectedQueries: number,
      status = 200,
      authenticated = true,
    ) {
      recording = [];
      const response: Response = await fetch(`${url}${path}`, {
        headers: authenticated ? { 'x-user-id': user._id.toString() } : {},
      });
      const body: unknown = await response.json();
      const operations = recording;
      recording = undefined;
      assert.equal(response.status, status, label);
      assert(
        operations.every(
          (operation) => operation.startsWith('find:') || operation.startsWith('aggregate:'),
        ),
        `GET wrote or issued an unexpected command: ${operations}`,
      );
      assert.equal(operations.length, expectedQueries, `${label}: ${operations.join(', ')}`);
      console.log(`${label}: ${operations.length} queries (${operations.join(', ') || 'none'}).`);
      return body;
    }
    const listing = (await request('List cold', '/api/chapters', 4)) as { slug: string }[];
    assert.deepEqual(
      listing.map((chapter) => chapter.slug),
      ['cafe', 'zeta', 'alpha', 'omega'],
    );
    assert.deepEqual(await request('List warm', '/api/chapters', 3), listing);
    const lesson = await request('Build cold', '/api/chapters/cafe/lessons/2', 8);
    const localized = {
      ...input,
      recipe: { ...input.recipe, title: tr.chapter.lessons['2'].title },
    };
    assert.deepEqual(
      lesson,
      JSON.parse(JSON.stringify(generateChapterLesson(localized))),
      'Actual HTTP output matches the pure generator; other users do not affect strength',
    );
    assert.deepEqual(await request('Build warm', '/api/chapters/cafe/lessons/2', 5), lesson);
    await mkdir('node_modules/.cache', { recursive: true });
    await writeFile('node_modules/.cache/cafe-build-example.json', JSON.stringify(lesson, null, 2));
    await writeFile(
      'node_modules/.cache/cafe-chapters-example.json',
      JSON.stringify(
        listing.filter((chapter) => chapter.slug === 'cafe'),
        null,
        2,
      ),
    );
    await LearnerItem.create(
      source.items.map((item) => ({ userId: user._id, itemSlug: item.slug, strength: 5 })),
    );
    const strongLesson = await request(
      'Build warm, changed learner',
      '/api/chapters/cafe/lessons/2',
      5,
    );
    assert.deepEqual(
      strongLesson,
      JSON.parse(
        JSON.stringify(
          generateChapterLesson({
            ...localized,
            learnerItems: source.items.map((item) => ({ itemSlug: item.slug, strength: 5 })),
          }),
        ),
      ),
    );
    assert.notDeepEqual(strongLesson, lesson);
    const translatedExercise = (strongLesson as ReturnType<typeof generateChapterLesson>).stages
      .flatMap((stage) => stage.exercises)
      .find((entry) => 'explanation' in entry);
    assert(translatedExercise);
    const exercise = await Exercise.findOne({ slug: translatedExercise.id }).lean();
    assert(exercise);
    await ExerciseTranslation.updateOne(
      { exerciseId: exercise._id, lang: 'hi' },
      { $set: { 'data.explanation': 'Cache refresh checked.' } },
    );
    await Chapter.updateOne({ _id: chapter._id }, { $set: { version: 'fixture-v2' } });
    const refreshed = (await request(
      'Build after version change',
      '/api/chapters/cafe/lessons/2',
      8,
    )) as ReturnType<typeof generateChapterLesson>;
    assert(
      refreshed.stages
        .flatMap((stage) => stage.exercises)
        .some(
          (entry) =>
            entry.id === translatedExercise.id &&
            'explanation' in entry &&
            entry.explanation === 'Cache refresh checked.',
        ),
    );
    await Chapter.updateOne({ _id: chapter._id }, { $set: { version: 'fixture-v3' } });
    const challenge = (await request('Challenge cold', '/api/chapters/cafe/lessons/4', 5)) as {
      chapterSlug: string;
      lessonOrder: number;
      meta: { picked: number; picks: unknown[] };
    };
    assert.equal(challenge.chapterSlug, 'cafe');
    assert.equal(challenge.lessonOrder, 4);
    assert.equal(challenge.meta.picked, 6);
    assert.deepEqual(challenge.meta.picks, []);
    assert.deepEqual(await request('Challenge warm', '/api/chapters/cafe/lessons/4', 4), challenge);
    await request('Missing auth', '/api/chapters', 0, 401, false);
    await request('Invalid order', '/api/chapters/cafe/lessons/0', 1, 400);
    await request('Fractional order', '/api/chapters/cafe/lessons/1.5', 1, 400);
    await request('Missing recipe', '/api/chapters/cafe/lessons/99', 3, 404);
    await request('Missing chapter', '/api/chapters/missing/lessons/1', 3, 404);
    await request('Unsupported language', '/api/chapters?lang=xx', 1, 400);
    await ChapterTranslation.deleteOne({ chapterId: chapter._id });
    await Chapter.updateOne({ _id: chapter._id }, { $set: { version: 'fixture-v4' } });
    await request('Missing translation', '/api/chapters', 4, 404);
    console.log('HTTP checks passed; all measured GET requests issued read-only commands.');
  } finally {
    recording = undefined;
    if (server)
      await new Promise<void>((resolve, reject) =>
        server!.close((error) => (error ? reject(error) : resolve())),
      );
    if (ownsDatabase) {
      assert.equal(mongoose.connection.name, testDatabase);
      assert(testDatabase.startsWith('jubaan_gen_'));
      await mongoose.connection.dropDatabase();
      console.log(
        'Deleted the isolated test database, including both throwaway users and all test rows.',
      );
    }
    await mongoose.disconnect();
  }
}

assert.equal(compareSlugs('a', 'b'), -1);
await checkEndpoints();
