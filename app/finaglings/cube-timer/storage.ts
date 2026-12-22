export type Solve = {
  id: string;
  /** Elapsed time in milliseconds (full precision is kept even though it is not displayed). */
  ms: number;
  /** ISO timestamp of when the solve finished. */
  at: string;
  /** The cube this time is for. Missing on times recorded before cubes existed ("unsorted"). */
  puzzleId?: string;
  /** Set when this is a back-to-back run of a whole group; `ms` is then the total. */
  groupId?: string;
  /** Group runs only: the time spent on each cube, in the order solved. */
  splits?: Split[];
};

export type Split = { puzzleId: string; ms: number };

export type Puzzle = {
  id: string;
  name: string;
  /** e.g. "3x3" or "Pyraminx". */
  type: string;
  /** Free text: brand, model, colour... */
  notes?: string;
};

/** Cubes solved back to back, in `puzzleIds` order. */
export type Group = { id: string; name: string; puzzleIds: string[] };

export type Library = { puzzles: Puzzle[]; groups: Group[] };

/** What is being timed and charted. `unsorted` holds times that have no cube. */
export type Target = { kind: 'puzzle' | 'group'; id: string } | { kind: 'unsorted' };

const STORAGE_KEY = 'cube-timer-solves-v1';
const LIBRARY_KEY = 'cube-timer-library-v1';
const TARGET_KEY = 'cube-timer-target-v1';
const EXPORT_FORMAT = 'cube-timer-export';

// Fixed ids, so the starter cubes match up when moving an export between devices.
export const DEFAULT_LIBRARY: Library = {
  puzzles: ['2x2', '3x3', '4x4', '5x5', '6x6'].map((type) => ({ id: `cube-${type}`, name: type, type })),
  groups: [
    ['2x2', '4x4'],
    ['3x3', '6x6'],
    ['2x2', '3x3', '4x4', '6x6'],
  ].map((types) => ({
    id: `group-${types.join('-')}`,
    name: types.join(' + '),
    puzzleIds: types.map((t) => `cube-${t}`),
  })),
};

function hasLocalStorage(): boolean {
  return typeof globalThis.localStorage !== 'undefined';
}

function sortByDateAsc(solves: Solve[]): Solve[] {
  return [...solves].sort((a, b) => a.at.localeCompare(b.at));
}

export function isValidSolve(value: unknown): value is Solve {
  if (!value || typeof value !== 'object') return false;
  const s = value as Partial<Solve>;
  return (
    typeof s.id === 'string' &&
    typeof s.ms === 'number' &&
    Number.isFinite(s.ms) &&
    s.ms >= 0 &&
    typeof s.at === 'string' &&
    !Number.isNaN(Date.parse(s.at)) &&
    (s.puzzleId === undefined || typeof s.puzzleId === 'string') &&
    (s.groupId === undefined || (typeof s.groupId === 'string' && Array.isArray(s.splits) && s.splits.every(isValidSplit)))
  );
}

function isValidSplit(value: unknown): value is Split {
  const s = value as Partial<Split> | null;
  return !!s && typeof s.puzzleId === 'string' && typeof s.ms === 'number' && Number.isFinite(s.ms) && s.ms >= 0;
}

function isValidPuzzle(value: unknown): value is Puzzle {
  const p = value as Partial<Puzzle> | null;
  return (
    !!p &&
    typeof p.id === 'string' &&
    typeof p.name === 'string' &&
    typeof p.type === 'string' &&
    (p.notes === undefined || typeof p.notes === 'string')
  );
}

function isValidGroup(value: unknown): value is Group {
  const g = value as Partial<Group> | null;
  return (
    !!g &&
    typeof g.id === 'string' &&
    typeof g.name === 'string' &&
    Array.isArray(g.puzzleIds) &&
    g.puzzleIds.length > 0 &&
    g.puzzleIds.every((id) => typeof id === 'string')
  );
}

/** Every group must point at cubes that exist. */
function isValidLibrary(value: unknown): value is Library {
  const l = value as Partial<Library> | null;
  if (!l || !Array.isArray(l.puzzles) || !Array.isArray(l.groups)) return false;
  if (!l.puzzles.every(isValidPuzzle) || !l.groups.every(isValidGroup)) return false;
  const ids = new Set(l.puzzles.map((p) => p.id));
  return l.groups.every((g) => g.puzzleIds.every((id) => ids.has(id)));
}

