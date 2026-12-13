// Klondike solitaire rules. Pure functions over immutable state: every move
// returns a new GameState (or null when the move is illegal), which makes undo
// a simple stack of past states in the client.

export type Suit = 'S' | 'H' | 'D' | 'C';
export type DrawCount = 1 | 3;

export interface Card {
  id: string;
  suit: Suit;
  rank: number; // 1 = Ace … 13 = King
  faceUp: boolean;
}

export interface GameState {
  stock: Card[]; // last element is the top (next to draw)
  waste: Card[]; // last element is the top (playable)
  foundations: Card[][]; // 4 piles, Ace upward
  tableau: Card[][]; // 7 piles, last element is the top
  drawCount: DrawCount;
  moves: number;
  passes: number; // times the waste has been turned back into the stock
}

export type Source =
  | { kind: 'waste' }
  | { kind: 'foundation'; index: number }
  | { kind: 'tableau'; index: number; cardIndex: number };

export type Target = { kind: 'foundation'; index: number } | { kind: 'tableau'; index: number };

export const SUITS: Suit[] = ['S', 'H', 'D', 'C'];
export const SUIT_SYMBOL: Record<Suit, string> = { S: '♠', H: '♥', D: '♦', C: '♣' };
export const RANK_LABEL = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

export function isRed(suit: Suit): boolean {
  return suit === 'H' || suit === 'D';
}

/** Small seeded PRNG so deals are reproducible in tests. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (let rank = 1; rank <= 13; rank++) {
      deck.push({ id: `${RANK_LABEL[rank]}${suit}`, suit, rank, faceUp: false });
    }
  }
  return deck;
}

export function shuffle<T>(items: T[], rng: () => number): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function newGame(drawCount: DrawCount, rng: () => number = Math.random): GameState {
  const deck = shuffle(createDeck(), rng);
  const tableau: Card[][] = [];
  let k = 0;
  for (let pile = 0; pile < 7; pile++) {
    const cards: Card[] = [];
    for (let i = 0; i <= pile; i++) {
      cards.push({ ...deck[k++], faceUp: i === pile });
    }
    tableau.push(cards);
  }
  return {
    stock: deck.slice(k).map((c) => ({ ...c, faceUp: false })),
    waste: [],
    foundations: [[], [], [], []],
    tableau,
    drawCount,
    moves: 0,
    passes: 0,
  };
}

/** Flip the stock: draw 1 or 3 cards onto the waste, or recycle the waste when the stock is empty. */
export function drawFromStock(state: GameState): GameState | null {
  if (state.stock.length === 0) {
    if (state.waste.length === 0) return null;
    return {
      ...state,
      stock: state.waste
        .slice()
        .reverse()
        .map((c) => ({ ...c, faceUp: false })),
      waste: [],
      moves: state.moves + 1,
      passes: state.passes + 1,
    };
  }
  const n = Math.min(state.drawCount, state.stock.length);
  const drawn = state.stock
    .slice(-n)
    .reverse()
    .map((c) => ({ ...c, faceUp: true }));
  return {
    ...state,
    stock: state.stock.slice(0, -n),
    waste: [...state.waste, ...drawn],
    moves: state.moves + 1,
  };
}

export function canPlaceOnFoundation(card: Card, pile: Card[]): boolean {
  const top = pile[pile.length - 1];
  if (!top) return card.rank === 1;
  return top.suit === card.suit && card.rank === top.rank + 1;
}

export function canPlaceOnTableau(card: Card, pile: Card[]): boolean {
  const top = pile[pile.length - 1];
  if (!top) return card.rank === 13;
  return top.faceUp && isRed(top.suit) !== isRed(card.suit) && card.rank === top.rank - 1;
}

/** The cards a source would pick up, or null if it can't be picked up. */
export function cardsAt(state: GameState, src: Source): Card[] | null {
  if (src.kind === 'waste') {
    const top = state.waste[state.waste.length - 1];
    return top ? [top] : null;
  }
  if (src.kind === 'foundation') {
    const pile = state.foundations[src.index];
    const top = pile?.[pile.length - 1];
    return top ? [top] : null;
  }
  const pile = state.tableau[src.index];
  if (!pile || src.cardIndex < 0 || src.cardIndex >= pile.length) return null;
  const run = pile.slice(src.cardIndex);
  if (!run.every((c) => c.faceUp)) return null;
  // A picked-up run must itself be a valid descending, alternating sequence.
  for (let i = 1; i < run.length; i++) {
    if (run[i].rank !== run[i - 1].rank - 1 || isRed(run[i].suit) === isRed(run[i - 1].suit)) return null;
  }
  return run;
}

