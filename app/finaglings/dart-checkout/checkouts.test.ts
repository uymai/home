import { describe, expect, it } from 'vitest';
import { CHECKOUTS, IMPOSSIBLE } from './checkouts';

const NUMBERS = Array.from({ length: 20 }, (_, i) => i + 1);

/** Every target on the board and what it scores. */
const BOARD = new Map<string, number>([
  ['25', 25],
  ['Bull', 50],
  ...NUMBERS.flatMap((n): [string, number][] => [[`${n}`, n], [`D${n}`, n * 2], [`T${n}`, n * 3]]),
]);
const DOUBLES = ['Bull', ...NUMBERS.map((n) => `D${n}`)];

describe('checkout chart', () => {
  const routes = Object.entries(CHECKOUTS).map(([score, darts]) => ({ score: Number(score), darts }));

  it.each(routes)('$score: $darts', ({ score, darts }) => {
    expect(darts.length).toBeLessThanOrEqual(3);
    expect(darts.filter((d) => !BOARD.has(d))).toEqual([]);
    expect(DOUBLES).toContain(darts.at(-1));
    expect(darts.reduce((sum, d) => sum + BOARD.get(d)!, 0)).toBe(score);
  });

  it('has a route for exactly the scores that can be finished', () => {
    const throws = [0, ...BOARD.values()];
    const finishable = new Set(DOUBLES.flatMap((d) => throws.flatMap((a) => throws.map((b) => a + b + BOARD.get(d)!))));
    for (let score = 2; score <= 170; score++) {
      expect({ score, listed: score in CHECKOUTS }).toEqual({ score, listed: finishable.has(score) });
      expect(IMPOSSIBLE.has(score)).toBe(!finishable.has(score));
    }
  });
});