function readJson(key: string): unknown {
  if (!hasLocalStorage()) return null;
  try {
    return JSON.parse(globalThis.localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  if (hasLocalStorage()) globalThis.localStorage.setItem(key, JSON.stringify(value));
}

export function loadLibrary(): Library {
  const stored = readJson(LIBRARY_KEY);
  return isValidLibrary(stored) ? stored : DEFAULT_LIBRARY;
}

export function saveLibrary(library: Library): Library {
  writeJson(LIBRARY_KEY, library);
  return library;
}

/** Adds the item, or replaces the one with the same id. */
export function upsert<T extends { id: string }>(items: T[], item: T): T[] {
  return items.some((i) => i.id === item.id) ? items.map((i) => (i.id === item.id ? item : i)) : [...items, item];
}

/** Falls back to the first cube when the target is gone. */
export function resolveTarget(target: unknown, library: Library): Target {
  const t = target as Partial<{ kind: string; id: string }> | null;
  if (t?.kind === 'puzzle' && library.puzzles.some((p) => p.id === t.id)) return { kind: 'puzzle', id: t.id! };
  if (t?.kind === 'group' && library.groups.some((g) => g.id === t.id)) return { kind: 'group', id: t.id! };
  if (t?.kind !== 'unsorted' && library.puzzles.length) return { kind: 'puzzle', id: library.puzzles[0].id };
  return { kind: 'unsorted' };
}

export function loadTarget(library: Library): Target {
  return resolveTarget(readJson(TARGET_KEY), library);
}

export function saveTarget(target: Target): void {
  writeJson(TARGET_KEY, target);
}

export function matchesTarget(solve: Solve, target: Target): boolean {
  if (target.kind === 'group') return solve.groupId === target.id;
  if (solve.groupId !== undefined) return false;
  return target.kind === 'puzzle' ? solve.puzzleId === target.id : solve.puzzleId === undefined;
}

function persist(solves: Solve[]): Solve[] {
  const sorted = sortByDateAsc(solves);
  if (hasLocalStorage()) {
    globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(sorted));
  }
  return sorted;
}

export function loadSolves(): Solve[] {
  if (!hasLocalStorage()) return [];
  const raw = globalThis.localStorage.getItem(STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? sortByDateAsc(parsed.filter(isValidSolve)) : [];
  } catch {
    return [];
  }
}

export function addSolve(ms: number, at: Date = new Date(), puzzleId?: string): Solve[] {
  const solve: Solve = { id: crypto.randomUUID(), ms, at: at.toISOString(), ...(puzzleId ? { puzzleId } : {}) };
  return persist([...loadSolves(), solve]);
}

/** Records one run through a group. The total is the sum of the splits. */
export function addGroupRun(groupId: string, splits: Split[], at: Date = new Date()): Solve[] {
  const ms = splits.reduce((sum, s) => sum + s.ms, 0);
  return persist([...loadSolves(), { id: crypto.randomUUID(), ms, at: at.toISOString(), groupId, splits }]);
}

export function deleteSolve(id: string): Solve[] {
  return persist(loadSolves().filter((s) => s.id !== id));
}

/** Deletes the times for one target, or every time when no target is given. */
export function clearSolves(target?: Target): Solve[] {
  return persist(target ? loadSolves().filter((s) => !matchesTarget(s, target)) : []);
}

/** Gives unsorted times a cube: just one of them, or all when no id is given. */
export function assignUnsorted(puzzleId: string, solveId?: string): Solve[] {
  return persist(
    loadSolves().map((s) =>
      matchesTarget(s, { kind: 'unsorted' }) && (!solveId || s.id === solveId) ? { ...s, puzzleId } : s,
    ),
  );
}

/** Exports everything, or just one target along with the cubes it needs. */
export function exportJson(library: Library, solves: Solve[], target?: Target): string {
  let { puzzles, groups } = library;
  let list = solves;
  if (target) {
    groups = target.kind === 'group' ? groups.filter((g) => g.id === target.id) : [];
    const needed = new Set(target.kind === 'puzzle' ? [target.id] : groups.flatMap((g) => g.puzzleIds));
    puzzles = puzzles.filter((p) => needed.has(p.id));
    list = solves.filter((s) => matchesTarget(s, target));
  }
  return JSON.stringify({ format: EXPORT_FORMAT, version: 2, puzzles, groups, solves: sortByDateAsc(list) }, null, 2);
}

export type ImportResult = {
  library: Library;
  solves: Solve[];
  added: { solves: number; puzzles: number; groups: number };
};

/**
 * Merges an export into what is stored. Anything already here (same id) is kept as is.
 * Version 1 files have no cubes, so their times come in unsorted.
 */
export function importJson(json: string): ImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error('That is not valid JSON.');
  }
  const notAnExport = new Error('That file does not look like a cube timer export.');
  const file = (Array.isArray(parsed) ? { solves: parsed } : parsed) as Partial<Library & { solves: Solve[] }> | null;
  const incoming = { puzzles: file?.puzzles ?? [], groups: file?.groups ?? [] };
  const list = file?.solves;
  if (!Array.isArray(list) || !list.every(isValidSolve) || !isValidLibrary(incoming)) throw notAnExport;

  const library = loadLibrary();
  const puzzleIds = new Set(library.puzzles.map((p) => p.id));
  const newPuzzles = incoming.puzzles.filter((p) => !puzzleIds.has(p.id));
  newPuzzles.forEach((p) => puzzleIds.add(p.id));

  // A group with the same id but different cubes is a different challenge, so its times stay
  // separate. The new id is derived from the cubes so importing the file twice changes nothing.
  const groupIds = new Map<string, string>(library.groups.map((g) => [g.id, g.id]));
  const newGroups: Group[] = [];
  for (const g of incoming.groups) {
    const mine = library.groups.find((x) => x.id === g.id);
    const same = !mine || mine.puzzleIds.join() === g.puzzleIds.join();
    const id = same ? g.id : `${g.id}~${g.puzzleIds.join('+')}`;
    groupIds.set(g.id, id);
    if (!library.groups.some((x) => x.id === id)) newGroups.push({ ...g, id });
  }

  const existing = loadSolves();
  const ids = new Set(existing.map((s) => s.id));
  const fresh = list
    .filter((s) => !ids.has(s.id))
    .map((s): Solve => {
      const base = { id: s.id, ms: s.ms, at: s.at };
      if (s.groupId !== undefined) {
        const groupId = groupIds.get(s.groupId);
        if (!groupId) throw notAnExport;
        return { ...base, groupId, splits: s.splits };
      }
      return s.puzzleId !== undefined && puzzleIds.has(s.puzzleId) ? { ...base, puzzleId: s.puzzleId } : base;
    });

  return {
    library: saveLibrary({ puzzles: [...library.puzzles, ...newPuzzles], groups: [...library.groups, ...newGroups] }),
    solves: persist([...existing, ...fresh]),
    added: { solves: fresh.length, puzzles: newPuzzles.length, groups: newGroups.length },
  };
}
