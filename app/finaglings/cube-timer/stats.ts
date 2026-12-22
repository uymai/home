import { matchesTarget, type Solve, type Target } from './storage';

/** Formats ms as `s.cc` or `m:ss.cc`. Truncates (never shows a third decimal). */
export function formatTime(ms: number): string {
  const totalCentis = Math.floor(ms / 10);
  const centis = totalCentis % 100;
  const totalSeconds = Math.floor(totalCentis / 100);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60);
  const cc = String(centis).padStart(2, '0');
  if (minutes === 0) return `${seconds}.${cc}`;
  return `${minutes}:${String(seconds).padStart(2, '0')}.${cc}`;
}

/** Whole-seconds display used while the timer runs (no fractions, so digits don't burn in). */
export function formatWholeSeconds(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60);
  return minutes === 0 ? `${seconds}` : `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

export function best(solves: Solve[]): number | null {
  return solves.length ? Math.min(...solves.map((s) => s.ms)) : null;
}

export function worst(solves: Solve[]): number | null {
  return solves.length ? Math.max(...solves.map((s) => s.ms)) : null;
}

/**
 * Speedcubing-style average of the last `n` solves: drop the best and worst, mean the rest.
 * Returns null until there are `n` solves.
 */
export function averageOfLast(solves: Solve[], n: number): number | null {
  if (solves.length < n || n < 3) return null;
  const times = solves.slice(-n).map((s) => s.ms).sort((a, b) => a - b);
  return mean(times.slice(1, -1));
}

export type ChartPoint = { index: number; ms: number; runningAvg: number; bestSoFar: number };

export function chartSeries(solves: Solve[]): ChartPoint[] {
  let sum = 0;
  let bestSoFar = Infinity;
  return solves.map((s, i) => {
    sum += s.ms;
    bestSoFar = Math.min(bestSoFar, s.ms);
    return { index: i + 1, ms: s.ms, runningAvg: sum / (i + 1), bestSoFar };
  });
}

/**
 * Times for one target, oldest first. For a cube, `includeSplits` also counts its share of
 * group runs (those include picking the cube up, so they run a little slower).
 */
export function solvesFor(solves: Solve[], target: Target, includeSplits = false): Solve[] {
  return solves.flatMap((s) => {
    if (matchesTarget(s, target)) return [s];
    if (!includeSplits || target.kind !== 'puzzle' || !s.splits) return [];
    return s.splits.flatMap((split, i) =>
      split.puzzleId === target.id ? [{ id: `${s.id}:${i}`, ms: split.ms, at: s.at, puzzleId: split.puzzleId }] : [],
    );
  });
}

/** Average time per position in a group, across its runs. */
export function splitAverages(runs: Solve[], puzzleIds: string[]): (number | null)[] {
  return puzzleIds.map((_, i) => mean(runs.flatMap((r) => (r.splits?.[i] ? [r.splits[i].ms] : []))));
}