function removeFromSource(state: GameState, src: Source): GameState {
  if (src.kind === 'waste') return { ...state, waste: state.waste.slice(0, -1) };
  if (src.kind === 'foundation') {
    const foundations = state.foundations.slice();
    foundations[src.index] = foundations[src.index].slice(0, -1);
    return { ...state, foundations };
  }
  const tableau = state.tableau.slice();
  const remaining = tableau[src.index].slice(0, src.cardIndex);
  const last = remaining[remaining.length - 1];
  if (last && !last.faceUp) remaining[remaining.length - 1] = { ...last, faceUp: true };
  tableau[src.index] = remaining;
  return { ...state, tableau };
}

export function moveCards(state: GameState, src: Source, dst: Target): GameState | null {
  const cards = cardsAt(state, src);
  if (!cards) return null;
  if (src.kind === dst.kind && src.index === dst.index) return null;

  if (dst.kind === 'foundation') {
    if (cards.length !== 1) return null;
    const pile = state.foundations[dst.index];
    if (!pile || !canPlaceOnFoundation(cards[0], pile)) return null;
    const next = removeFromSource(state, src);
    const foundations = next.foundations.slice();
    foundations[dst.index] = [...foundations[dst.index], cards[0]];
    return { ...next, foundations, moves: state.moves + 1 };
  }

  const pile = state.tableau[dst.index];
  if (!pile || !canPlaceOnTableau(cards[0], pile)) return null;
  const next = removeFromSource(state, src);
  const tableau = next.tableau.slice();
  tableau[dst.index] = [...tableau[dst.index], ...cards];
  return { ...next, tableau, moves: state.moves + 1 };
}

/** Foundation a single card could go to (prefers its own suit's pile), or -1. */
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
 * Tap-to-play: move the tapped card(s) to the best legal spot. Single cards go
 * to a foundation first; otherwise the first tableau pile that accepts them,
 * preferring a non-empty pile so Kings don't hop between empty columns.
 */
export function smartMove(state: GameState, src: Source): GameState | null {
  const cards = cardsAt(state, src);
  if (!cards) return null;

  if (cards.length === 1 && src.kind !== 'foundation') {
    const f = foundationFor(state, cards[0]);
    if (f !== -1) return moveCards(state, src, { kind: 'foundation', index: f });
  }

  const order = [0, 1, 2, 3, 4, 5, 6].filter((i) => !(src.kind === 'tableau' && src.index === i));
  const nonEmpty = order.filter((i) => state.tableau[i].length > 0);
  const empty = order.filter((i) => state.tableau[i].length === 0);
  // Moving a King that's already at the bottom of a column to another empty column is pointless.
  const kingAlreadyAtBottom = src.kind === 'tableau' && src.cardIndex === 0;
  for (const i of [...nonEmpty, ...(kingAlreadyAtBottom ? [] : empty)]) {
    const next = moveCards(state, src, { kind: 'tableau', index: i });
    if (next) return next;
  }
  return null;
}

export function isWon(state: GameState): boolean {
  return state.foundations.every((p) => p.length === 13);
}

/** True once nothing is hidden: the rest is mechanical, so offer to finish it. */
export function canAutoComplete(state: GameState): boolean {
  return (
    !isWon(state) &&
    state.stock.length === 0 &&
    state.waste.length === 0 &&
    state.tableau.every((p) => p.every((c) => c.faceUp))
  );
}

/** Play one card to a foundation (lowest rank first). Returns null when nothing can go up. */
export function autoStep(state: GameState): GameState | null {
  let best: { src: Source; rank: number } | null = null;
  const consider = (src: Source, card: Card | undefined) => {
    if (!card || foundationFor(state, card) === -1) return;
    if (!best || card.rank < best.rank) best = { src, rank: card.rank };
  };
  consider({ kind: 'waste' }, state.waste[state.waste.length - 1]);
  state.tableau.forEach((pile, index) => consider({ kind: 'tableau', index, cardIndex: pile.length - 1 }, pile[pile.length - 1]));
  if (!best) return null;
  return smartMove(state, (best as { src: Source }).src);
}

/**
 * A board with every card face up in four tidy columns, one move from
 * auto-finish. Used by ?test=finish to check the win screen without
 * having to actually win a game.
 */
export function nearlyWonGame(drawCount: DrawCount): GameState {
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
  return { stock: [], waste: [], foundations: [[], [], [], []], tableau: [...tableau, [], [], []], drawCount, moves: 0, passes: 0 };
}
