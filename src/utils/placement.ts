import {
  PLACEMENT_ITEMS,
  getPlacementItemsFor,
  type PlacementTier,
} from '../content/placement/items.js';

export type PlacementLevel = 'beginner' | 'elementary' | 'intermediate' | 'advanced';

export const PLACEMENT_LEVELS: readonly PlacementLevel[] = [
  'beginner',
  'elementary',
  'intermediate',
  'advanced',
];

export const TIER_PASS_COUNT = 2;

export interface PlacementAnswer {
  itemId: string;
  passed: boolean;
  skipped?: boolean;
}

export interface PlacementOutcome {
  level: PlacementLevel;
  tiersPassed: number;
  understanding: { passed: number; total: number };
  speaking: { passed: number; total: number; skipped: number };
}

const ITEM_BY_ID = new Map(PLACEMENT_ITEMS.map((item) => [item.id, item]));

export function isPlacementLevel(value: unknown): value is PlacementLevel {
  return typeof value === 'string' && PLACEMENT_LEVELS.includes(value as PlacementLevel);
}

/** Returns an error message, or null when the answers match the user's placement plan. */
export function validatePlacementAnswers(
  answers: readonly PlacementAnswer[],
  level: PlacementLevel,
): string | null {
  const allowedIds = new Set(getPlacementItemsFor(level).map((item) => item.id));
  const seen = new Set<string>();
  for (const answer of answers) {
    if (!ITEM_BY_ID.has(answer.itemId)) return `Unknown placement item: ${answer.itemId}`;
    if (!allowedIds.has(answer.itemId)) return `Placement item not in plan: ${answer.itemId}`;
    if (seen.has(answer.itemId)) return `Duplicate placement item: ${answer.itemId}`;
    seen.add(answer.itemId);
  }
  return null;
}

/**
 * A plan tier passes with at least TIER_PASS_COUNT non-skipped passes.
 * Result is the highest plan tier passed (even if a lower warm-up tier was missed)
 * clamped to highestTierInPlan, or max(1, lowestTierInPlan - 1) when no plan tier passes.
 */
export function computePlacement(
  answers: readonly PlacementAnswer[],
  level: PlacementLevel,
): PlacementOutcome {
  const planItems = getPlacementItemsFor(level);
  const planTiers: PlacementTier[] = [...new Set(planItems.map((item) => item.tier))].sort(
    (a, b) => a - b,
  );
  const lowestTierInPlan = planTiers[0] ?? 1;
  const highestTierInPlan = planTiers[planTiers.length - 1] ?? 4;

  const byTier = new Map<number, PlacementAnswer[]>();
  const understanding = { passed: 0, total: 0 };
  const speaking = { passed: 0, total: 0, skipped: 0 };

  for (const answer of answers) {
    const item = ITEM_BY_ID.get(answer.itemId);
    if (!item) continue;
    byTier.set(item.tier, [...(byTier.get(item.tier) ?? []), answer]);
    if (item.kind === 'read_aloud') {
      if (answer.skipped) {
        speaking.skipped += 1;
      } else {
        speaking.total += 1;
        if (answer.passed) speaking.passed += 1;
      }
    } else {
      understanding.total += 1;
      if (answer.passed) understanding.passed += 1;
    }
  }

  let tiersPassed = 0;
  let highestPassedTier: number | null = null;
  for (const tier of planTiers) {
    const given = byTier.get(tier) ?? [];
    const passes = given.filter((answer) => answer.passed && !answer.skipped).length;
    if (passes < TIER_PASS_COUNT) continue;
    tiersPassed += 1;
    highestPassedTier = tier;
  }

  const resultTier =
    highestPassedTier === null
      ? Math.max(1, lowestTierInPlan - 1)
      : Math.min(highestPassedTier, highestTierInPlan);

  return {
    level: PLACEMENT_LEVELS[resultTier - 1] ?? 'beginner',
    tiersPassed,
    understanding,
    speaking,
  };
}
