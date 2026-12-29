// FreeCell rules. Pure functions over immutable state: every move returns a
// new GameState (or null when the move is illegal), so undo is a stack of past
// states in the client. Deals use the Microsoft numbering, so game #1 here is
// game #1 on Windows (and #11982 is still the famous unsolvable one).

import { RANK_LABEL, SUITS, SUIT_SYMBOL, isRed, topOf, type Card, type Suit } from '../../components/cards/deck';
import { formatDuration, plural, undoText } from '../../components/cards/seed';

export const CELLS = 4;
export const COLUMNS = 8;
/** Microsoft's original deals; any number from 1 up still deals, these are the classic ones. */
export const CLASSIC_GAMES = 32000;

export interface GameState {
  cells: (Card | null)[]; // 4 free cells
  foundations: Card[][]; // 4 piles, Ace upward
  tableau: Card[][]; // 8 columns, last element is the top
  moves: number;
}

export type Source = { kind: 'cell'; index: number } | { kind: 'tableau'; index: number; cardIndex: number };
export type Target =
  | { kind: 'cell'; index: number }
  | { kind: 'foundation'; index: number }
  | { kind: 'tableau'; index: number };

/**
 * Microsoft FreeCell deal for a game number: their C runtime rand() picks
 * cards out of a deck ordered A♣ A♦ A♥ A♠ 2♣ …, dealt across 8 columns.
 */
