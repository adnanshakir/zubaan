import { chapterSources } from '../content/chapters/index.js';
import { assertChapterContentValid } from '../content/chapters/validate.js';

for (const warning of assertChapterContentValid(chapterSources))
  console.warn(`WARNING: ${warning}`);
console.log(`Validated ${chapterSources.length} sample chapter.`);
