import {
  chapterSchema,
  chapterTranslationDataSchema,
  exerciseSchema,
  itemSchema,
} from '../../validators/chapterValidator.js';
import { languages } from '../../types/content.js';
import type { ChapterSource } from './authoring.js';
import { buildChallenge, buildExercise } from './build.js';

export function validateChapterContent(
  sources: readonly ChapterSource[],
  options: { samplePool?: boolean } = {},
): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const unique = (slugs: string[], label: string) => {
    const seen = new Set<string>();
    for (const slug of slugs) {
      if (seen.has(slug)) errors.push(`Duplicate ${label} slug: ${slug}`);
      seen.add(slug);
    }
  };
  const allItems = sources.flatMap((source) => source.items);
  const allExercises = sources.flatMap((source) => source.exercises);
  const itemOwners = new Map<string, ChapterSource>();
  for (const source of sources) {
    for (const item of source.items) itemOwners.set(item.slug, source);
  }
  unique(
    sources.map((source) => source.chapter.slug),
    'chapter',
  );
  unique(
    allItems.map((item) => item.slug),
    'item',
  );
  unique(
    allExercises.map((exercise) => exercise.slug),
    'exercise',
  );
  const items = new Map(allItems.map((item) => [item.slug, item]));
  const chapters = new Set(sources.map((source) => source.chapter.slug));

  for (const source of sources) {
    const parsedChapter = chapterSchema.safeParse(source.chapter);
    if (!parsedChapter.success) {
      errors.push(`${source.chapter.slug}: ${parsedChapter.error.message}`);
      continue;
    }
    const chapter = parsedChapter.data;
    for (const item of source.items) {
      const parsed = itemSchema.safeParse(item);
      if (!parsed.success) errors.push(`${item.slug}: ${parsed.error.message}`);
    }
    for (const exercise of source.exercises) {
      const parsed = exerciseSchema.safeParse(exercise);
      if (!parsed.success) {
        errors.push(`${exercise.slug}: ${parsed.error.message}`);
        continue;
      }
      if (!chapters.has(exercise.chapterSlug) || exercise.chapterSlug !== chapter.slug) {
        errors.push(`${exercise.slug}: unknown or mismatched chapter ${exercise.chapterSlug}`);
      }
      for (const slug of exercise.itemSlugs) {
        if (!items.has(slug)) errors.push(`${exercise.slug}: unknown item ${slug}`);
      }
      if (exercise.type === 'match_pairs') {
        const pairTexts = exercise.content.pairs.map((pair) => pair.en);
        if (new Set(pairTexts).size !== pairTexts.length)
          errors.push(`${exercise.slug}: duplicate pairs`);
        for (const en of pairTexts) {
          if (!exercise.itemSlugs.some((slug) => items.get(slug)?.text === en)) {
            errors.push(`${exercise.slug}: pair ${en} has no referenced item`);
          }
        }
      }
    }
    if (!Object.keys(source.translations).length)
      errors.push(`${chapter.slug}: needs a translation`);
    for (const [lang, tr] of Object.entries(source.translations)) {
      if (!languages.some((language) => language === lang) || tr.lang !== lang) {
        errors.push(`${chapter.slug}: invalid translation language ${lang}`);
      }
      const parsed = chapterTranslationDataSchema.safeParse(tr.chapter);
      if (!parsed.success) errors.push(`${chapter.slug}/${lang}: ${parsed.error.message}`);
      for (const recipe of chapter.lessons) {
        if (!tr.chapter.lessons[recipe.order]?.title.trim())
          errors.push(`${chapter.slug}/${lang}: missing recipe title ${recipe.order}`);
      }
      for (const key of Object.keys(tr.chapter.lessons)) {
        if (!chapter.lessons.some((recipe) => String(recipe.order) === key))
          errors.push(`${chapter.slug}/${lang}: unknown recipe translation ${key}`);
      }
      const referencedItems = new Set(source.exercises.flatMap((exercise) => exercise.itemSlugs));
      for (const slug of referencedItems) {
        const owner = itemOwners.get(slug);
        const itemTranslation = owner?.translations[lang as keyof ChapterSource['translations']];
        if (!itemTranslation?.items[slug]?.trim())
          errors.push(`${slug}/${lang}: missing item translation`);
      }
      for (const key of Object.keys(tr.items)) {
        if (!source.items.some((item) => item.slug === key))
          errors.push(`${chapter.slug}/${lang}: unknown item translation ${key}`);
      }
      for (const key of Object.keys(tr.exercises)) {
        if (!source.exercises.some((exercise) => exercise.slug === key))
          errors.push(`${chapter.slug}/${lang}: unknown exercise translation ${key}`);
      }
      for (const exercise of source.exercises) {
        const translation = tr.exercises[exercise.slug];
        if (!translation) {
          errors.push(`${exercise.slug}/${lang}: missing exercise translation`);
          continue;
        }
        try {
          buildExercise(exercise, translation);
          if (exercise.type === 'match_pairs') {
            for (const pair of exercise.content.pairs) {
              const item = allItems.find(
                (item) => item.text === pair.en && exercise.itemSlugs.includes(item.slug),
              );
              const itemTranslation = item
                ? itemOwners.get(item.slug)?.translations[
                    lang as keyof ChapterSource['translations']
                  ]?.items[item.slug]
                : undefined;
              if (item && translation.pairs?.[pair.en] !== itemTranslation)
                errors.push(
                  `${exercise.slug}/${lang}: pair translation differs from item ${item.slug}`,
                );
            }
            if (
              Object.keys(translation.pairs ?? {}).some(
                (en) => !exercise.content.pairs.some((pair) => pair.en === en),
              )
            )
              errors.push(`${exercise.slug}/${lang}: unknown pair translation`);
          }
        } catch (error) {
          errors.push(
            `${exercise.slug}/${lang}: ${error instanceof Error ? error.message : 'Invalid exercise'}`,
          );
        }
      }
    }
    for (const recipe of chapter.lessons) {
      if (recipe.role === 'challenge') {
        const dialogue = chapter.dialogue;
        if (!dialogue) {
          errors.push(`${chapter.slug}: missing chapter dialogue`);
          continue;
        }
        if (dialogue.turns.length !== recipe.length)
          errors.push(`${chapter.slug}: challenge length differs from dialogue turns`);
        for (const lang of Object.keys(source.translations)) {
          try {
            const tr = Object.values(source.translations).find((value) => value?.lang === lang);
            if (!tr) throw new Error(`Missing challenge translation ${lang}`);
            for (const turn of dialogue.turns) {
              if (!tr.chapter.turns?.[turn.id]?.hint)
                errors.push(`${chapter.slug}/${lang}: missing dialogue hint ${turn.id}`);
            }
            for (const id of Object.keys(tr.chapter.turns ?? {})) {
              if (!dialogue.turns.some((turn) => turn.id === id))
                errors.push(`${chapter.slug}/${lang}: unknown dialogue hint ${id}`);
            }
            buildChallenge(chapter, tr.chapter);
          } catch (error) {
            errors.push(
              `${chapter.slug}: ${error instanceof Error ? error.message : 'Invalid challenge'}`,
            );
          }
        }
        continue;
      }
      const count = allExercises.filter(
        (exercise) =>
          exercise.chapterSlug === chapter.slug &&
          recipe.exerciseTypes.includes(exercise.type) &&
          exercise.difficulty >= recipe.difficulty.min &&
          exercise.difficulty <= recipe.difficulty.max,
      ).length;
      if (count < recipe.length) {
        const message = `${chapter.slug}/${recipe.role}: ${count} eligible exercises for length ${recipe.length}.`;
        if (options.samplePool) warnings.push(`${message} (sample pool)`);
        else errors.push(message);
      }
    }
  }
  return { errors, warnings };
}

export function assertChapterContentValid(sources: readonly ChapterSource[]): string[] {
  const { errors, warnings } = validateChapterContent(sources);
  if (errors.length) throw new Error(`Invalid chapter content:\n${errors.join('\n')}`);
  return warnings;
}
