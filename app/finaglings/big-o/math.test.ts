import { describe, expect, it } from 'vitest';
import { factorial, formatOps, logAxis, solveFactorial, solveNlogN } from './math';

describe('faster computer answers', () => {
  it('finds the biggest n! that fits, for every n on the slider', () => {
    for (let n = 2; n <= 50; n++) {
      for (const mult of [1000, 1_000_000]) {
        const best = solveFactorial(n, mult)!;
        expect(factorial(best)).toBeLessThanOrEqual(factorial(n) * mult);
        expect(factorial(best + 1)).toBeGreaterThan(factorial(n) * mult);
      }
    }
  });

  it('solves n log n', () => {
    const n = solveNlogN(10, 1000);
    expect(n * Math.log2(n)).toBeCloseTo(10 * Math.log2(10) * 1000, 3);
  });
});

describe('formatOps', () => {
  it('stays readable for huge numbers', () => {
    expect(formatOps(1234)).toBe('1.2k');
    expect(formatOps(2.5e12)).toBe('2.5T');
    expect(formatOps(factorial(50))).toBe('10^64');
  });
});

describe('logAxis', () => {
  it('uses whole powers of ten, evenly spaced, that cover the data', () => {
    for (const max of [1, 10, 2500, 2 ** 20, 2 ** 50, factorial(12), factorial(50)]) {
      const { top, step, ticks } = logAxis(max);
      expect(10 ** top).toBeGreaterThanOrEqual(max);
      expect(ticks.length).toBeLessThanOrEqual(6);
      expect(ticks).toEqual(ticks.map((_, i) => i * step));
      expect(ticks.at(-1)).toBe(top);
    }
  });
});
