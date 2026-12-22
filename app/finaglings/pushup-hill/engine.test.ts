import { describe, expect, it } from 'vitest';
import {
  advance, buildHill, clampTarget, formatClock, MAX_TARGET, MIN_TARGET, nextTarget, repsDone, REST_MS, startSession,
  targetOf, WARMUP_MS,
} from './engine';

describe('buildHill', () => {
  it('builds the classic hills', () => {
    expect(buildHill(46)).toEqual([8, 10, 10, 10, 8]);
    expect(buildHill(48)).toEqual([8, 10, 12, 10, 8]);
    expect(buildHill(100)).toEqual([17, 21, 24, 21, 17]);
  });

  it('adds up, is symmetric, and never dips, for every allowed total', () => {
    for (let total = MIN_TARGET; total <= MAX_TARGET; total++) {
      const [a, b, c, d, e] = buildHill(total);
      expect(a + b + c + d + e).toBe(total);
      expect([d, e]).toEqual([b, a]);
      expect(a).toBeGreaterThanOrEqual(1);
      expect(b).toBeGreaterThanOrEqual(a);
      expect(c).toBeGreaterThanOrEqual(b);
    }
  });
});

describe('targets', () => {
  it('steps up to 100 and stops', () => {
    expect(nextTarget(46)).toBe(48);
    expect(nextTarget(99)).toBe(100);
    expect(nextTarget(100)).toBeNull();
  });

  it('clamps bad input', () => {
    expect(clampTarget(NaN)).toBe(MIN_TARGET);
    expect(clampTarget(1e9)).toBe(MAX_TARGET);
    expect(clampTarget(20.4)).toBe(20);
  });
});

describe('session', () => {
  it('runs warm-up, five sets with rests, cool-down, done', () => {
    let session = startSession(46, 1000);
    expect(session.endsAt).toBe(1000 + WARMUP_MS);
    const phases = [session.phase];
    const reps = [repsDone(session)];
    while (session.phase !== 'done') {
      session = advance(session, 5000);
      phases.push(session.phase);
      reps.push(repsDone(session));
      if (session.phase === 'rest') expect(session.endsAt).toBe(5000 + REST_MS);
    }
    expect(phases).toEqual([
      'warmup', 'set', 'rest', 'set', 'rest', 'set', 'rest', 'set', 'rest', 'set', 'cooldown', 'done',
    ]);
    expect(reps).toEqual([0, 0, 8, 8, 18, 18, 28, 28, 38, 38, 46, 46]);
    expect(targetOf(session)).toBe(46);
  });
});

it('formats the clock, rounding up', () => {
  expect(formatClock(300_000)).toBe('5:00');
  expect(formatClock(59_001)).toBe('1:00');
  expect(formatClock(-5)).toBe('0:00');
});
