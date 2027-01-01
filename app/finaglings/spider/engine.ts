// Spider solitaire rules. Pure functions over immutable state: every move
// returns a new GameState (or null when the move is illegal), so undo is a
// stack of past states in the client.
//
// Two decks, ten columns. Build down by rank in any suit, but only a run in
// one suit moves together. A full King-to-Ace run in one suit leaves the
// table. Clear all eight to win.

import { createDeck, shuffle, topOf, type Card, type Suit } from '../../components/cards/deck';
import { formatDuration, plural, undoText } from '../../components/cards/seed';

export type SuitCount = 1 | 2 | 4;
export const SUIT_COUNTS: SuitCount[] = [1, 2, 4];
export const COLUMNS = 10;
export const RUNS_TO_WIN = 8;
/** Windows scoring: start at 500, lose a point a move, gain 100 a cleared run. */
export const START_SCORE = 500;
export const RUN_BONUS = 100;

export interface GameState {
  stock: Card[]; // dealt 10 at a time; last element deals first
  tableau: Card[][]; // 10 columns, last element is the top
  completed: Suit[]; // suit of each cleared King-to-Ace run, in order
  suits: SuitCount;
  moves: number;
  score: number;
}

export interface Source {
  index: number; // column
  cardIndex: number;
}

const SUIT_SETS: Record<SuitCount, Suit[]> = { 1: ['S'], 2: ['S', 'H'], 4: ['S', 'H', 'D', 'C'] };

/** 104 cards: eight suits' worth, spread over 1, 2 or 4 actual suits. */
export function spiderDeck(suits: SuitCount): Card[] {
  const set = SUIT_SETS[suits];
  const cards: Card[] = [];
  for (let i = 0; i < RUNS_TO_WIN; i++) {
    const suit = set[i % set.length];
    cards.push(...createDeck([suit], Math.floor(i / set.length)));
  }
  return cards;
}

export function newGame(suits: SuitCount, rng: () => number = Math.random): GameState {
  const deck = shuffle(spiderDeck(suits), rng);
  const tableau: Card[][] = [];
  let k = 0;
  for (let col = 0; col < COLUMNS; col++) {
    const n = col < 4 ? 6 : 5;
    tableau.push(deck.slice(k, k + n).map((c, i) => ({ ...c, faceUp: i === n - 1 })));
    k += n;
  }
  return { stock: deck.slice(k), tableau, completed: [], suits, moves: 0, score: START_SCORE };
}

/** Deals left in the stock (each deals one card onto every column). */
export function dealsLeft(state: GameState): number {
  return Math.ceil(state.stock.length / COLUMNS);
}

/** `b` sits on `a` in a movable run: one lower, same suit, both face up. */
function follows(a: Card, b: Card): boolean {
  return a.faceUp && b.faceUp && a.suit === b.suit && b.rank === a.rank - 1;
}

/** The cards a source would pick up, or null if they aren't a one-suit run. */
export function cardsAt(state: GameState, src: Source): Card[] | null {
  const pile = state.tableau[src.index];
  if (!pile || src.cardIndex < 0 || src.cardIndex >= pile.length) return null;
  const run = pile.slice(src.cardIndex);
  if (!run[0].faceUp) return null;
  for (let i = 1; i < run.length; i++) if (!follows(run[i - 1], run[i])) return null;
  return run;
}

/** Index of the first card in the movable run at the top of a column (-1 if empty). */
export function runStart(pile: Card[]): number {
  if (pile.length === 0) return -1;
  let i = pile.length - 1;
  while (i > 0 && follows(pile[i - 1], pile[i])) i--;
  return i;
}

/** Any card on an empty column; otherwise one lower than the top card, any suit. */
export function canPlace(card: Card, pile: Card[]): boolean {
  const top = topOf(pile);
  return !top || (top.faceUp && top.rank === card.rank + 1);
}

