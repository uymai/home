// Seeds, daily deals and times, shared by the solitaire games. Kept free of React.

/** Local calendar date as YYYY-MM-DD, so the daily deal flips at the player's midnight. */
export function dateKey(date: Date): string {
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${m}-${d}`;
}

export function isDateKey(s: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(s);
}

/** FNV-1a: turns the date into the same 32-bit seed for everyone. */
export function dailySeed(key: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function randomSeed(rng: () => number = Math.random): number {
  return Math.floor(rng() * 0x100000000) >>> 0;
}

export function formatDuration(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** `?seed=N` as an unsigned 32-bit number, or null when missing or not a number. */
export function parseSeed(raw: string | null): number | null {
  return raw !== null && /^\d+$/.test(raw) ? Number(raw) >>> 0 : null;
}

/** `?daily` alone means today; `?daily=YYYY-MM-DD` picks a date. Null when absent. */
export function parseDaily(q: URLSearchParams, today: string): string | null {
  if (!q.has('daily')) return null;
  const v = q.get('daily') ?? '';
  return isDateKey(v) ? v : today;
}

export function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

export function undoText(undos: number): string {
  return undos === 0 ? 'no undos' : plural(undos, 'undo');
}
