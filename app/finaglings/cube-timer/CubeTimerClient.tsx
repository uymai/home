'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GroupForm, PuzzleForm } from './LibraryForms';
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
  loadTarget,
  matchesTarget,
  resolveTarget,
  saveLibrary,
  saveTarget,
  upsert,
  type Library,
  type Solve,
  type Split,
  type Target,
} from './storage';
import { averageOfLast, best, chartSeries, formatTime, formatWholeSeconds, mean, solvesFor, splitAverages, worst } from './stats';

type Phase = 'idle' | 'holding' | 'ready' | 'running';

/** How long space / the pad must be held before letting go starts the timer. */
const HOLD_MS = 300;

/** In a group run, taps closer together than this are treated as one accidental double tap. */
const MIN_SPLIT_MS = 300;

const SMALL_BUTTON = 'px-3 py-1.5 rounded-md border border-gray-300 dark:border-gray-600 disabled:opacity-40';

function Chart({ solves }: { solves: Solve[] }) {
  const data = useMemo(() => chartSeries(solves).slice(-50), [solves]);
  if (data.length < 2) {
    return <p className="text-sm text-gray-500">Record at least two solves to see a chart.</p>;
  }
  const W = 600;
  const H = 220;
  const pad = { l: 44, r: 12, t: 12, b: 24 };
  const maxMs = Math.max(...data.map((d) => d.ms));
  const minMs = Math.min(...data.map((d) => d.ms));
  const span = Math.max(maxMs - minMs, 1000);
  const lo = Math.max(0, minMs - span * 0.1);
  const hi = maxMs + span * 0.1;
  const x = (i: number) => pad.l + (i / (data.length - 1)) * (W - pad.l - pad.r);
  const y = (ms: number) => pad.t + (1 - (ms - lo) / (hi - lo)) * (H - pad.t - pad.b);
  const line = (pick: (d: (typeof data)[number]) => number) =>
    data.map((d, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(pick(d)).toFixed(1)}`).join(' ');
  const ticks = [0, 0.5, 1].map((t) => lo + (hi - lo) * t);

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="Solve times chart">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="currentColor" strokeOpacity={0.15} />
            <text x={pad.l - 6} y={y(t) + 4} textAnchor="end" fontSize={11} fill="currentColor" opacity={0.6}>
              {formatTime(t)}
            </text>
          </g>
        ))}
        <text x={pad.l} y={H - 6} fontSize={11} fill="currentColor" opacity={0.6}>#{data[0].index}</text>
        <text x={W - pad.r} y={H - 6} textAnchor="end" fontSize={11} fill="currentColor" opacity={0.6}>#{data[data.length - 1].index}</text>
        <path d={line((d) => d.ms)} fill="none" stroke="#94a3b8" strokeWidth={1.5} />
        {data.map((d, i) => (
          <circle key={d.index} cx={x(i)} cy={y(d.ms)} r={3} fill="#94a3b8" />
        ))}
        <path d={line((d) => d.runningAvg)} fill="none" stroke="#3b82f6" strokeWidth={2.5} />
        <path d={line((d) => d.bestSoFar)} fill="none" stroke="#22c55e" strokeWidth={2} strokeDasharray="5 4" />
      </svg>
      <div className="flex gap-4 text-xs mt-1 flex-wrap">
        <span><span className="inline-block w-3 h-0.5 bg-slate-400 align-middle mr-1" />Solve</span>
        <span><span className="inline-block w-3 h-0.5 bg-blue-500 align-middle mr-1" />Running average</span>
        <span><span className="inline-block w-3 h-0.5 bg-green-500 align-middle mr-1" />Best so far</span>
        {solves.length > 50 && <span className="text-gray-500">(last 50 solves)</span>}
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-gray-200 dark:border-gray-700 p-3 text-center">
      <div className="text-xs uppercase tracking-wide text-gray-500">{label}</div>
      <div className="text-xl font-mono font-semibold tabular-nums">{value}</div>
    </div>
  );
}

function Chip({ label, active, disabled, onClick }: { label: string; active: boolean; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={`px-3 py-2 rounded-full text-sm border transition-colors disabled:opacity-50 ${
        active
          ? 'bg-blue-600 border-blue-600 text-white font-semibold'
          : 'border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800'
      }`}
    >
      {label}
    </button>
  );
}

function AddChip({ label, disabled, onClick }: { label: string; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="px-3 py-2 rounded-full text-sm border border-dashed border-blue-500 text-blue-700 dark:text-blue-300 disabled:opacity-50"
    >
      + {label}
    </button>
  );
}

export default function CubeTimerClient() {
  const [allSolves, setSolves] = useState<Solve[]>([]);
  const [library, setLibrary] = useState<Library>(EMPTY_LIBRARY);
  const [target, setTarget] = useState<Target>({ kind: 'unsorted' });
  const [form, setForm] = useState<'add-cube' | 'add-group' | 'edit' | null>(null);
  const [includeSplits, setIncludeSplits] = useState(false);
  const [splits, setSplits] = useState<Split[]>([]);
  const splitsRef = useRef<Split[]>([]);
  const [phase, setPhase] = useState<Phase>('idle');
  const [displayMs, setDisplayMs] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const startRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is only available after mount
    setSolves(loadSolves());
    const lib = loadLibrary();
    setLibrary(lib);
    setTarget(loadTarget(lib));
  }, []);

  const group = target.kind === 'group' ? library.groups.find((g) => g.id === target.id) : undefined;
  const puzzleName = (id: string) => library.puzzles.find((p) => p.id === id)?.name ?? 'Deleted cube';

  const choose = (t: Target) => {
    setTarget(t);
    saveTarget(t);
    setDisplayMs(0);
    setSplits([]);
    setForm(null);
  };

  const saveItem = (next: Library, t: Target) => {
    setLibrary(saveLibrary(next));
    choose(t);
  };

  const deleteTarget = () => {
    if (target.kind === 'unsorted') return;
    const n = allSolves.filter((x) => matchesTarget(x, target)).length;
    const times = n ? ` and its ${n} time${n === 1 ? '' : 's'}` : '';
    const name = group?.name ?? puzzleName(target.id);
    if (!window.confirm(`Delete ${name}${times}? This cannot be undone.`)) return;
    if (n) setSolves(clearSolves(target));
    const next = {
      puzzles: library.puzzles.filter((p) => p.id !== target.id),
      groups: library.groups.filter((g) => g.id !== target.id),
    };
    saveItem(next, resolveTarget(null, next));
  };

  const start = useCallback(() => {
    startRef.current = performance.now();
    splitsRef.current = [];
    setSplits([]);
    setDisplayMs(0);
    setPhase('running');
    setMessage(null);
    const loop = () => {
      // Setting the same value is a no-op, so React only re-renders when the whole second changes.
      setDisplayMs(Math.floor((performance.now() - startRef.current) / 1000) * 1000);
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
  }, []);

  /** Handles a tap while running. Returns false when a group still has cubes left to solve. */
  const stop = useCallback((): boolean => {
    const elapsed = performance.now() - startRef.current;
    if (group) {
      const done = splitsRef.current;
      const splitMs = elapsed - done.reduce((sum, s) => sum + s.ms, 0);
      if (splitMs < MIN_SPLIT_MS) return false;
      splitsRef.current = [...done, { puzzleId: group.puzzleIds[done.length], ms: splitMs }];
      setSplits(splitsRef.current);
      if (splitsRef.current.length < group.puzzleIds.length) return false;
    }
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    // Full-precision time is recorded; only the display is truncated.
    setDisplayMs(elapsed);
    setPhase('idle');
    setSolves(
      group
        ? addGroupRun(group.id, splitsRef.current)
        : addSolve(elapsed, new Date(), target.kind === 'puzzle' ? target.id : undefined),
    );
    return true;
  }, [group, target]);

  const holdTimerRef = useRef<number | null>(null);
  const phaseRef = useRef<Phase>('idle');
  const setPhaseBoth = useCallback((p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  }, []);

  const clearHold = () => {
    if (holdTimerRef.current !== null) window.clearTimeout(holdTimerRef.current);
    holdTimerRef.current = null;
  };

  // Press: stops a running timer immediately, otherwise starts the hold.
  const press = useCallback(() => {
    const p = phaseRef.current;
    if (p === 'running') {
      if (stop()) phaseRef.current = 'idle';
      return;
    }
    if (p !== 'idle') return;
    setPhaseBoth('holding');
    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null;
      if (phaseRef.current === 'holding') setPhaseBoth('ready');
    }, HOLD_MS);
  }, [stop, setPhaseBoth]);

  // Release: starts the timer if held long enough, otherwise cancels.
  const release = useCallback(() => {
    clearHold();
    const p = phaseRef.current;
    if (p === 'ready') {
      phaseRef.current = 'running';
      start();
    } else if (p === 'holding') {
      setPhaseBoth('idle');
    }
  }, [start, setPhaseBoth]);

  /** Abandons a running timer without recording anything. */
  const discard = () => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    splitsRef.current = [];
    setSplits([]);
    setDisplayMs(0);
    setPhaseBoth('idle');
  };

  const cancelHold = useCallback(() => {
    clearHold();
    if (phaseRef.current === 'holding' || phaseRef.current === 'ready') setPhaseBoth('idle');
  }, [setPhaseBoth]);

  useEffect(() => {
    const isSpace = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return false;
      const tag = (e.target as HTMLElement | null)?.tagName;
      return !(tag === 'INPUT' || tag === 'BUTTON' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'SUMMARY');
    };
    const onDown = (e: KeyboardEvent) => {
      if (!isSpace(e)) return;
      e.preventDefault();
      if (!e.repeat) press();
    };
    const onUp = (e: KeyboardEvent) => {
      if (!isSpace(e)) return;
      e.preventDefault();
      release();
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', cancelHold);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', cancelHold);
    };
  }, [press, release, cancelHold]);

  useEffect(() => () => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    if (holdTimerRef.current !== null) window.clearTimeout(holdTimerRef.current);
  }, []);

  const solves = solvesFor(allSolves, target, includeSplits);
  const running = phase === 'running';
  const hasUnsorted = allSolves.some((s) => matchesTarget(s, { kind: 'unsorted' }));
  const hasSplits = target.kind === 'puzzle' && allSolves.some((s) => s.splits?.some((x) => x.puzzleId === target.id));
  const ownCount = allSolves.filter((s) => matchesTarget(s, target)).length;
  const targetName = group?.name ?? (target.kind === 'puzzle' ? puzzleName(target.id) : library.puzzles.length ? 'Unsorted' : 'Your times');
  const puzzle = target.kind === 'puzzle' ? library.puzzles.find((p) => p.id === target.id) : undefined;
  const groupAverages = group ? splitAverages(solves, group.puzzleIds) : [];

  const times = solves.map((s) => s.ms);
  const bestMs = best(solves);
  const stats: [string, number | null][] = [
    ['Best', bestMs],
    ['Average', mean(times)],
    ['Ao5', averageOfLast(solves, 5)],
    ['Ao12', averageOfLast(solves, 12)],
    ['Worst', worst(solves)],
  ];

  const onExport = (only?: Target) => {
    const blob = new Blob([exportJson(library, allSolves, only)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cube-timer-${only ? `${targetName.replace(/[^\w]+/g, '-')}-` : ''}${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const onImport = async (file: File | undefined) => {
    if (!file) return;
    try {
      const result = importJson(await file.text());
      setSolves(result.solves);
      setLibrary(result.library);
      if (target.kind === 'unsorted' && result.library.puzzles.length && !result.solves.some((x) => matchesTarget(x, target))) {
        choose(resolveTarget(null, result.library));
      }
      const { solves: s, puzzles: p, groups: g } = result.added;
      const count = (n: number, word: string) => `${n} new ${word}${n === 1 ? '' : 's'}`;
      setMessage(`Imported ${count(s, 'time')}, ${count(p, 'cube')} and ${count(g, 'group')}.`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Import failed.');
    }
    if (fileRef.current) fileRef.current.value = '';
  };

  const onClear = () => {
    if (window.confirm(`Delete all ${ownCount} times for ${targetName}? This cannot be undone.`)) setSolves(clearSolves(target));
  };

  const recent = [...solves].reverse();

  return (
    <div
      className="space-y-8"
      onClick={(e) => {
        // Drop focus after a mouse or touch click, so space goes to the timer and not the last button.
        const el = document.activeElement;
        if (e.detail > 0 && el instanceof HTMLButtonElement) el.blur();
      }}
    >
      <section className="space-y-3" aria-label="What to time">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs uppercase tracking-wide text-gray-500 w-14">Cubes</span>
          {library.puzzles.map((p) => (
            <Chip
              key={p.id}
              label={p.name}
              active={target.kind === 'puzzle' && target.id === p.id}
              disabled={phase !== 'idle'}
              onClick={() => choose({ kind: 'puzzle', id: p.id })}
            />
          ))}
          {(hasUnsorted || (target.kind === 'unsorted' && library.puzzles.length > 0)) && (
            <Chip label="Unsorted" active={target.kind === 'unsorted'} disabled={phase !== 'idle'} onClick={() => choose({ kind: 'unsorted' })} />
          )}
          <AddChip label="Add cube" disabled={phase !== 'idle'} onClick={() => setForm('add-cube')} />
        </div>
        {(library.groups.length > 0 || library.puzzles.length > 1) && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs uppercase tracking-wide text-gray-500 w-14">Groups</span>
            {library.groups.map((g) => (
              <Chip
                key={g.id}
                label={g.name}
                active={target.kind === 'group' && target.id === g.id}
                disabled={phase !== 'idle'}
                onClick={() => choose({ kind: 'group', id: g.id })}
              />
            ))}
            {library.puzzles.length > 1 && (
              <AddChip label="Add group" disabled={phase !== 'idle'} onClick={() => setForm('add-group')} />
            )}
          </div>
        )}
        {(puzzle || group) && form === null && (
          <button type="button" disabled={phase !== 'idle'} onClick={() => setForm('edit')} className="text-sm underline text-gray-600 dark:text-gray-400 disabled:opacity-50">
            Edit {targetName}
          </button>
        )}
        {library.puzzles.length === 0 && form === null && (
          <p className="text-sm text-gray-500">Add your cubes with any label you like, then switch between them here. With two or more you can make groups.</p>
        )}
        {phase === 'idle' && (form === 'add-cube' || (form === 'edit' && puzzle)) && (
          <PuzzleForm
            key={form === 'edit' ? puzzle?.id : 'new'}
            initial={form === 'edit' ? puzzle : undefined}
            inGroup={form === 'edit' && library.groups.some((g) => g.puzzleIds.includes(puzzle!.id))}
            onSave={(p) => saveItem({ ...library, puzzles: upsert(library.puzzles, p) }, { kind: 'puzzle', id: p.id })}
            onCancel={() => setForm(null)}
            onDelete={deleteTarget}
          />
        )}
        {phase === 'idle' && (form === 'add-group' || (form === 'edit' && group)) && (
          <GroupForm
            key={form === 'edit' ? group?.id : 'new'}
            initial={form === 'edit' ? group : undefined}
            puzzles={library.puzzles}
            cubesLocked={form === 'edit' && ownCount > 0}
            onSave={(g) => saveItem({ ...library, groups: upsert(library.groups, g) }, { kind: 'group', id: g.id })}
            onCancel={() => setForm(null)}
            onDelete={deleteTarget}
          />
        )}
      </section>

      <div
        role="button"
        aria-label={phase === 'running' ? 'Stop timer' : 'Hold, then release to start timer'}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          press();
        }}
        onPointerUp={release}
        onPointerCancel={cancelHold}
        onContextMenu={(e) => e.preventDefault()}
        className={`w-full rounded-2xl py-16 sm:py-20 text-center cursor-pointer select-none touch-none transition-colors [-webkit-touch-callout:none] ${
          phase === 'running'
            ? 'bg-blue-100 dark:bg-blue-950'
            : phase === 'ready'
              ? 'bg-green-200 dark:bg-green-900'
              : phase === 'holding'
                ? 'bg-red-200 dark:bg-red-950'
                : 'bg-gray-100 dark:bg-gray-900 hover:bg-gray-200 dark:hover:bg-gray-800'
        }`}
      >
        <div
          className={`text-6xl sm:text-7xl font-mono font-bold tabular-nums ${
            phase === 'ready' ? 'text-green-700 dark:text-green-300' : phase === 'holding' ? 'text-red-700 dark:text-red-300' : ''
          }`}
        >
          {phase === 'running' ? formatWholeSeconds(displayMs) : phase === 'idle' ? formatTime(displayMs) : formatTime(0)}
        </div>
        <div className="mt-3 text-sm text-gray-500">
          {phase === 'running'
            ? group && splits.length < group.puzzleIds.length - 1
              ? `Tap when ${puzzleName(group.puzzleIds[splits.length])} is done`
              : 'Tap or press space to stop'
            : phase === 'ready'
              ? 'Release to start'
              : phase === 'holding'
                ? 'Keep holding…'
                : 'Hold the pad or space, then release to start'}
        </div>
        {group && (
          <ol className="mt-4 flex flex-wrap justify-center gap-2 px-4 text-sm">
            {group.puzzleIds.map((id, i) => (
              <li
                key={i}
                className={`rounded-md px-2 py-1 ${running && i === splits.length ? 'bg-blue-600 text-white font-semibold' : 'bg-white/60 dark:bg-black/30'}`}
              >
                {puzzleName(id)}
                {splits[i] && <span className="font-mono tabular-nums ml-2">{formatTime(splits[i].ms)}</span>}
              </li>
            ))}
          </ol>
        )}
      </div>
      {running && (
        <div className="text-center">
          <button type="button" onClick={discard} className={`${SMALL_BUTTON} text-sm`}>Discard this one</button>
        </div>
      )}

      {target.kind === 'unsorted' && ownCount > 0 && library.puzzles.length > 0 && (
        <section className="rounded-lg border border-amber-300 dark:border-amber-800 p-3 text-sm flex flex-wrap items-center gap-2">
          <label htmlFor="move-all">These times aren&apos;t linked to a cube. Move all {ownCount} to</label>
          <select
            id="move-all"
            value=""
            onChange={(e) => {
              const id = e.target.value;
              setSolves(assignUnsorted(id));
              choose({ kind: 'puzzle', id });
            }}
            className="rounded-md border border-gray-300 dark:border-gray-600 bg-transparent px-2 py-1.5"
          >
            <option value="" disabled>Choose a cube</option>
            {library.puzzles.map((p) => <option key={p.id} value={p.id} className="text-black">{p.name}</option>)}
          </select>
        </section>
      )}

      <section>
        <div className="mb-3">
          <h2 className="text-lg font-bold">{targetName}</h2>
          {puzzle && (
            <p className="text-xs text-gray-500">{[puzzle.type !== puzzle.name && puzzle.type, puzzle.notes].filter(Boolean).join(' · ')}</p>
          )}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {stats.map(([label, v]) => (
            <Stat key={label} label={label} value={v === null ? '—' : formatTime(v)} />
          ))}
        </div>
        <p className="text-xs text-gray-500 mt-2">{solves.length} solve{solves.length === 1 ? '' : 's'} · Ao5/Ao12 drop the best and worst time.</p>
        {hasSplits && (
          <label className="flex items-center gap-2 text-sm mt-2">
            <input type="checkbox" checked={includeSplits} onChange={(e) => setIncludeSplits(e.target.checked)} />
            Include times from group runs
          </label>
        )}
        {group && solves.length > 0 && (
          <div className="mt-4">
            <h3 className="text-sm font-semibold mb-2">Average per cube</h3>
            <ul className="space-y-1.5 text-sm">
              {group.puzzleIds.map((id, i) => (
                <li key={i} className="flex items-center gap-3">
                  <span className="w-20 truncate">{puzzleName(id)}</span>
                  <span className="flex-1 h-2 rounded bg-gray-100 dark:bg-gray-800">
                    <span
                      className="block h-2 rounded bg-blue-500"
                      style={{ width: `${((groupAverages[i] ?? 0) / Math.max(1, ...groupAverages.map((v) => v ?? 0))) * 100}%` }}
                    />
                  </span>
                  <span className="font-mono tabular-nums w-20 text-right">{groupAverages[i] === null ? '—' : formatTime(groupAverages[i])}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section>
        <h2 className="text-lg font-bold mb-3">Progress</h2>
        <Chart solves={solves} />
      </section>

      <section>
        <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
          <h2 className="text-lg font-bold">Solves</h2>
          <div className="flex gap-2 flex-wrap text-sm">
            <button type="button" onClick={() => onExport()} className={SMALL_BUTTON}>Export all</button>
            <button type="button" onClick={() => onExport(target)} className={SMALL_BUTTON}>Export {group ? 'group' : 'these'}</button>
            <button type="button" onClick={() => fileRef.current?.click()} disabled={phase !== 'idle'} className={SMALL_BUTTON}>Import</button>
            <button type="button" onClick={onClear} disabled={!ownCount || phase !== 'idle'} className="px-3 py-1.5 rounded-md border border-red-300 text-red-600 dark:border-red-800 dark:text-red-400 disabled:opacity-40">Delete these</button>
            <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => onImport(e.target.files?.[0])} />
          </div>
        </div>
        {message && <p role="status" className="text-sm mb-3">{message}</p>}
        {recent.length === 0 ? (
          <p className="text-sm text-gray-500">No solves yet. Start the timer!</p>
        ) : (
          <ul className="divide-y divide-gray-200 dark:divide-gray-800 max-h-96 overflow-y-auto rounded-lg border border-gray-200 dark:border-gray-700">
            {recent.map((s, i) => (
              <li key={s.id} className="flex items-center gap-3 px-3 py-2">
                <span className="w-10 text-xs text-gray-500 tabular-nums">#{solves.length - i}</span>
                <span className={`font-mono tabular-nums text-lg ${s.ms === bestMs ? 'text-green-600 dark:text-green-400 font-semibold' : ''}`}>{formatTime(s.ms)}</span>
                <span className="text-xs text-gray-500 ml-auto">{new Date(s.at).toLocaleString()}</span>
                {/* Times borrowed from a group run are deleted from the group, not here. */}
                {!allSolves.some((x) => x.id === s.id) ? <span className="text-xs text-gray-500">group</span> : <button type="button" onClick={() => setSolves(deleteSolve(s.id))} aria-label={`Delete solve ${formatTime(s.ms)}`} className="px-2 py-1 text-sm text-red-600 dark:text-red-400 rounded hover:bg-red-50 dark:hover:bg-red-950">✕</button>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