function flipTop(pile: Card[]): Card[] {
  const top = topOf(pile);
  if (!top || top.faceUp) return pile;
  return [...pile.slice(0, -1), { ...top, faceUp: true }];
}

/** Take away any finished King-to-Ace one-suit run sitting on top of a column. */
export function clearRuns(state: GameState): GameState {
  let { tableau, completed, score } = state;
  tableau.forEach((pile, index) => {
    if (pile.length < 13) return;
    const run = pile.slice(-13);
    if (run[0].rank !== 13 || !run[0].faceUp) return;
    for (let i = 1; i < 13; i++) if (!follows(run[i - 1], run[i])) return;
    if (tableau === state.tableau) tableau = tableau.slice();
    tableau[index] = flipTop(pile.slice(0, -13));
    completed = [...completed, run[0].suit];
    score += RUN_BONUS;
  });
  return tableau === state.tableau ? state : { ...state, tableau, completed, score };
}

export function moveCards(state: GameState, src: Source, dst: number): GameState | null {
  if (src.index === dst) return null;
  const cards = cardsAt(state, src);
  const target = state.tableau[dst];
  if (!cards || !target || !canPlace(cards[0], target)) return null;
  const tableau = state.tableau.slice();
  tableau[src.index] = flipTop(tableau[src.index].slice(0, src.cardIndex));
  tableau[dst] = [...target, ...cards];
  return clearRuns({ ...state, tableau, moves: state.moves + 1, score: state.score - 1 });
}

/**
 * Why a deal isn't allowed right now, or null when it is.
 *
 * Empty columns block a deal only while there are enough cards on the table to
 * fill them. Clearing runs early can leave fewer than ten, and insisting then
 * would leave the game stuck with cards still in the stock.
 */
export function dealBlocker(state: GameState): string | null {
  if (state.stock.length === 0) return 'No deals left';
  const onTable = state.tableau.reduce((sum, p) => sum + p.length, 0);
  if (onTable >= COLUMNS && state.tableau.some((p) => p.length === 0)) return 'Fill every column before dealing';
  return null;
}

/** Deal one card face up onto every column. */
export function deal(state: GameState): GameState | null {
  if (dealBlocker(state)) return null;
  const stock = state.stock.slice();
  const tableau = state.tableau.map((pile) => {
    const card = stock.pop();
    return card ? [...pile, { ...card, faceUp: true }] : pile;
  });
  return clearRuns({ ...state, stock, tableau, moves: state.moves + 1, score: state.score - 1 });
}

/**
 * Tap-to-play: move the tapped run to the most useful column. First a card of
 * the same suit (that keeps the run growing), then any card one higher, and
 * last an empty column. Moving a whole column to an empty one is skipped,
 * since it changes nothing.
 */
export function bestTarget(state: GameState, src: Source): number | null {
  const cards = cardsAt(state, src);
  if (!cards) return null;
  const others = [...Array(COLUMNS).keys()].filter((i) => i !== src.index);
  const fits = others.filter((i) => canPlace(cards[0], state.tableau[i]));
  const sameSuit = fits.filter((i) => topOf(state.tableau[i])?.suit === cards[0].suit);
  const anySuit = fits.filter((i) => state.tableau[i].length > 0);
  const empty = src.cardIndex === 0 ? [] : fits.filter((i) => state.tableau[i].length === 0);
  return sameSuit[0] ?? anySuit[0] ?? empty[0] ?? null;
}

export function smartMove(state: GameState, src: Source): GameState | null {
  const dst = bestTarget(state, src);
  return dst === null ? null : moveCards(state, src, dst);
}

/** How many cards sit in a one-suit run ending at `i` (counting down toward the column's base). */
function suitedRunTo(pile: Card[], i: number): number {
  if (i < 0 || !pile[i]?.faceUp) return 0;
  let n = 1;
  while (i - n >= 0 && follows(pile[i - n], pile[i - n + 1])) n++;
  return n;
}

