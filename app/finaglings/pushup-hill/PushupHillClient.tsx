'use client';

import { useEffect, useRef, useState } from 'react';
import { useHydrated } from '../../hooks/useHydrated';
import { useScreenWakeLock } from '../../hooks/useScreenWakeLock';
import {
  advance, buildHill, clampTarget, FIRST_TARGET, formatClock, GOAL, nextTarget, repsDone, Session, startSession, STEP,
  targetOf,
} from './engine';
import {
  addEntry, currentStreak, dayKey, dayMessage, DAYS_PER_WEEK, daysThisWeek, EMPTY_LOG, Entry, exportJson, importJson,
  isRestDay, loadLog, loadSession, Log, saveLog, saveSession,
} from './storage';

const PRIMARY =
  'w-full px-5 py-4 bg-orange-700 hover:bg-orange-800 text-white rounded-full text-lg font-semibold transition-colors';
const SECONDARY =
  'px-6 py-3 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-full font-semibold transition-colors';
const SMALL =
  'px-4 py-2 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-full text-sm font-medium transition-colors disabled:opacity-40';
const MUTED = 'text-sm text-gray-600 dark:text-gray-400';

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;

function beep(context: AudioContext | null) {
  navigator.vibrate?.(300);
  if (!context) return;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.frequency.value = 880;
  gain.gain.setValueAtTime(0.2, context.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.5);
  oscillator.connect(gain).connect(context.destination);
  oscillator.start();
  oscillator.stop(context.currentTime + 0.5);
}

/** The five sets as bars. `current` is highlighted and everything before it is filled in. */
function Hill({ sets, done = 0, current }: { sets: number[]; done?: number; current?: number }) {
  const peak = Math.max(...sets);
  return (
    <div className="flex items-end gap-2 h-36" role="img" aria-label={`Sets: ${sets.join(', ')}`}>
      {sets.map((reps, index) => (
        <div key={index} className="flex-1 h-full flex flex-col justify-end items-center gap-1">
          <span className={`tabular-nums ${index === current ? 'text-xl font-bold' : 'font-medium'}`}>{reps}</span>
          <div
            style={{ height: `${(reps / peak) * 75}%` }}
            className={`w-full rounded-t-lg transition-colors ${
              index < done
                ? 'bg-orange-600'
                : index === current
                  ? 'bg-orange-300 dark:bg-orange-800 ring-2 ring-orange-600'
                  : 'bg-orange-200 dark:bg-orange-950'
            }`}
          />
        </div>
      ))}
    </div>
  );
}

