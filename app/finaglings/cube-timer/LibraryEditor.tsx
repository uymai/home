'use client';

import { useState, type FormEvent } from 'react';
import { matchesTarget, upsert, type Group, type Library, type Puzzle, type Solve, type Target } from './storage';

const TYPES = ['2x2', '3x3', '4x4', '5x5', '6x6', '7x7', 'Pyraminx', 'Megaminx', 'Skewb', 'Square-1', 'Other'];
const INPUT = 'w-full rounded-md border border-gray-300 dark:border-gray-600 bg-transparent px-3 py-2';
const BUTTON = 'px-3 py-1.5 rounded-md border border-gray-300 dark:border-gray-600 disabled:opacity-40';
const DELETE = 'px-2 py-1.5 text-red-600 dark:text-red-400 disabled:opacity-40';

type Props = {
  library: Library;
  solves: Solve[];
  onChange: (library: Library) => void;
  onClearTimes: (target: Target) => void;
};

const newPuzzle = (): Puzzle => ({ id: '', name: '', type: '3x3', notes: '' });
const newGroup = (): Group => ({ id: '', name: '', puzzleIds: [] });

export default function LibraryEditor({ library, solves, onChange, onClearTimes }: Props) {
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
  const [group, setGroup] = useState<Group | null>(null);

  const nameOf = (id: string) => library.puzzles.find((p) => p.id === id)?.name ?? 'Deleted cube';
  const countFor = (t: Target) => solves.filter((s) => matchesTarget(s, t)).length;
  // Changing the cubes in a group would mix times for different challenges in one average.
  const cubesLocked = !!group?.id && countFor({ kind: 'group', id: group.id }) > 0;

  const confirmDelete = (name: string, target: Target): boolean => {
    const n = countFor(target);
    const times = n ? ` and its ${n} time${n === 1 ? '' : 's'}` : '';
    if (!window.confirm(`Delete ${name}${times}? This cannot be undone.`)) return false;
    if (n) onClearTimes(target);
    return true;
  };

  const savePuzzle = (e: FormEvent) => {
    e.preventDefault();
    if (!puzzle) return;
    const notes = puzzle.notes?.trim();
    const saved: Puzzle = {
      id: puzzle.id || crypto.randomUUID(),
      name: puzzle.name.trim() || puzzle.type,
      type: puzzle.type,
      ...(notes ? { notes } : {}),
    };
    onChange({ ...library, puzzles: upsert(library.puzzles, saved) });
    setPuzzle(null);
  };

  const saveGroup = (e: FormEvent) => {
    e.preventDefault();
    if (!group || group.puzzleIds.length < 2) return;
    const saved: Group = {
      id: group.id || crypto.randomUUID(),
      name: group.name.trim() || group.puzzleIds.map(nameOf).join(' + '),
      puzzleIds: group.puzzleIds,
    };
    onChange({ ...library, groups: upsert(library.groups, saved) });
    setGroup(null);
  };

  return (
    <details className="rounded-lg border border-gray-200 dark:border-gray-700 p-4">
      <summary className="font-bold cursor-pointer">Edit cubes and groups</summary>
      <div className="mt-4 space-y-8 text-sm">
        <section>
          <h3 className="font-semibold mb-2">Cubes</h3>
          <ul className="divide-y divide-gray-200 dark:divide-gray-800">
            {library.puzzles.map((p) => {
              const inGroup = library.groups.some((g) => g.puzzleIds.includes(p.id));
              const details = [p.type !== p.name && p.type, p.notes, inGroup && 'in a group'].filter(Boolean).join(' · ');
              return (
                <li key={p.id} className="flex items-center gap-2 py-2">
                  <span className="flex-1 min-w-0">
                    <span className="block font-medium truncate">{p.name}</span>
                    {details && <span className="block text-xs text-gray-500 truncate">{details}</span>}
                  </span>
                  <button type="button" className={BUTTON} aria-label={`Edit ${p.name}`} onClick={() => setPuzzle(p)}>Edit</button>
                  <button
                    type="button"
                    className={DELETE}
                    disabled={inGroup}
                    title={inGroup ? 'Delete its groups first' : undefined}
                    aria-label={`Delete ${p.name}`}
                    onClick={() => {
                      if (!confirmDelete(p.name, { kind: 'puzzle', id: p.id })) return;
                      if (puzzle?.id === p.id) setPuzzle(null);
                      if (group) setGroup({ ...group, puzzleIds: group.puzzleIds.filter((id) => id !== p.id) });
                      onChange({ ...library, puzzles: library.puzzles.filter((x) => x.id !== p.id) });
                    }}
                  >
                    Delete
                  </button>
                </li>
              );
            })}
          </ul>
          {puzzle ? (
            <form onSubmit={savePuzzle} className="mt-3 space-y-3">
              <label className="block">Type
                <select className={INPUT} value={puzzle.type} onChange={(e) => setPuzzle({ ...puzzle, type: e.target.value })}>
                  {[...new Set([...TYPES, puzzle.type])].map((t) => <option key={t} className="text-black">{t}</option>)}
                </select>
              </label>
              <label className="block">Name
                <input className={INPUT} value={puzzle.name} placeholder={puzzle.type} maxLength={40} onChange={(e) => setPuzzle({ ...puzzle, name: e.target.value })} />
              </label>
              <label className="block">Notes
                <input className={INPUT} value={puzzle.notes ?? ''} placeholder="Brand, model, colour" maxLength={120} onChange={(e) => setPuzzle({ ...puzzle, notes: e.target.value })} />
              </label>
              <div className="flex gap-2">
                <button type="submit" className={BUTTON}>Save cube</button>
                <button type="button" className={BUTTON} onClick={() => setPuzzle(null)}>Cancel</button>
              </div>
            </form>
          ) : (
            <button type="button" className={`${BUTTON} mt-3`} onClick={() => setPuzzle(newPuzzle())}>Add a cube</button>
          )}
        </section>

        <section>
          <h3 className="font-semibold mb-2">Groups</h3>
          <ul className="divide-y divide-gray-200 dark:divide-gray-800">
            {library.groups.map((g) => (
              <li key={g.id} className="flex items-center gap-2 py-2">
                <span className="flex-1 min-w-0">
                  <span className="block font-medium truncate">{g.name}</span>
                  <span className="block text-xs text-gray-500 truncate">{g.puzzleIds.map(nameOf).join(' → ')}</span>
                </span>
                <button type="button" className={BUTTON} aria-label={`Edit ${g.name}`} onClick={() => setGroup(g)}>Edit</button>
                <button
                  type="button"
                  className={DELETE}
                  aria-label={`Delete ${g.name}`}
                  onClick={() => {
                    if (!confirmDelete(g.name, { kind: 'group', id: g.id })) return;
                    if (group?.id === g.id) setGroup(null);
                    onChange({ ...library, groups: library.groups.filter((x) => x.id !== g.id) });
                  }}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
          {group ? (
            <form onSubmit={saveGroup} className="mt-3 space-y-3">
              <fieldset disabled={cubesLocked}>
                <legend>{cubesLocked ? 'This group has times, so its cubes are fixed. Make a new group to change them.' : 'Tap cubes in the order you solve them'}</legend>
                <div className="flex flex-wrap gap-2 mt-2">
                  {library.puzzles.map((p) => {
                    const at = group.puzzleIds.indexOf(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        aria-pressed={at >= 0}
                        className={`px-3 py-2 rounded-full border disabled:opacity-50 ${at >= 0 ? 'bg-blue-600 border-blue-600 text-white' : 'border-gray-300 dark:border-gray-600'}`}
                        onClick={() =>
                          setGroup({ ...group, puzzleIds: at >= 0 ? group.puzzleIds.filter((id) => id !== p.id) : [...group.puzzleIds, p.id] })
                        }
                      >
                        {at >= 0 ? `${at + 1}. ` : ''}{p.name}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
              <label className="block">Name
                <input className={INPUT} value={group.name} placeholder={group.puzzleIds.map(nameOf).join(' + ')} maxLength={60} onChange={(e) => setGroup({ ...group, name: e.target.value })} />
              </label>
              <div className="flex gap-2">
                <button type="submit" className={BUTTON} disabled={group.puzzleIds.length < 2}>Save group</button>
                <button type="button" className={BUTTON} onClick={() => setGroup(null)}>Cancel</button>
              </div>
            </form>
          ) : (
            <button type="button" className={`${BUTTON} mt-3`} onClick={() => setGroup(newGroup())}>Add a group</button>
          )}
        </section>
      </div>
    </details>
  );
}
