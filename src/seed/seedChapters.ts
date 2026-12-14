import mongoose from 'mongoose';
import { createHash } from 'node:crypto';
import { connectDB } from '../config/db.js';
import { Chapter } from '../models/Chapter.js';
import { ChapterTranslation } from '../models/ChapterTranslation.js';
import { Item } from '../models/Item.js';
import { ItemTranslation } from '../models/ItemTranslation.js';
import { Exercise } from '../models/Exercise.js';
import { ExerciseTranslation } from '../models/ExerciseTranslation.js';
import { chapterSources } from '../content/chapters/index.js';
import { assertChapterContentValid } from '../content/chapters/validate.js';
import { chapterSchema, itemSchema } from '../validators/chapterValidator.js';

async function runSeed(): Promise<void> {
  for (const warning of assertChapterContentValid(chapterSources))
    console.warn(`WARNING: ${warning}`);
  // Validate every document before connecting or writing anything.
  for (const source of chapterSources) {
    await new Chapter(source.chapter).validate();
    for (const item of source.items) await new Item(item).validate();
    for (const exercise of source.exercises) await new Exercise(exercise).validate();
    for (const tr of Object.values(source.translations)) {
      await new ChapterTranslation({
        chapterId: new mongoose.Types.ObjectId(),
        lang: tr.lang,
        data: tr.chapter,
      }).validate();
      for (const text of Object.values(tr.items))
        await new ItemTranslation({
          item: new mongoose.Types.ObjectId(),
          lang: tr.lang,
          text,
        }).validate();
      for (const data of Object.values(tr.exercises))
        await new ExerciseTranslation({
          exerciseId: new mongoose.Types.ObjectId(),
          lang: tr.lang,
          data,
        }).validate();
    }
  }
  if (process.argv.includes('--dry-run')) {
    console.log('Chapter seed dry run passed; no database connection or writes.');
    return;
  }
  await connectDB();
  try {
    // Upserts: no deletion, no learner data, no writes to existing lesson collections.
    for (const source of chapterSources) {
      const previous = await Chapter.findOne({ slug: source.chapter.slug })
        .select('exerciseSlugs')
        .lean();
      const chapter = await Chapter.findOneAndUpdate(
        { slug: source.chapter.slug },
        {
          $set: chapterSchema.parse({
            ...source.chapter,
            exerciseSlugs: previous?.exerciseSlugs ?? [],
          }),
        },
        { upsert: true, returnDocument: 'after', runValidators: true },
      );
      if (!chapter) throw new Error(`Seeded chapter could not be loaded: ${source.chapter.slug}`);
      for (const def of source.items) {
        const item = await Item.findOneAndUpdate(
          { slug: def.slug },
          { $set: itemSchema.parse(def) },
          { upsert: true, returnDocument: 'after', runValidators: true },
        );
        if (!item) throw new Error(`Seeded item could not be loaded: ${def.slug}`);
        for (const tr of Object.values(source.translations)) {
          await ItemTranslation.replaceOne(
            { item: item._id, lang: tr.lang },
            { item: item._id, lang: tr.lang, text: tr.items[def.slug] },
            { upsert: true, runValidators: true },
          );
        }
      }
      for (const def of source.exercises) {
        await Exercise.replaceOne({ slug: def.slug }, def, { upsert: true, runValidators: true });
        const exercise = await Exercise.findOne({ slug: def.slug }).select('_id').lean();
        if (!exercise) throw new Error(`Seeded exercise could not be loaded: ${def.slug}`);
        for (const tr of Object.values(source.translations)) {
          await ExerciseTranslation.replaceOne(
            { exerciseId: exercise._id, lang: tr.lang },
            { exerciseId: exercise._id, lang: tr.lang, data: tr.exercises[def.slug] },
            { upsert: true, runValidators: true },
          );
        }
      }
      for (const tr of Object.values(source.translations)) {
        await ChapterTranslation.replaceOne(
          { chapterId: chapter._id, lang: tr.lang },
          { chapterId: chapter._id, lang: tr.lang, data: tr.chapter },
          { upsert: true, runValidators: true },
        );
      }
      // Publish a version of the entire chapter bundle after its children are written.
      const version = createHash('sha256')
        .update(`${source.chapter.slug}-content-v${source.chapter.slug === 'cafe' ? 6 : 3}`)
        .update(JSON.stringify(source))
        .digest('hex');
      await Chapter.updateOne(
        { _id: chapter._id },
        {
          $set: {
            version,
            exerciseSlugs: source.exercises.map((exercise) => exercise.slug),
          },
        },
      );
    }
    console.log(
      `Seeded ${chapterSources.length} chapters, ${chapterSources.reduce((total, source) => total + source.items.length, 0)} items and ${chapterSources.reduce((total, source) => total + source.exercises.length, 0)} exercises with Hindi translations.`,
    );
  } finally {
    await mongoose.disconnect();
  }
}

runSeed().catch((error: unknown) => {
  console.error('Chapter seed failed.', error);
  process.exitCode = 1;
});
