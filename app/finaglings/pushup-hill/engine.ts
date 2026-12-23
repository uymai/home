export const GOAL = 100;
export const STEP = 2;
export const FIRST_TARGET = 20;
export const MIN_TARGET = 5;
export const MAX_TARGET = 500;

export const WARMUP_MS = 5 * 60_000;
export const REST_MS = 60_000;
export const COOLDOWN_MS = 5 * 60_000;

export type Phase = 'warmup' | 'set' | 'rest' | 'cooldown' | 'done';

export type Session = {
  sets: number[];
  phase: Phase;
  /** Sets finished so far, which is also the index of the current (or next) set. */
  setsDone: number;
  /** When the running timer ends (epoch ms), or null when the phase has no timer. */
  endsAt: number | null;
  startedAt: number;
};

export function clampTarget(value: number): number {
  if (!Number.isFinite(value)) return MIN_TARGET;
  return Math.min(MAX_TARGET, Math.max(MIN_TARGET, Math.round(value)));
}

/**
 * Splits a total into five symmetric sets, a-b-c-b-a with a <= b <= c, in roughly the proportions
 * of 8-10-12-10-8. The top flattens when the numbers call for it (46 is 8-10-10-10-8).
 */
export function buildHill(total: number): number[] {
  let a = Math.round(total / 6);
  let b = Math.round((total * 5) / 24);
  let c = total - 2 * (a + b);
  while (c < b || b < a) {
    if (b > a) b -= 1;
    else a -= 1;
    c = total - 2 * (a + b);
  }
  return [a, b, c, b, a];
}

/** The next step up toward the goal, or null once it has been reached. */
export function nextTarget(last: number): number | null {
  return last >= GOAL ? null : Math.min(GOAL, last + STEP);
}

export function startSession(target: number, now: number): Session {
  return { sets: buildHill(target), phase: 'warmup', setsDone: 0, endsAt: now + WARMUP_MS, startedAt: now };
}

/** Moves to the next step: a timer ran out or was skipped, or a set was finished. */
export function advance(session: Session, now: number): Session {
  switch (session.phase) {
    case 'warmup':
    case 'rest':
      return { ...session, phase: 'set', endsAt: null };
    case 'set': {
      const setsDone = session.setsDone + 1;
      return setsDone === session.sets.length
        ? { ...session, setsDone, phase: 'cooldown', endsAt: now + COOLDOWN_MS }
        : { ...session, setsDone, phase: 'rest', endsAt: now + REST_MS };
    }
    case 'cooldown':
    case 'done':
      return { ...session, phase: 'done', endsAt: null };
  }
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

export function targetOf(session: Session): number {
  return sum(session.sets);
}

export function repsDone(session: Session): number {
  return sum(session.sets.slice(0, session.setsDone));
}

export function formatClock(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