/**
 * A move worth showing as a hint, best first:
 *
 * 1. Any part of a column's top run onto a same-suit card one higher, when it
 *    joins a longer one-suit run than the one it leaves (so it builds toward
 *    King-to-Ace instead of swapping between equal places).
 * 2. A whole top run onto any card one higher, when that uncovers a face-down
 *    card, empties the column, or frees a card that isn't sitting on its match.
 * 3. A whole top run into an empty column, when that uncovers something.
 *
 * Null when only deals (or pointless shuffles) are left. The "No useful moves"
 * message and the Hint button both use this.
 */
export function hint(state: GameState): { src: Source; dst: number } | null {
  let best: { src: Source; dst: number; gain: number } | null = null;
  let offSuit: { src: Source; dst: number } | null = null;
  let toEmpty: { src: Source; dst: number } | null = null;

  for (let index = 0; index < COLUMNS; index++) {
    const pile = state.tableau[index];
    const start = runStart(pile);
    if (start === -1) continue;
    for (let cardIndex = start; cardIndex < pile.length; cardIndex++) {
      const src = { index, cardIndex };
      const card = pile[cardIndex];
      const below = pile[cardIndex - 1];
      const leaving = below && follows(below, card) ? suitedRunTo(pile, cardIndex - 1) : 0;
      const uncovers = !below || !below.faceUp || below.rank !== card.rank + 1;
      for (let dst = 0; dst < COLUMNS; dst++) {
        const target = state.tableau[dst];
        if (dst === index || !canPlace(card, target)) continue;
        const top = topOf(target);
        if (top && top.suit === card.suit) {
          const gain = suitedRunTo(target, target.length - 1) - leaving;
          if (gain > 0 && (!best || gain > best.gain)) best = { src, dst, gain };
        } else if (cardIndex === start && uncovers) {
          if (top && !offSuit) offSuit = { src, dst };
          else if (!top && cardIndex > 0 && !toEmpty) toEmpty = { src, dst };
        }
      }
    }
  }
  if (best) return { src: best.src, dst: best.dst };
  return offSuit ?? toEmpty;
}

export function isWon(state: GameState): boolean {
  return state.completed.length === RUNS_TO_WIN;
}

/** A board one move from winning, for ?test=finish. */
export function nearlyWonGame(suits: SuitCount): GameState {
  const set = SUIT_SETS[suits];
  const king = (copy: number, suit: Suit): Card => ({ id: `K${suit}-x${copy}`, suit, rank: 13, faceUp: true });
  const rest = (copy: number, suit: Suit): Card[] =>
    Array.from({ length: 12 }, (_, i) => {
      const rank = 12 - i;
      return { id: `${rank}${suit}-x${copy}`, suit, rank, faceUp: true };
    });
  const tableau: Card[][] = Array.from({ length: COLUMNS }, () => []);
  tableau[0] = [king(0, set[0])];
  tableau[1] = rest(0, set[0]);
  return {
    stock: [],
    tableau,
    completed: Array.from({ length: RUNS_TO_WIN - 1 }, (_, i) => set[(i + 1) % set.length]),
    suits,
    moves: 0,
    score: START_SCORE + RUN_BONUS * (RUNS_TO_WIN - 1),
  };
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

export function suitLabel(suits: SuitCount): string {
  return suits === 1 ? '1 suit' : `${suits} suits`;
}

export function shareText({ game, seed, daily, won, ms, undos, url }: ShareInput): string {
  const title = daily ? `Spider Daily ${daily}` : `Spider #${seed}`;
  const lines = [`${title} · ${suitLabel(game.suits)}`];
  const moves = plural(game.moves, 'move');
  if (won) {
    lines.push(`✅ Solved in ${moves} · ${formatDuration(ms)} · score ${game.score} · ${undoText(undos)}`);
  } else {
    lines.push(`🕷️ ${game.completed.length}/${RUNS_TO_WIN} runs cleared · ${moves} · ${undoText(undos)}`);
  }
  lines.push(url);
  return lines.join('\n');
}
