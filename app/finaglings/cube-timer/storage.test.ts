import { beforeEach, describe, expect, it } from 'vitest';
import {
  addGroupRun,
  addSolve,
  assignUnsorted,
  clearSolves,
  deleteSolve,
  EMPTY_LIBRARY,
  exportJson,
  importJson,
  loadLibrary,
  loadSolves,
  resolveTarget,
  saveLibrary,
  type Library,
  type Target,
} from './storage';
import { averageOfLast, best, chartSeries, formatTime, mean, solvesFor, splitAverages } from './stats';

beforeEach(() => {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    },
    configurable: true,
  });
});

describe('formatTime', () => {
  it('truncates to two decimals, never three', () => {
    expect(formatTime(12345)).toBe('12.34');
    expect(formatTime(12999)).toBe('12.99');
    expect(formatTime(5)).toBe('0.00');
  });
  it('shows minutes past 60 seconds', () => {
    expect(formatTime(61230)).toBe('1:01.23');
  });
});

describe('stats', () => {
  const solves = [10000, 12000, 8000, 9000, 15000].map((ms, i) => ({
    id: String(i),
    ms,
    at: new Date(2026, 0, i + 1).toISOString(),
  }));
  it('computes best and mean', () => {
    expect(best(solves)).toBe(8000);
    expect(mean(solves.map((s) => s.ms))).toBe(10800);
    expect(best([])).toBeNull();
  });
  it('computes ao5 dropping best and worst', () => {
    expect(averageOfLast(solves, 5)).toBe(10333.333333333334);
    expect(averageOfLast(solves, 12)).toBeNull();
  });
  it('builds chart series', () => {
    const series = chartSeries(solves);
    expect(series[2]).toMatchObject({ index: 3, ms: 8000, bestSoFar: 8000 });
    expect(series[1].runningAvg).toBe(11000);
  });
});

describe('storage', () => {
  it('adds, keeps full ms precision, and deletes', () => {
    addSolve(12345.6, new Date('2026-01-01'));
    const all = addSolve(9000, new Date('2026-01-02'));
    expect(all.map((s) => s.ms)).toEqual([12345.6, 9000]);
    expect(deleteSolve(all[0].id).map((s) => s.ms)).toEqual([9000]);
    expect(clearSolves()).toEqual([]);
    expect(loadSolves()).toEqual([]);
  });
  it('round-trips export/import without duplicating', () => {
    const solves = addSolve(10000);
    const json = exportJson(loadLibrary(), solves);
    expect(importJson(json).added.solves).toBe(0);
    clearSolves();
    const result = importJson(json);
    expect(result.added.solves).toBe(1);
    expect(result.solves[0].ms).toBe(10000);
  });
  it('rejects bad imports', () => {
    expect(() => importJson('nope')).toThrow('valid JSON');
    expect(() => importJson('{"solves":[{"x":1}]}')).toThrow('cube timer export');
  });
});

describe('cubes and groups', () => {
  const LIBRARY: Library = {
    puzzles: ['2x2', '3x3', '4x4', '5x5'].map((type) => ({ id: `cube-${type}`, name: type, type })),
    groups: [{ id: 'group-2x2-4x4', name: 'Small pair', puzzleIds: ['cube-2x2', 'cube-4x4'] }],
  };
  beforeEach(() => void saveLibrary(LIBRARY));

  it('starts with no cubes, timing into unsorted', () => {
    globalThis.localStorage.removeItem('cube-timer-library-v1');
    expect(loadLibrary()).toEqual(EMPTY_LIBRARY);
    expect(resolveTarget(null, EMPTY_LIBRARY)).toEqual({ kind: 'unsorted' });
  });

  const two: Target = { kind: 'puzzle', id: 'cube-2x2' };
  const pair: Target = { kind: 'group', id: 'group-2x2-4x4' };
  const run = (a: number, b: number) =>
    addGroupRun('group-2x2-4x4', [{ puzzleId: 'cube-2x2', ms: a }, { puzzleId: 'cube-4x4', ms: b }]);

  it('keeps cube, group and unsorted times apart', () => {
    addSolve(20000);
    addSolve(5000, new Date(), 'cube-2x2');
    run(6000, 60000);
    const all = run(8000, 70000);
    expect(solvesFor(all, two).map((s) => s.ms)).toEqual([5000]);
    expect(solvesFor(all, two, true).map((s) => s.ms).sort()).toEqual([5000, 6000, 8000]);
    expect(solvesFor(all, pair).map((s) => s.ms).sort()).toEqual([66000, 78000]);
    expect(solvesFor(all, { kind: 'unsorted' }).map((s) => s.ms)).toEqual([20000]);
    expect(splitAverages(solvesFor(all, pair), ['cube-2x2', 'cube-4x4'])).toEqual([7000, 65000]);
    expect(clearSolves(pair)).toHaveLength(2);
  });

  it('sorts old times into a cube', () => {
    addSolve(20000);
    const all = addSolve(21000);
    expect(solvesFor(assignUnsorted('cube-3x3', all[0].id), { kind: 'unsorted' })).toHaveLength(1);
    expect(solvesFor(assignUnsorted('cube-3x3'), { kind: 'puzzle', id: 'cube-3x3' })).toHaveLength(2);
  });

  it('exports a single group with its cubes and restores it on an empty device', () => {
    addSolve(5000, new Date(), 'cube-2x2');
    const json = exportJson(loadLibrary(), run(6000, 60000), pair);
    clearSolves();
    saveLibrary({ puzzles: [], groups: [] });
    const result = importJson(json);
    expect(result.added).toEqual({ solves: 1, puzzles: 2, groups: 1 });
    expect(result.solves[0].splits).toHaveLength(2);
    expect(importJson(json).added).toEqual({ solves: 0, puzzles: 0, groups: 0 });
  });

  it('keeps a same-id group with different cubes separate, even when imported twice', () => {
    const json = exportJson(loadLibrary(), run(6000, 60000), pair);
    clearSolves();
    saveLibrary({
      ...LIBRARY,
      groups: [{ id: 'group-2x2-4x4', name: 'Changed', puzzleIds: ['cube-2x2', 'cube-5x5'] }],
    });
    const result = importJson(json);
    expect(result.library.groups).toHaveLength(2);
    expect(solvesFor(result.solves, pair)).toHaveLength(0);
    expect(importJson(json).library.groups).toHaveLength(2);
  });

  it('imports version 1 files as unsorted times', () => {
    const { solves } = importJson('{"version":1,"solves":[{"id":"a","ms":9000,"at":"2026-01-01T00:00:00.000Z"}]}');
    expect(solvesFor(solves, { kind: 'unsorted' })).toHaveLength(1);
  });

  it('rejects groups that point at missing cubes, without saving anything', () => {
    expect(() => importJson('{"solves":[],"puzzles":[],"groups":[{"id":"g","name":"g","puzzleIds":["x"]}]}')).toThrow(
      'cube timer export',
    );
    expect(loadLibrary()).toEqual(LIBRARY);
  });

  it('falls back to the first cube when the target is gone', () => {
    expect(resolveTarget({ kind: 'group', id: 'gone' }, LIBRARY)).toEqual(two);
  });
});
