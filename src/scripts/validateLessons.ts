import { assertLessonsValid, lessonSources } from '../seed/lessons/index.js';

assertLessonsValid();
console.log(`Validated ${lessonSources.length} existing lessons.`);
