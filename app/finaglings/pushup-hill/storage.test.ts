import { describe, expect, it } from 'vitest';
import { startSession } from './engine';
import { addEntry, currentStreak, dayKey, EMPTY_LOG, Log, parseLog, parseSession } from './storage';

const log = (...days: string[]): Log =>
  days.reduce((acc, day) => addEntry(acc, { day, target: 20, done: 20 }), EMPTY_LOG);

describe('streak', () => {
  it('counts consecutive days across month ends', () => {
    expect(currentStreak(log('2026-02-27', '2026-02-28', '2026-03-01'), '2026-03-01')).toBe(3);
  });

  it('counts a day once', () => {
    expect(currentStreak(log('2026-03-01', '2026-03-01'), '2026-03-01')).toBe(1);
  });

  it('holds through the next day, then lapses', () => {
    const two = log('2026-03-01', '2026-03-02');
    expect(currentStreak(two, '2026-03-03')).toBe(2);
    expect(currentStreak(two, '2026-03-04')).toBe(0);
  });

  it('restarts after a missed day', () => {
    expect(currentStreak(log('2026-03-01', '2026-03-02', '2026-03-05'), '2026-03-05')).toBe(1);
  });

  it('outlives the five entries kept', () => {
    const days = Array.from({ length: 9 }, (_, i) => `2026-03-0${i + 1}`);
    const nine = log(...days);
    expect(nine.recent.map((entry) => entry.day)).toEqual(days.slice(-5).reverse());
    expect(currentStreak(nine, '2026-03-09')).toBe(9);
  });

  it('survives flying back a day', () => {
    expect(currentStreak(log('2026-03-01', '2026-03-02', '2026-03-01'), '2026-03-02')).toBe(2);
  });
});

it('uses the local calendar day', () => {
  expect(dayKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
});

describe('parsing', () => {
  it('round-trips a log and shrugs off junk', () => {
    const saved = log('2026-03-01');
    expect(parseLog(JSON.stringify(saved))).toEqual(saved);
    for (const raw of [null, '', '{', 'null', '[]', '{"recent":[{"day":"x"}],"streak":{"count":3}}']) {
      expect(parseLog(raw)).toEqual(EMPTY_LOG);
    }
  });

  it('drops an abandoned session', () => {
    const raw = JSON.stringify(startSession(20, 0));
    expect(parseSession(raw, 60_000)).not.toBeNull();
    expect(parseSession(raw, 3 * 60 * 60_000)).toBeNull();
  });
});
