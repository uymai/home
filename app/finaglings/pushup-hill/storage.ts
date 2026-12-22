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
  /** Every day with pushups, once each. Kept separately because a streak outlives the last few entries. */
  days: string[];
};

export const RECENT_LIMIT = 5;
/** Days of pushups a week needs to count toward the streak. The rest are rest days. */
export const DAYS_PER_WEEK = 3;
export const EMPTY_LOG: Log = { recent: [], days: [] };

const EXPORT_FORMAT = 'pushup-hill';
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

function addDays(day: string, count: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + count * 86_400_000).toISOString().slice(0, 10);
}

/** The Monday of the week a day falls in. */
function weekStart(day: string): string {
  return addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
}

/** How many days of the Monday-to-Sunday week containing `day` had pushups. */
export function daysThisWeek(log: Log, day: string): number {
  const week = weekStart(day);
  return log.days.filter((trained) => weekStart(trained) === week).length;
}

/** Weeks in a row that hit the goal. This week counts once it gets there, and can't break the streak before it ends. */
export function currentStreak(log: Log, today: string): number {
  let week = weekStart(today);
  let count = 0;
  if (daysThisWeek(log, week) >= DAYS_PER_WEEK) count += 1;
  week = addDays(week, -7);
  while (daysThisWeek(log, week) >= DAYS_PER_WEEK) {
    count += 1;
    week = addDays(week, -7);
  }
  return count;
}

/**
 * Rest once the week's goal is met, and the day after a workout, unless resting would put the goal out of reach.
 */
export function isRestDay(log: Log, day: string): boolean {
  const needed = DAYS_PER_WEEK - daysThisWeek(log, day);
  if (needed <= 0) return true;
  const daysLeftAfter = daysBetween(day, addDays(weekStart(day), 6));
  return log.days.includes(addDays(day, -1)) && daysLeftAfter >= needed;
}

/** What to do today, in a sentence or two. */
export function dayMessage(log: Log, today: string): string {
  if (log.days.includes(today)) {
    return isRestDay(log, addDays(today, 1)) ? 'Done for today. Tomorrow is a rest day.' : 'Done for today. Go again tomorrow.';
  }
  if (!isRestDay(log, today)) return 'Pushup day.';
  return daysThisWeek(log, today) >= DAYS_PER_WEEK
    ? "Rest day. You've hit your goal for the week."
    : "Rest day. Recover today; it won't hurt your streak.";
}

export function addEntry(log: Log, entry: Entry): Log {
  return {
    recent: [entry, ...log.recent].slice(0, RECENT_LIMIT),
    days: log.days.includes(entry.day) ? log.days : [...log.days, entry.day],
  };
}

const isDay = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));

function isEntry(value: unknown): value is Entry {
  if (!value || typeof value !== 'object') return false;
  const entry = value as Partial<Entry>;
  return isDay(entry.day) && Number.isFinite(entry.target) && Number.isFinite(entry.done);
}

/** Logs used to hold a daily streak instead of the days themselves; the days follow from its length. */
function daysFromOldLog(streak: unknown, recent: Entry[]): string[] {
  const days = recent.map((entry) => entry.day);
  const old = streak as { count?: unknown; lastDay?: unknown } | null | undefined;
  if (old && isDay(old.lastDay) && typeof old.count === 'number') {
    for (let back = 0; back < Math.min(old.count, 3660); back += 1) days.push(addDays(old.lastDay, -back));
  }
  return days;
}

export function parseLog(raw: string | null): Log {
  if (!raw) return EMPTY_LOG;
  try {
    const parsed = JSON.parse(raw) as (Partial<Log> & { streak?: unknown }) | null;
    const recent = Array.isArray(parsed?.recent) ? parsed.recent.filter(isEntry).slice(0, RECENT_LIMIT) : [];
    const days = Array.isArray(parsed?.days) ? parsed.days.filter(isDay) : daysFromOldLog(parsed?.streak, recent);
    return { recent, days: [...new Set(days)].sort() };
  } catch {
    return EMPTY_LOG;
  }
}

export function exportJson(log: Log): string {
  return JSON.stringify({ format: EXPORT_FORMAT, version: 1, ...log }, null, 2);
}

/** Adds an exported log to this one. Importing the same file twice changes nothing. Throws if it isn't an export. */
export function importJson(log: Log, json: string): Log {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error('That is not valid JSON.');
  }
  const file = parsed as { format?: unknown; days?: unknown } | null;
  if (file?.format !== EXPORT_FORMAT || !Array.isArray(file.days)) {
    throw new Error('That file does not look like a Pushup Hill export.');
  }
  const incoming = parseLog(json);
  // Sessions have no id, so each one here cancels out one just like it in the file.
  const unmatched = [...log.recent];
  const added = incoming.recent.filter((entry) => {
    const match = unmatched.findIndex(
      (own) => own.day === entry.day && own.target === entry.target && own.done === entry.done,
    );
    if (match >= 0) unmatched.splice(match, 1);
    return match < 0;
  });
  return {
    recent: [...log.recent, ...added].sort((a, b) => b.day.localeCompare(a.day)).slice(0, RECENT_LIMIT),
    days: [...new Set([...log.days, ...incoming.days])].sort(),
  };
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
