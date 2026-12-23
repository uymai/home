import { beforeEach, describe, expect, it } from 'vitest';
import {
  addGroupRun,
  addSolve,
  assignUnsorted,
  EMPTY_LIBRARY,
  exportJson,
  importJson,
  loadLibrary,
  loadSolves,
  saveLibrary,
  type Library,
  type Target,
} from './storage';
import { mean, solvesFor, splitAverages } from './stats';

const LIBRARY: Library = {
  puzzles: [
    { id: 'gan', name: 'Blue GAN', type: '3x3', notes: 'magnetic, "fast" – 速い' },
    { id: 'old', name: "Old Rubik's", type: '3x3' },
    { id: 'tiny', name: 'Tiny', type: '2x2' },
  ],
  groups: [
    { id: 'warmup', name: 'Warm-up', puzzleIds: ['tiny', 'gan'] },
    { id: 'both', name: 'Both 3x3s', puzzleIds: ['gan', 'old'] },
  ],
};
const GAN: Target = { kind: 'puzzle', id: 'gan' };
const WARMUP: Target = { kind: 'group', id: 'warmup' };
const UNSORTED: Target = { kind: 'unsorted' };
const NOTHING_ADDED = { solves: 0, puzzles: 0, groups: 0 };

const day = (n: number) => new Date(Date.UTC(2026, 11, n));
const exportStored = (target?: Target) => exportJson(loadLibrary(), loadSolves(), target);
const snapshot = () => ({ library: loadLibrary(), solves: loadSolves() });

/** Swaps in empty storage, like opening the timer on another device. */
function newDevice() {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    },
    configurable: true,
  });
}

function recordTimes() {
  saveLibrary(LIBRARY);
  addSolve(40000, day(1));
  addSolve(30123.456, day(2), 'gan');
  addSolve(28000, day(3), 'gan');
  addSolve(55000, day(4), 'old');
  addGroupRun('warmup', [{ puzzleId: 'tiny', ms: 7000.5 }, { puzzleId: 'gan', ms: 31000 }], day(5));
  addGroupRun('warmup', [{ puzzleId: 'tiny', ms: 6000.5 }, { puzzleId: 'gan', ms: 29000 }], day(6));
}

beforeEach(() => {
  newDevice();
  recordTimes();
});

describe('export all, then import', () => {
  it('restores everything exactly on an empty device', () => {
    const before = snapshot();
    const json = exportStored();
    newDevice();
    expect(snapshot()).toEqual({ library: EMPTY_LIBRARY, solves: [] });

    const result = importJson(json);
    expect(result.added).toEqual({ solves: 6, puzzles: 3, groups: 2 });
    expect({ library: result.library, solves: result.solves }).toEqual(before);
    expect(snapshot()).toEqual(before); // saved, not just returned
    expect(exportStored()).toBe(json);
  });

  it('gives the same averages after the trip', () => {
    const json = exportStored();
    newDevice();
    const { solves } = importJson(json);
    expect(mean(solvesFor(solves, GAN).map((s) => s.ms))).toBeCloseTo(29061.728);
    expect(mean(solvesFor(solves, WARMUP).map((s) => s.ms))).toBe(36500.5);
    expect(splitAverages(solvesFor(solves, WARMUP), ['tiny', 'gan'])).toEqual([6500.5, 30000]);
  });

  it('changes nothing when imported back into the same device', () => {
    const before = snapshot();
    expect(importJson(exportStored()).added).toEqual(NOTHING_ADDED);
    expect(snapshot()).toEqual(before);
  });

  it('works with no times, or nothing at all', () => {
    newDevice();
    expect(importJson(exportStored()).added).toEqual(NOTHING_ADDED);
    saveLibrary(LIBRARY);
    const json = exportStored();
    newDevice();
    expect(importJson(json).library).toEqual(LIBRARY);
  });
});

describe('exporting one target', () => {
  it('exports a group with only its own cubes and times', () => {
    const json = exportStored(WARMUP);
    newDevice();
    const { library, solves } = importJson(json);
    expect(library.puzzles.map((p) => p.id)).toEqual(['gan', 'tiny']);
    expect(library.groups).toEqual([LIBRARY.groups[0]]);
    expect(solves.map((s) => s.groupId)).toEqual(['warmup', 'warmup']);
  });

  it('exports a group that has no times yet, so a setup can be shared', () => {
    const json = exportStored({ kind: 'group', id: 'both' });
    newDevice();
    expect(importJson(json).added).toEqual({ solves: 0, puzzles: 2, groups: 1 });
  });

  it('exports a cube without other cubes, groups or group runs', () => {
    const json = exportStored(GAN);
    newDevice();
    const { library, solves } = importJson(json);
    expect(library).toEqual({ puzzles: [LIBRARY.puzzles[0]], groups: [] });
    expect(solves.map((s) => s.ms)).toEqual([30123.456, 28000]);
  });

  it('exports unsorted times on their own', () => {
    const json = exportStored(UNSORTED);
    newDevice();
    const { library, solves } = importJson(json);
    expect(library).toEqual(EMPTY_LIBRARY);
    expect(solves.map((s) => s.ms)).toEqual([40000]);
  });
});

