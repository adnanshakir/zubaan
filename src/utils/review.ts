import { compareSlugs, orderRamp, type PoolExercise } from './chapter-generator.js';

export const fadingDays: Readonly<Record<3 | 4 | 5, number>> = { 3: 2, 4: 4, 5: 7 };

export type MemoryRow = { itemSlug: string; strength: number; lastSeenAt?: Date | null };
export type DueItem = MemoryRow & { lastSeenAt: Date; kind: 'weak' | 'fading' };

export function dueItems(rows: readonly MemoryRow[], now: Date): DueItem[] {
  return rows
    .flatMap((row): DueItem[] => {
      if (!row.lastSeenAt) return [];
      const kind = row.strength <= 2 ? 'weak' : 'fading';
      if (kind === 'fading') {
        const days = fadingDays[row.strength as 3 | 4 | 5];
        if (!days || now.getTime() - row.lastSeenAt.getTime() < days * 86_400_000) return [];
      }
      return [{ ...row, lastSeenAt: row.lastSeenAt, kind }];
    })
    .sort(
      (a, b) =>
        (a.kind === 'weak' ? 0 : 1) - (b.kind === 'weak' ? 0 : 1) ||
        a.strength - b.strength ||
        a.lastSeenAt!.getTime() - b.lastSeenAt!.getTime() ||
        compareSlugs(a.itemSlug, b.itemSlug),
    );
}

export function selectReviewExercises(due: readonly DueItem[], pool: readonly PoolExercise[]) {
  const selected: PoolExercise[] = [];
  const used = new Set<string>();
  const exposures = new Map<string, number>();
  const types = new Set<string>();
  for (const item of due) {
    if (selected.length >= 8) break;
    const target = Math.max(1, Math.min(4, item.strength + 1));
    for (let count = 0; count < 2 && selected.length < 8; count++) {
      const candidate = pool
        .filter(
          (exercise) =>
            exercise.itemSlugs.includes(item.itemSlug) &&
            !used.has(exercise.slug) &&
            exercise.itemSlugs.every((slug) => (exposures.get(slug) ?? 0) < 2),
        )
        .sort(
          (a, b) =>
            Math.abs(a.difficulty - target) - Math.abs(b.difficulty - target) ||
            Number(types.has(a.type)) - Number(types.has(b.type)) ||
            compareSlugs(a.slug, b.slug),
        )[0];
      if (!candidate) break;
      selected.push(candidate);
      used.add(candidate.slug);
      types.add(candidate.type);
      for (const slug of candidate.itemSlugs) exposures.set(slug, (exposures.get(slug) ?? 0) + 1);
    }
  }
  return orderRamp(selected);
}