export function msDeal(game: number): Card[][] {
  let state = game >>> 0;
  const rand = () => {
    state = (state * 214013 + 2531011) & 0x7fffffff;
    return state >> 16;
  };
  const order: Suit[] = ['C', 'D', 'H', 'S'];
  const deck = Array.from({ length: 52 }, (_, i) => 51 - i);
  for (let i = 0; i < 52; i++) {
    const j = 51 - (rand() % (52 - i));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  const tableau: Card[][] = Array.from({ length: COLUMNS }, () => []);
  deck.forEach((n, i) => {
    const rank = Math.floor(n / 4) + 1;
    const suit = order[n % 4];
    tableau[i % COLUMNS].push({ id: `${RANK_LABEL[rank]}${suit}`, suit, rank, faceUp: true });
  });
  return tableau;
}

export function newGame(game: number): GameState {
  return { cells: [null, null, null, null], foundations: [[], [], [], []], tableau: msDeal(game), moves: 0 };
}

export function canPlaceOnFoundation(card: Card, pile: Card[]): boolean {
  const top = topOf(pile);
  if (!top) return card.rank === 1;
  return top.suit === card.suit && card.rank === top.rank + 1;
}

/** Any card goes on an empty column; otherwise one lower, other colour. */
export function canStack(card: Card, pile: Card[]): boolean {
  const top = topOf(pile);
  if (!top) return true;
  return isRed(top.suit) !== isRed(card.suit) && card.rank === top.rank - 1;
}

export function isRun(cards: Card[]): boolean {
  for (let i = 1; i < cards.length; i++) {
    if (!canStack(cards[i], [cards[i - 1]])) return false;
  }
  return true;
}

/**
 * The most cards that can move at once, done one at a time through the free
 * cells and empty columns: (free cells + 1) × 2^(empty columns). A move onto
 * an empty column can't use that column as a stop on the way.
 */
export function maxMovable(state: GameState, toEmptyColumn: boolean): number {
  const freeCells = state.cells.filter((c) => c === null).length;
  const emptyCols = state.tableau.filter((p) => p.length === 0).length - (toEmptyColumn ? 1 : 0);
  return (freeCells + 1) * 2 ** Math.max(0, emptyCols);
}

/** The cards a source would pick up, or null if it can't be picked up. */
export function cardsAt(state: GameState, src: Source): Card[] | null {
  if (src.kind === 'cell') {
    const card = state.cells[src.index];
    return card ? [card] : null;
  }
  const pile = state.tableau[src.index];
  if (!pile || src.cardIndex < 0 || src.cardIndex >= pile.length) return null;
  const run = pile.slice(src.cardIndex);
  return isRun(run) ? run : null;
}

/** Index of the first card in the movable run at the top of a column. */
export function runStart(pile: Card[]): number {
  let i = pile.length - 1;
  while (i > 0 && canStack(pile[i], [pile[i - 1]])) i--;
  return Math.max(0, i);
}

function removeFromSource(state: GameState, src: Source): GameState {
  if (src.kind === 'cell') {
    const cells = state.cells.slice();
    cells[src.index] = null;
    return { ...state, cells };
  }
  const tableau = state.tableau.slice();
  tableau[src.index] = tableau[src.index].slice(0, src.cardIndex);
  return { ...state, tableau };
}

export function moveCards(state: GameState, src: Source, dst: Target): GameState | null {
  const cards = cardsAt(state, src);
  if (!cards) return null;
  if (src.kind === dst.kind && src.index === dst.index) return null;

  if (dst.kind === 'cell') {
    if (cards.length !== 1 || state.cells[dst.index] !== null) return null;
    const next = removeFromSource(state, src);
    const cells = next.cells.slice();
    cells[dst.index] = cards[0];
    return { ...next, cells, moves: state.moves + 1 };
  }

  if (dst.kind === 'foundation') {
    if (cards.length !== 1) return null;
    const pile = state.foundations[dst.index];
    if (!pile || !canPlaceOnFoundation(cards[0], pile)) return null;
    const next = removeFromSource(state, src);
    const foundations = next.foundations.slice();
    foundations[dst.index] = [...pile, cards[0]];
    return { ...next, foundations, moves: state.moves + 1 };
  }

  const pile = state.tableau[dst.index];
  if (!pile || !canStack(cards[0], pile)) return null;
  if (cards.length > maxMovable(state, pile.length === 0)) return null;
  const next = removeFromSource(state, src);
  const tableau = next.tableau.slice();
  tableau[dst.index] = [...pile, ...cards];
  return { ...next, tableau, moves: state.moves + 1 };
}

/** Foundation a card could go to (its suit's pile, or the first empty one for an Ace), or -1. */
export function foundationFor(state: GameState, card: Card): number {
  let empty = -1;
  for (let i = 0; i < 4; i++) {
    const pile = state.foundations[i];
    if (pile.length > 0 && pile[0].suit === card.suit) return canPlaceOnFoundation(card, pile) ? i : -1;
    if (pile.length === 0 && empty === -1) empty = i;
  }
  return card.rank === 1 ? empty : -1;
}

/**
 * Tap-to-play: send the tapped card(s) somewhere useful. A single card goes
 * to its foundation first. Then the first column that takes the run
 * (non-empty columns before empty ones), and last a free cell for a single card.
 * When the run doesn't fit anywhere whole, try the longest part that does.
 */
export function smartMove(state: GameState, src: Source): GameState | null {
  const cards = cardsAt(state, src);
  if (!cards) return null;

  if (cards.length === 1) {
    const f = foundationFor(state, cards[0]);
    if (f !== -1) return moveCards(state, src, { kind: 'foundation', index: f });
  }

  const others = [...Array(COLUMNS).keys()].filter((i) => !(src.kind === 'tableau' && src.index === i));
  const nonEmpty = others.filter((i) => state.tableau[i].length > 0);
  // A whole column moving to an empty column changes nothing.
  const wholeColumn = src.kind === 'tableau' && src.cardIndex === 0;
  const empty = wholeColumn ? [] : others.filter((i) => state.tableau[i].length === 0);
  for (const i of [...nonEmpty, ...empty]) {
    const next = moveCards(state, src, { kind: 'tableau', index: i });
    if (next) return next;
  }

  if (cards.length === 1 && src.kind === 'tableau') {
    const cell = state.cells.indexOf(null);
    if (cell !== -1) return moveCards(state, src, { kind: 'cell', index: cell });
  }
  return null;
}

/**
 * True when a card can go up without ever being needed back on the table:
 * Aces and 2s always, otherwise once both opposite-colour foundations are
 * up to one below it (nothing left could need it as a place to land).
 */
export function isSafeToAutoplay(state: GameState, card: Card): boolean {
  if (foundationFor(state, card) === -1) return false;
  if (card.rank <= 2) return true;
  const height = (suit: Suit) => state.foundations.find((p) => p[0]?.suit === suit)?.length ?? 0;
  const opposite = SUITS.filter((s) => isRed(s) !== isRed(card.suit));
  return opposite.every((s) => height(s) >= card.rank - 1);
}

interface Candidate {
  src: Source;
  card: Card;
}

function topCards(state: GameState): Candidate[] {
  const out: Candidate[] = [];
  state.cells.forEach((card, index) => {
    if (card) out.push({ src: { kind: 'cell', index }, card });
  });
  state.tableau.forEach((pile, index) => {
    const card = topOf(pile);
    if (card) out.push({ src: { kind: 'tableau', index, cardIndex: pile.length - 1 }, card });
  });
  return out;
}

function playUp(state: GameState, { src, card }: Candidate): GameState | null {
  return moveCards(state, src, { kind: 'foundation', index: foundationFor(state, card) });
}

/**
 * The auto-move after each turn: play one safe card to its foundation.
 * Returns null when nothing is safe. The move doesn't count toward Moves.
 */
export function autoplayStep(state: GameState): GameState | null {
  const candidate = topCards(state).find((c) => isSafeToAutoplay(state, c.card));
  if (!candidate) return null;
  const next = playUp(state, candidate);
  return next && { ...next, moves: state.moves };
}

/** Run every safe auto-move. */
export function autoplayAll(state: GameState): GameState {
  let s = state;
  for (let next = autoplayStep(s); next; next = autoplayStep(s)) s = next;
  return s;
}

export function isWon(state: GameState): boolean {
  return state.foundations.every((p) => p.length === 13);
}

/**
 * True when every column runs downhill to its top card: then the lowest card
 * left is always on top somewhere, and the rest can go up on its own.
 */
export function canAutoComplete(state: GameState): boolean {
  return !isWon(state) && state.tableau.every((p) => p.every((c, i) => i === 0 || c.rank < p[i - 1].rank));
}

/** Auto-finish: play the lowest playable card up. Null when nothing can go. */
export function finishStep(state: GameState): GameState | null {
  const playable = topCards(state).filter((c) => foundationFor(state, c.card) !== -1);
  if (playable.length === 0) return null;
  playable.sort((a, b) => a.card.rank - b.card.rank);
  return playUp(state, playable[0]);
}

/** No legal move left at all (not counting moves that just shuffle a card between cells). */
export function isStuck(state: GameState): boolean {
  if (isWon(state)) return false;
  if (state.cells.includes(null)) return false;
  if (state.tableau.some((p) => p.length === 0)) return false;
  for (const { src, card } of topCards(state)) {
    if (foundationFor(state, card) !== -1) return false;
    for (let i = 0; i < COLUMNS; i++) {
      if (src.kind === 'tableau' && src.index === i) continue;
      if (canStack(card, state.tableau[i])) return false;
    }
  }
  return true;
}

/** A board one move from auto-finish, for ?test=finish. */
export function nearlyWonGame(): GameState {
  const pairs: [Suit, Suit][] = [
    ['S', 'H'],
    ['H', 'S'],
    ['C', 'D'],
    ['D', 'C'],
  ];
  const tableau: Card[][] = pairs.map(([even, odd]) => {
    const pile: Card[] = [];
    for (let rank = 13; rank >= 1; rank--) {
      const suit = (13 - rank) % 2 === 0 ? even : odd;
      pile.push({ id: `${RANK_LABEL[rank]}${suit}`, suit, rank, faceUp: true });
    }
    return pile;
  });
  return { cells: [null, null, null, null], foundations: [[], [], [], []], tableau: [...tableau, [], [], [], []], moves: 0 };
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

export function cardsHome(game: GameState): number {
  return game.foundations.reduce((n, p) => n + p.length, 0);
}

export function shareText({ game, seed, daily, won, ms, undos, url }: ShareInput): string {
  const lines = [daily ? `FreeCell Daily ${daily}` : `FreeCell #${seed}`];
  const moves = plural(game.moves, 'move');
  if (won) {
    lines.push(`✅ Solved in ${moves} · ${formatDuration(ms)} · ${undoText(undos)}`);
  } else {
    lines.push(`🃏 ${cardsHome(game)}/52 cards home · ${moves} · ${undoText(undos)}`);
    const bySuit = SUITS.map((s) => `${SUIT_SYMBOL[s]}${game.foundations.find((p) => p[0]?.suit === s)?.length ?? 0}`);
    lines.push(bySuit.join(' '));
  }
  lines.push(url);
  return lines.join('\n');
}

/** A daily game number in Microsoft's classic range, the same for everyone that day. */
export function dailyGame(seed: number): number {
  return (seed % CLASSIC_GAMES) + 1;
}

export function randomGame(rng: () => number = Math.random): number {
  return Math.floor(rng() * CLASSIC_GAMES) + 1;
}
