export interface ProgressInfo {
  bestScore: number;
  attempts: number;
  passed: boolean;
}

export const UNLOCK_AFTER_ATTEMPTS = 3;

export function applyResult(
  prev: ProgressInfo | undefined,
  score: number,
  passScore: number,
): { next: ProgressInfo; newlyPassed: boolean } {
  const attempts = (prev?.attempts ?? 0) + 1;
  const bestScore = Math.max(prev?.bestScore ?? 0, score);
  const passed =
    prev?.passed === true || bestScore >= passScore || attempts >= UNLOCK_AFTER_ATTEMPTS;
  return {
    next: { bestScore, attempts, passed },
    newlyPassed: passed && !(prev?.passed ?? false),
  };
}
