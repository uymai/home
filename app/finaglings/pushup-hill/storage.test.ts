import { describe, expect, it } from 'vitest';
import { startSession } from './engine';
import {
  addEntry, currentStreak, dayKey, dayMessage, daysThisWeek, EMPTY_LOG, exportJson, importJson, isRestDay, Log, parseLog, parseSession,
} from './storage';

const log = (...days: string[]): Log =>
  days.reduce((acc, day) => addEntry(acc, { day, target: 20, done: 20 }), EMPTY_LOG);

// 2026-03-02 is a Monday.
const week1 = ['2026-03-02', '2026-03-04', '2026-03-06'];
const week2 = ['2026-03-09', '2026-03-11', '2026-03-13'];

describe('streak', () => {
  it('counts a week once it has three different days', () => {
    expect(currentStreak(log('2026-03-02', '2026-03-04', '2026-03-04'), '2026-03-04')).toBe(0);
    expect(currentStreak(log(...week1), '2026-03-06')).toBe(1);
    expect(currentStreak(log(...week1, '2026-03-07'), '2026-03-07')).toBe(1);
  });

  it('holds through the following week, then lapses', () => {
    expect(currentStreak(log(...week1), '2026-03-15')).toBe(1);
    expect(currentStreak(log(...week1), '2026-03-16')).toBe(0);
  });

  it('adds up weeks beyond the five entries kept', () => {
    const two = log(...week1, ...week2);
    expect(two.recent).toHaveLength(5);
    expect(currentStreak(two, '2026-03-13')).toBe(2);
  });

  it('restarts after a week that falls short', () => {
    const days = [...week1, '2026-03-09', '2026-03-11', '2026-03-16', '2026-03-18', '2026-03-20'];
    expect(currentStreak(log(...days), '2026-03-20')).toBe(1);
  });

  it('runs weeks Monday to Sunday, across month ends', () => {
    expect(daysThisWeek(log('2026-02-23', '2026-03-01', '2026-03-02'), '2026-03-01')).toBe(2);
  });
});

describe('rest days', () => {
  it('follows a workout, then it is time to go again', () => {
    expect(isRestDay(log('2026-03-02'), '2026-03-03')).toBe(true);
    expect(isRestDay(log('2026-03-02'), '2026-03-04')).toBe(false);
  });

  it('covers the rest of a finished week', () => {
    expect(isRestDay(log(...week1), '2026-03-08')).toBe(true);
    expect(isRestDay(log(...week1), '2026-03-09')).toBe(false);
  });

  it('gives way when the week would fall short', () => {
    expect(isRestDay(log('2026-03-04', '2026-03-07'), '2026-03-08')).toBe(false);
  });

  it('says what comes next', () => {
    expect(dayMessage(EMPTY_LOG, '2026-03-02')).toBe('Pushup day.');
    expect(dayMessage(log('2026-03-02'), '2026-03-02')).toContain('Tomorrow is a rest day');
    expect(dayMessage(log('2026-03-04', '2026-03-07'), '2026-03-07')).toContain('Go again tomorrow');
    expect(dayMessage(log('2026-03-02'), '2026-03-03')).toContain('Rest day');
    expect(dayMessage(log(...week1), '2026-03-07')).toContain('goal for the week');
  });
});

it('uses the local calendar day', () => {
  expect(dayKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
});

describe('export and import', () => {
  it('restores everything on a new device, and changes nothing the second time', () => {
    const saved = log(...week1, ...week2, '2026-03-13');
    const file = exportJson(saved);
    expect(importJson(EMPTY_LOG, file)).toEqual(saved);
    expect(importJson(saved, file)).toEqual(saved);
  });

  it('merges with what is already here', () => {
    const merged = importJson(log(...week2), exportJson(log(...week1)));
    expect(merged.days).toEqual([...week1, ...week2]);
    expect(merged.recent.map((entry) => entry.day)).toEqual([...week1, ...week2].reverse().slice(0, 5));
    expect(currentStreak(merged, '2026-03-13')).toBe(2);
  });

  it('refuses other files', () => {
    expect(() => importJson(EMPTY_LOG, '{')).toThrow('not valid JSON');
    for (const raw of ['null', '[]', '{"format":"cube-timer","days":[]}', '{"format":"pushup-hill"}']) {
      expect(() => importJson(EMPTY_LOG, raw)).toThrow('Pushup Hill export');
    }
  });
});

describe('parsing', () => {
  it('round-trips a log and shrugs off junk', () => {
    const saved = log('2026-03-01');
    expect(parseLog(JSON.stringify(saved))).toEqual(saved);
    for (const raw of [null, '', '{', 'null', '[]', '{"recent":[{"day":"x"}],"streak":{"count":3}}']) {
      expect(parseLog(raw)).toEqual(EMPTY_LOG);
    }
  });

  it('keeps the history behind an old daily streak', () => {
    const old = { recent: [{ day: '2026-03-13', target: 20, done: 20 }], streak: { count: 12, lastDay: '2026-03-13' } };
    const migrated = parseLog(JSON.stringify(old));
    expect(migrated.days).toHaveLength(12);
    expect(migrated.days[0]).toBe('2026-03-02');
    expect(currentStreak(migrated, '2026-03-13')).toBe(2);
  });

  it('drops an abandoned session', () => {
    const raw = JSON.stringify(startSession(20, 0));
    expect(parseSession(raw, 60_000)).not.toBeNull();
    expect(parseSession(raw, 3 * 60 * 60_000)).toBeNull();
  });
});
