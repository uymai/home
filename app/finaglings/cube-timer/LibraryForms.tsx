'use client';

import { useState, type FormEvent } from 'react';
import type { Group, Puzzle } from './storage';

const TYPES = ['2x2', '3x3', '4x4', '5x5', '6x6', '7x7', 'Pyraminx', 'Megaminx', 'Skewb', 'Square-1', 'Other'];
const INPUT = 'mt-1 w-full rounded-md border border-gray-300 dark:border-gray-600 bg-transparent px-3 py-2 text-base';
const BUTTON = 'px-3 py-2 rounded-md border border-gray-300 dark:border-gray-600 disabled:opacity-40';
const PRIMARY = 'px-3 py-2 rounded-md bg-blue-600 text-white font-semibold disabled:opacity-40';
const DELETE = 'px-3 py-2 ml-auto text-red-600 dark:text-red-400 disabled:opacity-40';
const FORM = 'rounded-lg border border-gray-200 dark:border-gray-700 p-4 space-y-3 text-sm';

type FormProps<T> = {
  /** The item being edited, or undefined to add a new one. */
  initial?: T;
  onSave: (item: T) => void;
  onCancel: () => void;
  onDelete: () => void;
};

export function PuzzleForm({ initial, inGroup, onSave, onCancel, onDelete }: FormProps<Puzzle> & { inGroup: boolean }) {
  const [name, setName] = useState(initial?.name ?? '');
  const [type, setType] = useState(initial?.type ?? '3x3');
  const [notes, setNotes] = useState(initial?.notes ?? '');

  const save = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = notes.trim();
    onSave({
      id: initial?.id ?? crypto.randomUUID(),
      name: name.trim() || type,
      type,
      ...(trimmed ? { notes: trimmed } : {}),
    });
  };

  return (
    <form onSubmit={save} className={FORM} aria-label={initial ? 'Edit cube' : 'Add a cube'}>
      <label className="block">Label
        <input autoFocus className={INPUT} value={name} placeholder={type} maxLength={40} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="block">Type
        <select className={INPUT} value={type} onChange={(e) => setType(e.target.value)}>
          {[...new Set([...TYPES, type])].map((t) => <option key={t} className="text-black">{t}</option>)}
        </select>
      </label>
      <label className="block">Notes (optional)
        <input className={INPUT} value={notes} placeholder="Brand, model, colour" maxLength={120} onChange={(e) => setNotes(e.target.value)} />
      </label>
      <div className="flex gap-2">
        <button type="submit" className={PRIMARY}>{initial ? 'Save' : 'Add cube'}</button>
        <button type="button" className={BUTTON} onClick={onCancel}>Cancel</button>
        {initial && <button type="button" className={DELETE} disabled={inGroup} onClick={onDelete}>Delete cube</button>}
      </div>
      {initial && inGroup && <p className="text-xs text-gray-500">To delete this cube, delete the groups that use it first.</p>}
    </form>
  );
}

type GroupFormProps = FormProps<Group> & {
  puzzles: Puzzle[];
  /** Changing the cubes in a group that has times would mix different challenges in one average. */
  cubesLocked: boolean;
};

export function GroupForm({ initial, puzzles, cubesLocked, onSave, onCancel, onDelete }: GroupFormProps) {
  const [name, setName] = useState(initial?.name ?? '');
  const [ids, setIds] = useState(initial?.puzzleIds ?? []);
  const autoName = ids.map((id) => puzzles.find((p) => p.id === id)?.name ?? '?').join(' + ');

  const save = (e: FormEvent) => {
    e.preventDefault();
    if (ids.length < 2) return;
    onSave({ id: initial?.id ?? crypto.randomUUID(), name: name.trim() || autoName, puzzleIds: ids });
  };

  return (
    <form onSubmit={save} className={FORM} aria-label={initial ? 'Edit group' : 'Add a group'}>
      <fieldset disabled={cubesLocked}>
        <legend>
          {cubesLocked
            ? 'This group has times, so its cubes can’t change. Make a new group for a different mix.'
            : 'Tap two or more cubes in the order you solve them'}
        </legend>
        <div className="flex flex-wrap gap-2 mt-2">
          {puzzles.map((p) => {
            const at = ids.indexOf(p.id);
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={at >= 0}
                className={`px-3 py-2 rounded-full border disabled:opacity-50 ${at >= 0 ? 'bg-blue-600 border-blue-600 text-white' : 'border-gray-300 dark:border-gray-600'}`}
                onClick={() => setIds(at >= 0 ? ids.filter((id) => id !== p.id) : [...ids, p.id])}
              >
                {at >= 0 ? `${at + 1}. ` : ''}{p.name}
              </button>
            );
          })}
        </div>
      </fieldset>
      <label className="block">Label
        <input className={INPUT} value={name} placeholder={autoName} maxLength={60} onChange={(e) => setName(e.target.value)} />
      </label>
      <div className="flex gap-2">
        <button type="submit" className={PRIMARY} disabled={ids.length < 2}>{initial ? 'Save' : 'Add group'}</button>
        <button type="button" className={BUTTON} onClick={onCancel}>Cancel</button>
        {initial && <button type="button" className={DELETE} onClick={onDelete}>Delete group</button>}
      </div>
    </form>
  );
}
