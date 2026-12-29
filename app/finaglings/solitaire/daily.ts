// Seeds, the daily deal, and the share text. Kept free of React so it can be tested.

import { formatDuration, parseDaily, parseSeed } from '../../components/cards/seed';
import { SUITS, SUIT_SYMBOL, type DrawCount, type GameState } from './engine';

export { dailySeed, dateKey, formatDuration, isDateKey, randomSeed } from '../../components/cards/seed';

export interface DealParams {
  seed: number | null; // ?seed=123
  daily: string | null; // ?daily or ?daily=2026-12-13 (resolved to a date key)
  draw: DrawCount | null; // ?draw=1|3
  test: string | null; // ?test=finish — a nearly-solved board for checking the win screen
}

export function parseParams(search: string, today: string): DealParams {
  const q = new URLSearchParams(search);
  const seed = parseSeed(q.get('seed'));
  const daily = parseDaily(q, today);
  const drawRaw = q.get('draw');
  const draw: DrawCount | null = drawRaw === '1' ? 1 : drawRaw === '3' ? 3 : null;
  return { seed, daily, draw, test: q.get('test') };
}

/** The query string that reproduces a deal. */
export function dealQuery(deal: { seed: number; daily: string | null }, draw: DrawCount): string {
  return deal.daily ? `?daily=${deal.daily}&draw=${draw}` : `?seed=${deal.seed}&draw=${draw}`;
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
