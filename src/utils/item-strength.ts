export function nextStrength(current: number, wasCorrect: boolean): number {
  return Math.max(0, Math.min(5, current + (wasCorrect ? 1 : -1)));
}
