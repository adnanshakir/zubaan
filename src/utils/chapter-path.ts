const LEVEL_RANK = {
  beginner: 0,
  elementary: 1,
  intermediate: 2,
  advanced: 3,
} as const;
import { compareSlugs } from './chapter-generator.js';

export type ChapterPathChapter = {
  slug: string;
  title: string;
  level: keyof typeof LEVEL_RANK;
  order: number;
  lessons: readonly {
    order: number;
    role: 'meet' | 'build' | 'speak' | 'challenge';
    title: string;
    length: number;
  }[];
};
export type ChapterPathProgress = {
  chapterSlug: string;
  lessonOrder: number;
  passed: boolean;
  testedOut: boolean;
  bestScore?: number;
};
export type RecommendedChapterLesson = {
  chapterSlug: string;
  chapterTitle: string;
  lessonOrder: number;
  lessonRole: ChapterPathChapter['lessons'][number]['role'];
  lessonTitle: string;
};

export function computeChapterPath(
  chapters: readonly ChapterPathChapter[],
  progressRows: readonly ChapterPathProgress[],
  userLevel: string,
  unlockAll = false,
) {
  const rank = (level: string) => LEVEL_RANK[level as keyof typeof LEVEL_RANK] ?? 0;
  const sorted = [...chapters].sort(
    (a, b) => rank(a.level) - rank(b.level) || a.order - b.order || compareSlugs(a.slug, b.slug),
  );
  const firstAtOrAbove = sorted.findIndex((chapter) => rank(chapter.level) >= rank(userLevel));
  // If no authored chapter reaches this level, start at the highest available chapter.
  const startIndex = firstAtOrAbove < 0 ? Math.max(0, sorted.length - 1) : firstAtOrAbove;
  const byChapter = new Map<string, Map<number, ChapterPathProgress>>();
  for (const row of progressRows) {
    const rows = byChapter.get(row.chapterSlug) ?? new Map<number, ChapterPathProgress>();
    rows.set(row.lessonOrder, row);
    byChapter.set(row.chapterSlug, rows);
  }
  const completed = sorted.map((chapter) => {
    const rows = byChapter.get(chapter.slug);
    return (
      [...(rows?.values() ?? [])].some((row) => row.testedOut) ||
      chapter.lessons.every((lesson) => rows?.get(lesson.order)?.passed === true)
    );
  });
  const currentIndex = sorted.findIndex(
    (_chapter, index) => index >= startIndex && !completed[index],
  );
  const items = sorted.map((chapter, index) => {
    const rows = byChapter.get(chapter.slug);
    const testedOut = [...(rows?.values() ?? [])].some((row) => row.testedOut);
    const skippedBelowStart = index < startIndex;
    const status = completed[index]
      ? 'completed'
      : unlockAll || skippedBelowStart || index === currentIndex
        ? 'available'
        : 'locked';
    const lessons = [...chapter.lessons]
      .sort((a, b) => a.order - b.order)
      .map((lesson, lessonIndex, ordered) => {
        const row = rows?.get(lesson.order);
        const previous = ordered[lessonIndex - 1];
        const lessonStatus =
          status === 'locked'
            ? 'locked'
            : row?.passed
              ? 'completed'
              : unlockAll ||
                  skippedBelowStart ||
                  lessonIndex === 0 ||
                  lesson.role === 'challenge' ||
                  (previous && rows?.get(previous.order)?.passed)
                ? 'available'
                : 'locked';
        return {
          order: lesson.order,
          role: lesson.role,
          title: lesson.title,
          length: lesson.length,
          status: lessonStatus as 'locked' | 'available' | 'completed',
          bestScore: row?.bestScore ?? null,
        };
      });
    return {
      slug: chapter.slug,
      status: status as 'locked' | 'available' | 'completed',
      isCurrent: index === currentIndex,
      skippedBelowStart,
      completed: completed[index],
      testedOut,
      passedLessons: lessons.filter((lesson) => rows?.get(lesson.order)?.passed).length,
      lessons,
    };
  });
  const current = currentIndex < 0 ? undefined : items[currentIndex];
  const currentChapter = currentIndex < 0 ? undefined : sorted[currentIndex];
  const recommendedLesson =
    current?.lessons.find(
      (lesson) => lesson.role !== 'challenge' && lesson.status === 'available',
    ) ??
    current?.lessons.find((lesson) => lesson.role === 'challenge' && lesson.status === 'available');
  const recommendedChapterLesson: RecommendedChapterLesson | null =
    currentChapter && recommendedLesson
      ? {
          chapterSlug: currentChapter.slug,
          chapterTitle: currentChapter.title,
          lessonOrder: recommendedLesson.order,
          lessonRole: recommendedLesson.role,
          lessonTitle: recommendedLesson.title,
        }
      : null;
  return {
    items,
    recommendedChapterLesson,
    chapterPath: {
      completedChapters: completed.slice(startIndex).filter(Boolean).length,
      totalChapters: sorted.length - startIndex,
      currentChapterSlug: currentChapter?.slug ?? null,
      allCompleted: sorted.length > 0 && currentIndex < 0,
    },
  };
}
