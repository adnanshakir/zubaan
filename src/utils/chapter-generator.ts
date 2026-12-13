import type { ChapterDef, ExerciseDef, ItemDef } from '../content/chapters/authoring.js';
import type { Exercise, Sentence, Stage } from '../seed/lessons/types.js';

export type Recipe = ChapterDef['lessons'][number];
export type PoolExercise = ExerciseDef & { dto: Exercise };
export type PoolItem = ItemDef & { sentence: Sentence };
export type ItemStrength = { itemSlug: string; strength: number };
export type GeneratorInput = {
  chapter: Pick<ChapterDef, 'slug' | 'hintsDefault' | 'level'>;
  recipe: Recipe;
  pool: readonly PoolExercise[];
  items: readonly PoolItem[];
  learnerItems: readonly ItemStrength[];
  lang: string;
};

export const exerciseRamp: Record<Exercise['type'], number> = {
  match_pairs: 0,
  mcq: 0,
  listen_pick: 0,
  gap: 1,
  order_words: 1,
  type_gap: 1,
  dictation: 1,
  speak: 2,
  reply_speak: 2,
};

export function compareSlugs(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function orderRamp(selected: PoolExercise[]): PoolExercise[] {
  const remaining = [...selected].sort(
    (a, b) =>
      exerciseRamp[a.type] - exerciseRamp[b.type] ||
      a.difficulty - b.difficulty ||
      compareSlugs(a.slug, b.slug),
  );
  const result: PoolExercise[] = [];
  while (remaining.length) {
    const first = remaining[0];
    const bucket = remaining.filter(
      (exercise) =>
        exerciseRamp[exercise.type] === exerciseRamp[first.type] &&
        exercise.difficulty === first.difficulty,
    );
    const counts = new Map<Exercise['type'], number>();
    for (const exercise of bucket) counts.set(exercise.type, (counts.get(exercise.type) ?? 0) + 1);
    const repeated =
      result.length >= 2 && result.at(-1)!.type === result.at(-2)!.type
        ? result.at(-1)!.type
        : undefined;
    const alternatives = bucket.filter((exercise) => exercise.type !== repeated);
    // Use plentiful types early so a small alternative type is not exhausted first.
    const next = (alternatives.length ? alternatives : bucket).sort(
      (a, b) => counts.get(b.type)! - counts.get(a.type)! || compareSlugs(a.slug, b.slug),
    )[0];
    result.push(next);
    remaining.splice(remaining.indexOf(next), 1);
  }
  return result;
}

export function selectChapterExercises(input: GeneratorInput): {
  exercises: PoolExercise[];
  targetDifficulty: number;
  warnings: string[];
} {
  const { chapter, recipe, pool, items, learnerItems } = input;
  const strengths = new Map(
    learnerItems.map((row) => [row.itemSlug, Math.max(0, Math.min(5, row.strength))]),
  );
  const strength = (slug: string) => strengths.get(slug) ?? 0;
  const average = items.length
    ? items.reduce((sum, item) => sum + strength(item.slug), 0) / items.length
    : 0;
  const targetDifficulty =
    recipe.difficulty.min +
    Math.round(
      (recipe.difficulty.max - recipe.difficulty.min) * Math.max(0, Math.min(1, average / 5)),
    );
  if (recipe.role === 'challenge') return { exercises: [], targetDifficulty, warnings: [] };
  const candidates = pool.filter(
    (exercise) =>
      exercise.chapterSlug === chapter.slug &&
      recipe.exerciseTypes.includes(exercise.type) &&
      exercise.difficulty >= recipe.difficulty.min &&
      exercise.difficulty <= recipe.difficulty.max,
  );
  const lowest = (exercise: PoolExercise) => Math.min(...exercise.itemSlugs.map(strength));
  const mean = (exercise: PoolExercise) =>
    exercise.itemSlugs.reduce((sum, slug) => sum + strength(slug), 0) / exercise.itemSlugs.length;
  candidates.sort(
    (a, b) =>
      lowest(a) - lowest(b) ||
      mean(a) - mean(b) ||
      Math.abs(a.difficulty - targetDifficulty) - Math.abs(b.difficulty - targetDifficulty) ||
      compareSlugs(a.slug, b.slug),
  );
  const selected: PoolExercise[] = [];
  const seen = new Set<string>();
  const exposures = new Map<string, number>();
  const pick = (weakLimit: number) => {
    while (selected.length < recipe.length) {
      const eligible = candidates.filter(
        (exercise) =>
          !seen.has(exercise.slug) &&
          exercise.itemSlugs.every(
            (slug) => (exposures.get(slug) ?? 0) < (strength(slug) >= 4 ? 1 : weakLimit),
          ),
      );
      if (!eligible.length) break;
      let exercise = eligible[0];
      const bucket = selected.filter(
        (picked) =>
          exerciseRamp[picked.type] === exerciseRamp[exercise.type] &&
          picked.difficulty === exercise.difficulty,
      );
      // Prefer variety among equally ranked candidates before truncating the pool.
      if (
        bucket.length >= 2 &&
        bucket.at(-1)!.type === exercise.type &&
        bucket.at(-2)!.type === exercise.type
      ) {
        exercise =
          eligible.find(
            (candidate) =>
              candidate.type !== exercise.type &&
              exerciseRamp[candidate.type] === exerciseRamp[exercise.type] &&
              candidate.difficulty === exercise.difficulty &&
              lowest(candidate) === lowest(exercise) &&
              mean(candidate) === mean(exercise),
          ) ?? exercise;
      }
      selected.push(exercise);
      seen.add(exercise.slug);
      for (const slug of exercise.itemSlugs) exposures.set(slug, (exposures.get(slug) ?? 0) + 1);
    }
  };
  const candidateCount = new Set(candidates.map((exercise) => exercise.slug)).size;
  pick(2);
  const cappedCount = selected.length;
  // Only a genuinely short pool permits relaxing weak-item exposure limits.
  if (candidateCount < recipe.length && selected.length < recipe.length) pick(Infinity);
  const warnings: string[] = [];
  if (candidateCount < recipe.length)
    warnings.push(`Pool has ${candidateCount} eligible exercises; requested ${recipe.length}.`);
  if (selected.length > cappedCount)
    warnings.push(
      'The available pool required more than two exercises on some items below strength 4.',
    );
  if (selected.length < Math.min(recipe.length, candidateCount))
    warnings.push(
      `Picked ${selected.length} exercises within the item exposure limits; items with strength 4 or 5 always appear at most once.`,
    );
  return { exercises: orderRamp(selected), targetDifficulty, warnings };
}

export function chapterLessonMeta(
  chapter: GeneratorInput['chapter'],
  recipe: Recipe,
  picked: number,
  warnings: string[],
  exercises: readonly PoolExercise[] = [],
) {
  return {
    chapterSlug: chapter.slug,
    order: recipe.order,
    role: recipe.role,
    title: recipe.title,
    showHints: chapter.hintsDefault ?? chapter.level === 'beginner',
    requested: recipe.length,
    picked,
    warnings,
    picks: exercises.map((exercise) => ({
      exerciseSlug: exercise.slug,
      type: exercise.type,
      difficulty: exercise.difficulty,
      itemSlugs: [...exercise.itemSlugs],
    })),
  };
}

export function generateChapterLesson(input: GeneratorInput) {
  const plan = selectChapterExercises(input);
  return buildExerciseLesson(
    input.lang,
    input.chapter,
    input.recipe,
    input.items,
    plan.exercises,
    plan.warnings,
  );
}

export function buildExerciseLesson(
  lang: string,
  chapter: GeneratorInput['chapter'],
  recipe: Recipe,
  items: readonly PoolItem[],
  exercises: readonly PoolExercise[],
  warnings: string[],
) {
  const usedSentences = new Set(
    exercises.flatMap((exercise) =>
      exercise.dto.type === 'speak' ? [exercise.dto.sentenceId] : [],
    ),
  );
  const sentences = items
    .filter((item) => usedSentences.has(item.slug))
    .sort((a, b) => compareSlugs(a.slug, b.slug))
    .map((item) => item.sentence);
  const stages: Stage[] = [
    {
      id: 'words',
      title: 'Learn the words',
      intro: 'Meet the words and phrases you will need.',
      exercises: exercises
        .filter((exercise) => exerciseRamp[exercise.type] === 0)
        .map((exercise) => exercise.dto),
    },
    {
      id: 'sentences',
      title: 'Build the sentences',
      intro: 'Practise the grammar, then say each sentence out loud.',
      exercises: exercises
        .filter((exercise) => exerciseRamp[exercise.type] > 0)
        .map((exercise) => exercise.dto),
    },
  ];
  return {
    lang,
    sentences,
    stages,
    meta: chapterLessonMeta(chapter, recipe, exercises.length, warnings, exercises),
  };
}
