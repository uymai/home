import type { Session } from './engine';

export type Entry = {
  /** Local calendar day, YYYY-MM-DD. */
  day: string;
  target: number;
  done: number;
};

export type Log = {
  /** Newest first, at most RECENT_LIMIT. */
  recent: Entry[];
  /** Kept separately because a streak outlives the last few entries. */
  streak: { count: number; lastDay: string } | null;
};

export const RECENT_LIMIT = 5;
export const EMPTY_LOG: Log = { recent: [], streak: null };

const LOG_KEY = 'pushup-hill-log-v1';
const SESSION_KEY = 'pushup-hill-session-v1';
const SESSION_MAX_AGE_MS = 2 * 60 * 60_000;

export function dayKey(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Whole calendar days from one day key to another, unaffected by daylight saving. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** The streak as of today. It survives until a whole day is missed. */
export function currentStreak(log: Log, today: string): number {
  return log.streak && daysBetween(log.streak.lastDay, today) <= 1 ? log.streak.count : 0;
}

export function addEntry(log: Log, entry: Entry): Log {
  const { streak } = log;
  const gap = streak ? daysBetween(streak.lastDay, entry.day) : Infinity;
  let next = { count: 1, lastDay: entry.day };
  // A gap of zero is a second session today; below zero, the traveller crossed a date line.
  if (streak && gap <= 0) next = streak;
  else if (streak && gap === 1) next = { count: streak.count + 1, lastDay: entry.day };
  return { recent: [entry, ...log.recent].slice(0, RECENT_LIMIT), streak: next };
}

const isDay = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));

function isEntry(value: unknown): value is Entry {
  if (!value || typeof value !== 'object') return false;
  const entry = value as Partial<Entry>;
  return isDay(entry.day) && Number.isFinite(entry.target) && Number.isFinite(entry.done);
}

export function parseLog(raw: string | null): Log {
  if (!raw) return EMPTY_LOG;
  try {
    const parsed = JSON.parse(raw) as Partial<Log> | null;
    const streak = parsed?.streak;
    return {
      recent: Array.isArray(parsed?.recent) ? parsed.recent.filter(isEntry).slice(0, RECENT_LIMIT) : [],
      streak: streak && isDay(streak.lastDay) && Number.isFinite(streak.count) ? streak : null,
    };
  } catch {
    return EMPTY_LOG;
  }
}

export function parseSession(raw: string | null, now: number): Session | null {
  if (!raw) return null;
  try {
    const session = JSON.parse(raw) as Session | null;
    return session && Array.isArray(session.sets) && now - session.startedAt < SESSION_MAX_AGE_MS ? session : null;
  } catch {
    return null;
  }
}

// Storage can be blocked or full; the workout carries on without it.
export function loadLog(): Log {
  try {
    return parseLog(localStorage.getItem(LOG_KEY));
  } catch {
    return EMPTY_LOG;
  }
}

export function saveLog(log: Log): void {
  try {
    localStorage.setItem(LOG_KEY, JSON.stringify(log));
  } catch { /* ignore */ }
}

/** The workout in progress lives in sessionStorage so a reload doesn't lose your place. */
export function loadSession(now: number): Session | null {
  try {
    return parseSession(sessionStorage.getItem(SESSION_KEY), now);
  } catch {
    return null;
  }
}

export function saveSession(session: Session | null): void {
  try {
    if (session && session.phase !== 'done') sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else sessionStorage.removeItem(SESSION_KEY);
  } catch { /* ignore */ }
}