function Recent({ entries }: { entries: Entry[] }) {
  if (entries.length === 0) return null;
  return (
    <section className="space-y-2">
      <h2 className="font-semibold">Last {entries.length === 1 ? 'session' : `${entries.length} sessions`}</h2>
      <ul className="divide-y divide-gray-200 dark:divide-gray-800">
        {entries.map((entry, index) => (
          <li key={index} className="flex justify-between py-2">
            <span>
              {new Date(`${entry.day}T12:00:00`).toLocaleDateString(undefined, {
                weekday: 'short', month: 'short', day: 'numeric',
              })}
            </span>
            <span className="tabular-nums font-medium">
              {entry.done < entry.target ? `${entry.done} of ${entry.target}` : entry.done}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Renders empty on the server, then remounts (via `key`) with what the browser has saved. */
export default function PushupHillClient() {
  const hydrated = useHydrated();
  return <PushupHill key={String(hydrated)} restore={hydrated} />;
}

function PushupHill({ restore }: { restore: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  const [log, setLog] = useState<Log>(() => (restore ? loadLog() : EMPTY_LOG));
  const [session, setSession] = useState<Session | null>(() => (restore ? loadSession(now) : null));
  // What's typed in the target box; null means "use the suggestion".
  const [draft, setDraft] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const { stayOnEnabled, wakeLockSupported, toggleWakeLock } = useScreenWakeLock();
  const audioRef = useRef<AudioContext | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const lastTapRef = useRef(-Infinity);

  useEffect(() => {
    if (restore) saveSession(session);
  }, [restore, session]);

  useEffect(() => {
    const tick = () => {
      const time = Date.now();
      setNow(time);
      if (session?.endsAt && time >= session.endsAt) {
        beep(audioRef.current);
        setSession(advance(session, time));
      }
    };
    // Coming back to the tab also refreshes the date, so the streak is right the next morning.
    document.addEventListener('visibilitychange', tick);
    const timer = session?.endsAt ? setInterval(tick, 250) : undefined;
    return () => {
      document.removeEventListener('visibilitychange', tick);
      clearInterval(timer);
    };
  }, [session]);

  useEffect(() => () => void audioRef.current?.close(), []);

  const last = log.recent[0];
  const next = last ? nextTarget(last.target) : null;
  // Finished last time? Go up. Stopped early? Have another go at the same number.
  const suggested = !last ? FIRST_TARGET : last.done < last.target ? last.target : (next ?? last.target);
  const target = draft === null ? suggested : clampTarget(Number(draft));
  const today = dayKey(new Date(now));
  const streak = currentStreak(log, today);
  const trained = daysThisWeek(log, today);

  function unlockAudio() {
    // Browsers only allow sound that starts from a tap.
    try {
      audioRef.current ??= new AudioContext();
      void audioRef.current.resume().catch(() => {});
    } catch { /* no sound, no problem */ }
  }

  function onExport() {
    const url = URL.createObjectURL(new Blob([exportJson(loadLog())], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `pushup-hill-${dayKey(new Date())}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function onImport(file: File | undefined) {
    if (!file) return;
    try {
      const json = await file.text();
      const before = loadLog();
      const merged = importJson(before, json);
      saveLog(merged);
      setLog(merged);
      setDraft(null);
      setMessage(`Imported. ${plural(merged.days.length - before.days.length, 'new day')} added.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Import failed.');
    }
    // Lets the same file be picked again.
    if (fileRef.current) fileRef.current.value = '';
  }

  function start() {
    setMessage('');
    unlockAudio();
    const time = Date.now();
    setNow(time);
    setSession(startSession(target, time));
  }

  function record(finished: Session, time: number) {
    // Re-read first, in case another tab saved something.
    const updated = addEntry(loadLog(), {
      day: dayKey(new Date(time)), target: targetOf(finished), done: repsDone(finished),
    });
    saveLog(updated);
    setLog(updated);
    setDraft(null);
  }

  function goOn(tapTime: number) {
    // A double tap on "Done" would otherwise skip the rest that follows it.
    if (!session || tapTime - lastTapRef.current < 400) return;
    lastTapRef.current = tapTime;
    unlockAudio();
    const time = Date.now();
    const following = advance(session, time);
    // Saved before the cool-down, so closing the page then doesn't lose the workout.
    if (following.phase === 'cooldown') record(following, time);
    setNow(time);
    setSession(following);
  }

  function stopEarly() {
    if (!session) return;
    if (session.setsDone === 0) {
      setSession(null);
      return;
    }
    record(session, Date.now());
    setSession({ ...session, phase: 'done', endsAt: null });
  }

  const statusBar = (
    <div className="flex items-center justify-between gap-4 min-h-10">
      <div>
        <p className="font-semibold">{streak > 0 ? `${streak}-week streak` : 'No streak yet'}</p>
        <p className={MUTED}>
          {trained > DAYS_PER_WEEK ? trained : `${trained} of ${DAYS_PER_WEEK}`} days this week
        </p>
      </div>
      {wakeLockSupported && (
        <button
          onClick={toggleWakeLock}
          aria-pressed={stayOnEnabled}
          className={`px-4 py-2 rounded-full text-sm font-medium transition-colors ${
            stayOnEnabled
              ? 'bg-green-700 text-white hover:bg-green-800'
              : 'bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700'
          }`}
        >
          {stayOnEnabled ? 'Screen stays on' : 'Keep screen on'}
        </button>
      )}
    </div>
  );

  if (!session) {
    const choices = last
      ? [
          { label: `Same as last time: ${last.target}`, value: last.target },
          ...(next ? [{ label: `Next up: ${next}`, value: next }] : []),
        ]
      : [];
    return (
      <div className="space-y-8">
        {statusBar}
        <section className="space-y-5">
          <p className="text-center text-lg font-semibold">{dayMessage(log, today)}</p>
          <label htmlFor="target" className="block text-center font-semibold">How many pushups today?</label>
          <div className="flex items-center justify-center gap-4">
            <button
              onClick={() => setDraft(String(clampTarget(target - STEP)))}
              aria-label={`${STEP} fewer`}
              className="w-14 h-14 rounded-full bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-2xl"
            >
              −
            </button>
            <input
              id="target"
              type="text"
              inputMode="numeric"
              value={draft ?? String(suggested)}
              onChange={(event) => setDraft(event.target.value.replace(/\D/g, '').slice(0, 3))}
              onFocus={(event) => event.target.select()}
              onBlur={() => setDraft((value) => (value ? String(target) : null))}
              className="w-32 text-center text-6xl font-bold tabular-nums bg-transparent rounded-lg"
            />
            <button
              onClick={() => setDraft(String(clampTarget(target + STEP)))}
              aria-label={`${STEP} more`}
              className="w-14 h-14 rounded-full bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-2xl"
            >
              +
            </button>
          </div>
          {choices.length > 0 && (
            <div className="flex flex-wrap justify-center gap-2">
              {choices.map((choice) => (
                <button
                  key={choice.value}
                  onClick={() => setDraft(String(choice.value))}
                  aria-pressed={target === choice.value}
                  className={`px-4 py-2.5 rounded-full text-sm font-medium transition-colors ${
                    target === choice.value
                      ? 'bg-orange-200 dark:bg-orange-900'
                      : 'bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700'
                  }`}
                >
                  {choice.label}
                </button>
              ))}
            </div>
          )}
          <Hill sets={buildHill(target)} />
          <button onClick={start} className={PRIMARY}>
            {isRestDay(log, today) || log.days.includes(today) ? 'Start warm-up anyway' : 'Start warm-up'}
          </button>
        </section>
        <Recent entries={log.recent} />
        <section className="space-y-2 text-center">
          <div className="flex justify-center gap-2">
            <button onClick={onExport} disabled={log.days.length === 0} className={SMALL}>Export</button>
            <button onClick={() => fileRef.current?.click()} className={SMALL}>Import</button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              aria-label="Import file"
              className="hidden"
              onChange={(event) => void onImport(event.target.files?.[0])}
            />
          </div>
          <p role="status" className={MUTED}>{message || 'Back up your history or move it to another device.'}</p>
        </section>
      </div>
    );
  }

  const { sets, phase, setsDone, endsAt } = session;
  const done = repsDone(session);

  if (phase === 'done') {
    return (
      <div className="space-y-8">
        {statusBar}
        <div className="text-center space-y-2">
          <h2 className="text-3xl font-bold">{plural(done, 'pushup')} done</h2>
          <p className={MUTED}>
            {done < targetOf(session)
              ? `You were going for ${targetOf(session)}. It'll be there next time.`
              : done >= GOAL
                ? `That's the whole ${GOAL}.`
                : `${GOAL - done} away from ${GOAL}.`}
          </p>
          <p className="font-semibold">{dayMessage(log, today)}</p>
        </div>
        <Hill sets={sets} done={setsDone} />
        <button onClick={() => setSession(null)} className={PRIMARY}>Finish</button>
        <Recent entries={log.recent} />
      </div>
    );
  }

  const title = {
    warmup: 'Warm up',
    set: `Set ${setsDone + 1} of ${sets.length}`,
    rest: 'Rest',
    cooldown: 'Cool down',
  }[phase];
  const hint = {
    warmup: `Get loose. First set is ${sets[0]}.`,
    set: sets[setsDone] === 1 ? 'pushup' : 'pushups',
    rest: `Next set is ${sets[setsDone]}.`,
    cooldown: `All ${done} done and saved. Stretch it out.`,
  }[phase];

  return (
    <div className="space-y-8">
      {statusBar}
      <div className="text-center space-y-2">
        <h2 className="text-xl font-semibold" aria-live="polite">{title}</h2>
        <div className="text-8xl font-bold tabular-nums" role={endsAt === null ? undefined : 'timer'}>
          {endsAt === null ? sets[setsDone] : formatClock(endsAt - now)}
        </div>
        <p className={MUTED}>{hint}</p>
      </div>
      <div className="h-16 flex items-center justify-center">
        {phase === 'set' ? (
          <button key="done" onClick={(event) => goOn(event.timeStamp)} className={PRIMARY}>Done</button>
        ) : (
          <button key="skip" onClick={(event) => goOn(event.timeStamp)} className={SECONDARY}>
            Skip {{ warmup: 'warm-up', rest: 'rest', cooldown: 'cool-down' }[phase]}
          </button>
        )}
      </div>
      <Hill sets={sets} done={setsDone} current={phase === 'cooldown' ? undefined : setsDone} />
      {phase !== 'cooldown' && (
        <div className="text-center">
          <button onClick={stopEarly} className={`${MUTED} py-2 px-4 hover:underline`}>
            {setsDone === 0 ? 'Cancel' : `Stop here and save ${done}`}
          </button>
        </div>
      )}
    </div>
  );
}