describe('merging into a device that already has data', () => {
  it('combines times from two devices in date order', () => {
    const json = exportStored();
    newDevice();
    saveLibrary({ puzzles: [{ id: 'mega', name: 'Mega', type: 'Megaminx' }], groups: [] });
    addSolve(200000, new Date(Date.UTC(2026, 11, 3, 12)), 'mega');
    const { library, solves } = importJson(json);
    expect(library.puzzles.map((p) => p.id)).toEqual(['mega', 'gan', 'old', 'tiny']);
    expect(solves).toHaveLength(7);
    expect(solves.map((s) => s.at)).toEqual(solves.map((s) => s.at).sort());
  });

  it('keeps labels edited since the export, and adds only the missing times', () => {
    const json = exportStored();
    newDevice();
    importJson(exportFrom(json, 3));
    saveLibrary({ ...loadLibrary(), puzzles: loadLibrary().puzzles.map((p) => ({ ...p, name: `My ${p.name}` })) });
    const { library, solves, added } = importJson(json);
    expect(added).toEqual({ solves: 3, puzzles: 0, groups: 0 });
    expect(solves).toHaveLength(6);
    expect(library.puzzles[0].name).toBe('My Blue GAN');
  });

  it('does not undo sorting when an older export is imported again', () => {
    const json = exportStored();
    assignUnsorted('old');
    expect(solvesFor(importJson(json).solves, UNSORTED)).toEqual([]);
  });

  it('keeps cubes that share a label apart', () => {
    const json = exportStored(GAN);
    newDevice();
    saveLibrary({ puzzles: [{ id: 'other', name: 'Blue GAN', type: '3x3' }], groups: [] });
    expect(importJson(json).library.puzzles.map((p) => p.id)).toEqual(['other', 'gan']);
  });

  it('counts a cube, group or time repeated inside the file once', () => {
    const file = JSON.parse(exportStored());
    newDevice();
    const twice = <T,>(list: T[]) => [...list, ...list];
    const json = JSON.stringify({ puzzles: twice(file.puzzles), groups: twice(file.groups), solves: twice(file.solves) });
    expect(importJson(json).added).toEqual({ solves: 6, puzzles: 3, groups: 2 });
    expect(loadSolves()).toHaveLength(6);
  });
});

/** The same export, cut down to its first `n` times. */
function exportFrom(json: string, n: number): string {
  const file = JSON.parse(json);
  return JSON.stringify({ ...file, solves: file.solves.slice(0, n) });
}

describe('older files', () => {
  const old = [{ id: 'v1', ms: 9000, at: '2026-01-01T00:00:00.000Z' }];
  it.each([
    ['a version 1 export', { format: 'cube-timer-export', version: 1, solves: old }],
    ['a bare list of times', old],
  ])('reads %s as unsorted times', (_, file) => {
    const { solves, added } = importJson(JSON.stringify(file));
    expect(added).toEqual({ solves: 1, puzzles: 0, groups: 0 });
    expect(solvesFor(solves, UNSORTED).map((s) => s.id)).toContain('v1');
  });
});

describe('bad files', () => {
  const at = '2026-01-01T00:00:00.000Z';
  const cube = { id: 'c', name: 'C', type: '2x2' };
  it.each([
    ['empty file', ''],
    ['cut-off JSON', '{"solves":[{"id":"a"'],
    ['null', 'null'],
    ['something else', '{"recipes":[]}'],
    ['negative time', JSON.stringify({ solves: [{ id: 'a', ms: -1, at }] })],
    ['bad date', JSON.stringify({ solves: [{ id: 'a', ms: 1, at: 'yesterday' }] })],
    ['cube with no label', JSON.stringify({ solves: [], puzzles: [{ id: 'c', type: '2x2' }] })],
    ['group with a missing cube', JSON.stringify({ solves: [], puzzles: [cube], groups: [{ id: 'g', name: 'G', puzzleIds: ['c', 'x'] }] })],
    ['run of a missing group', JSON.stringify({ solves: [{ id: 'a', ms: 1, at, groupId: 'x', splits: [] }], puzzles: [cube] })],
    ['run without splits', JSON.stringify({ solves: [{ id: 'a', ms: 1, at, groupId: 'warmup' }] })],
  ])('rejects %s and leaves saved data alone', (_, json) => {
    const before = snapshot();
    expect(() => importJson(json)).toThrow(/valid JSON|cube timer export/);
    expect(snapshot()).toEqual(before);
  });

  it('keeps a time as unsorted when its cube is not in the file', () => {
    newDevice();
    const { solves } = importJson(JSON.stringify({ solves: [{ id: 'a', ms: 1, at, puzzleId: 'gone' }] }));
    expect(solvesFor(solves, UNSORTED)).toHaveLength(1);
  });
});
