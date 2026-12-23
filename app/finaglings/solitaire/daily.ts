// Seeds, the daily deal, and the share text. Kept free of React so it can be tested.

import { SUITS, SUIT_SYMBOL, type DrawCount, type GameState } from './engine';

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

export interface DealParams {
  seed: number | null; // ?seed=123
  daily: string | null; // ?daily or ?daily=2026-12-13 (resolved to a date key)
  draw: DrawCount | null; // ?draw=1|3
  test: string | null; // ?test=finish — a nearly-solved board for checking the win screen
}

export function parseParams(search: string, today: string): DealParams {
  const q = new URLSearchParams(search);
  const seedRaw = q.get('seed');
  const seed = seedRaw !== null && /^\d+$/.test(seedRaw) ? Number(seedRaw) >>> 0 : null;
  let daily: string | null = null;
  if (q.has('daily')) {
    const v = q.get('daily') ?? '';
    daily = isDateKey(v) ? v : today;
  }
  const drawRaw = q.get('draw');
  const draw: DrawCount | null = drawRaw === '1' ? 1 : drawRaw === '3' ? 3 : null;
  return { seed, daily, draw, test: q.get('test') };
}

/** The query string that reproduces a deal. */
export function dealQuery(deal: { seed: number; daily: string | null }, draw: DrawCount): string {
  return deal.daily ? `?daily=${deal.daily}&draw=${draw}` : `?seed=${deal.seed}&draw=${draw}`;
}

export function formatDuration(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function cardsHomeBySuit(game: GameState): Record<string, number> {
  const out: Record<string, number> = { S: 0, H: 0, D: 0, C: 0 };
  for (const pile of game.foundations) if (pile[0]) out[pile[0].suit] = pile.length;
  return out;
}

export interface ShareInput {
  game: GameState;
  seed: number;
  daily: string | null;
  won: boolean;
  ms: number;
  undos: number;
  url: string;
}

export function shareText({ game, seed, daily, won, ms, undos, url }: ShareInput): string {
  const title = daily ? `Solitaire Daily ${daily}` : `Solitaire #${seed}`;
  const lines = [`${title} · Draw ${game.drawCount}`];
  const moves = `${game.moves} move${game.moves === 1 ? '' : 's'}`;
  const undoText = undos === 0 ? 'no undos' : `${undos} undo${undos === 1 ? '' : 's'}`;
  if (won) {
    lines.push(`✅ Solved in ${moves} · ${formatDuration(ms)} · ${undoText}`);
  } else {
    const bySuit = cardsHomeBySuit(game);
    const home = Object.values(bySuit).reduce((a, b) => a + b, 0);
    lines.push(`🃏 ${home}/52 cards home · ${moves} · ${undoText}`);
    lines.push(SUITS.map((s) => `${SUIT_SYMBOL[s]}${bySuit[s]}`).join(' '));
  }
  lines.push(url);
  return lines.join('\n');
}
