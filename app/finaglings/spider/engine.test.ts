import { describe, expect, it } from 'vitest';
import { mulberry32, type Card, type Suit } from '../../components/cards/deck';
import {
  RUN_BONUS,
  START_SCORE,
  bestTarget,
  cardsAt,
  clearRuns,
  deal,
  dealBlocker,
  dealsLeft,
  hint,
  isWon,
  moveCards,
  nearlyWonGame,
  newGame,
  runStart,
  shareText,
  smartMove,
  spiderDeck,
  type GameState,
  type SuitCount,
} from './engine';

let n = 0;
const c = (rank: number, suit: Suit, faceUp = true): Card => ({ id: `${rank}${suit}#${n++}`, suit, rank, faceUp });
const run = (suit: Suit, from: number, to: number) =>
  Array.from({ length: from - to + 1 }, (_, i) => c(from - i, suit));

function board(tableau: Card[][], overrides: Partial<GameState> = {}): GameState {
  const cols = [...tableau];
  while (cols.length < 10) cols.push([c(13, 'C', false), c(1, 'D')]);
  return { stock: [], tableau: cols, completed: [], suits: 4, moves: 0, score: START_SCORE, ...overrides };
}

describe('deck and deal', () => {
  it.each([1, 2, 4] as SuitCount[])('uses 104 unique cards with %i suit(s)', (suits: SuitCount) => {
    const deck = spiderDeck(suits);
    expect(deck).toHaveLength(104);
    expect(new Set(deck.map((x) => x.id)).size).toBe(104);
    expect(new Set(deck.map((x) => x.suit)).size).toBe(suits);
    for (let rank = 1; rank <= 13; rank++) expect(deck.filter((x) => x.rank === rank)).toHaveLength(8);
  });

  it('deals 54 to the table with only the tops face up, and 50 to the stock', () => {
    const g = newGame(2, mulberry32(7));
    expect(g.tableau.map((p) => p.length)).toEqual([6, 6, 6, 6, 5, 5, 5, 5, 5, 5]);
    expect(g.tableau.every((p) => p.filter((x) => x.faceUp).length === 1 && p[p.length - 1].faceUp)).toBe(true);
    expect(g.stock).toHaveLength(50);
    expect(dealsLeft(g)).toBe(5);
    expect(newGame(2, mulberry32(7))).toEqual(g);
  });

  it('deals a card face up onto every column, but not over an empty one', () => {
    const g = newGame(1, mulberry32(3));
    const dealt = deal(g)!;
    expect(dealt.tableau.every((p, i) => p.length === g.tableau[i].length + 1 && p[p.length - 1].faceUp)).toBe(true);
    expect(dealt.stock).toHaveLength(40);
    expect(dealt.score).toBe(START_SCORE - 1);
    const gap = { ...g, tableau: g.tableau.map((p, i) => (i === 3 ? [] : p)) };
    expect(dealBlocker(gap)).toMatch(/Fill every column/);
    expect(deal(gap)).toBeNull();
    expect(dealBlocker({ ...g, stock: [] })).toBe('No deals left');
  });

  it('deals over empty columns when too few cards are left to fill them', () => {
    const stock = newGame(1, mulberry32(3)).stock;
    const withCards = (count: number) =>
      board([], { stock, suits: 1, tableau: Array.from({ length: 10 }, (_, i) => (i === 0 ? run('S', count, 1) : [])) });
    // Four runs cleared before the first deal: 54 - 52 = 2 cards on the table.
    const dealt = deal({ ...withCards(2), completed: ['S', 'S', 'S', 'S'] })!;
    expect(dealt.tableau.map((p) => p.length)).toEqual([3, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
    expect(dealt.stock).toHaveLength(40);
    expect(dealBlocker(withCards(9))).toBeNull();
    // Ten cards can fill ten columns, so the usual rule holds.
    expect(dealBlocker(withCards(10))).toMatch(/Fill every column/);
  });
});

describe('moves', () => {
  it('picks up only face-up one-suit runs', () => {
    const s = board([[c(9, 'S', false), c(8, 'H'), c(7, 'H'), c(6, 'S')]]);
    expect(cardsAt(s, { index: 0, cardIndex: 3 })).toHaveLength(1);
    expect(cardsAt(s, { index: 0, cardIndex: 2 })).toBeNull();
    expect(cardsAt(s, { index: 0, cardIndex: 0 })).toBeNull();
    expect(runStart(s.tableau[0])).toBe(3);
    expect(runStart([c(8, 'H'), c(7, 'H')])).toBe(0);
  });

  it('places on one higher in any suit, or an empty column, and flips the card underneath', () => {
    const s = board([[c(5, 'D', false), c(8, 'H'), c(7, 'H')], [c(9, 'S')], []]);
    const onSpade = moveCards(s, { index: 0, cardIndex: 1 }, 1)!;
    expect(onSpade.tableau[1].map((x) => x.rank)).toEqual([9, 8, 7]);
    expect(onSpade.tableau[0][0].faceUp).toBe(true);
    expect(onSpade.score).toBe(START_SCORE - 1);
    expect(moveCards(s, { index: 0, cardIndex: 2 }, 2)!.tableau[2]).toHaveLength(1);
    expect(moveCards(s, { index: 1, cardIndex: 0 }, 0)).toBeNull();
  });

  it('clears a finished King-to-Ace run in one suit and scores it', () => {
    const s = board([[c(4, 'C', false), ...run('H', 13, 2)], [c(1, 'H')]]);
    const after = moveCards(s, { index: 1, cardIndex: 0 }, 0)!;
    expect(after.completed).toEqual(['H']);
    expect(after.tableau[0].map((x) => x.rank)).toEqual([4]);
    expect(after.tableau[0][0].faceUp).toBe(true);
    expect(after.score).toBe(START_SCORE - 1 + RUN_BONUS);
  });

  it('leaves a mixed-suit King-to-Ace alone', () => {
    const mixed = [...run('H', 13, 7), ...run('S', 6, 1)];
    const s = board([mixed]);
    expect(clearRuns(s)).toBe(s);
  });
});

describe('tap to play and hints', () => {
  it('prefers a same-suit card, then any card, then an empty column', () => {
    const s = board([[c(7, 'S')], [c(8, 'H')], [c(8, 'S')], []]);
    expect(bestTarget(s, { index: 0, cardIndex: 0 })).toBe(2);
    const noSuit = board([[c(7, 'S')], [c(8, 'H')], []]);
    expect(bestTarget(noSuit, { index: 0, cardIndex: 0 })).toBe(1);
    const onlyEmpty = board([[c(2, 'D', false), c(7, 'S')], []]);
    expect(bestTarget(onlyEmpty, { index: 0, cardIndex: 1 })).toBe(1);
    // A whole column into an empty one changes nothing.
    expect(bestTarget(board([[c(7, 'S')], []]), { index: 0, cardIndex: 0 })).toBeNull();
    expect(smartMove(s, { index: 0, cardIndex: 0 })!.tableau[2].map((x) => x.rank)).toEqual([8, 7]);
  });

  it('hints a same-suit join first, and nothing pointless', () => {
    const s = board([[c(7, 'S')], [c(8, 'H')], [c(8, 'S')]]);
    expect(hint(s)).toEqual({ src: { index: 0, cardIndex: 0 }, dst: 2 });
    // 7♠ already on 8♥: moving it to the other 8♥ frees nothing.
    const settled = board(
      [[c(8, 'H'), c(7, 'S')], [c(8, 'D')]],
      { tableau: [[c(8, 'H'), c(7, 'S')], [c(8, 'D')], ...Array.from({ length: 8 }, () => [c(13, 'C')])] },
    );
    expect(hint(settled)).toBeNull();
  });
});

describe('hints for runs split across columns', () => {
  // Rob's 2026-12-31 daily (1 suit) at move 128: the game said "No useful moves
  // left", but 7-to-A could move off the 8 in column 1 onto the K-to-8 in
  // column 3 and finish a run. Only whole runs were being tried.
  const spades = (...ranks: number[]) => ranks.map((r) => c(r, 'S'));
  function dec31(): GameState {
    const empty: Card[] = [];
    return {
      stock: [],
      tableau: [
        spades(7, 6, 5, 4, 1, 8, 7, 6, 5, 4, 3, 2, 1),
        spades(3, 2),
        spades(10, 9, 13, 12, 11, 10, 9, 8),
        empty, empty, empty, empty,
        spades(13, 12, 11),
        empty, empty,
      ],
      completed: ['S', 'S', 'S', 'S', 'S', 'S'],
      suits: 1,
      moves: 128,
      score: 972,
    };
  }

  it('finds the move that finishes a run from the middle of a column', () => {
    const s = dec31();
    expect(hint(s)).toEqual({ src: { index: 0, cardIndex: 6 }, dst: 2 });
    const after = moveCards(s, { index: 0, cardIndex: 6 }, 2)!;
    expect(after.completed).toHaveLength(7);
    expect(after.tableau[2].map((x) => x.rank)).toEqual([10, 9]);
  });

  it('tapping that 7 makes the same move', () => {
    expect(smartMove(dec31(), { index: 0, cardIndex: 6 })!.completed).toHaveLength(7);
  });

  it('doesn\'t hint swapping a run between two equal places', () => {
    const s = board([[c(8, 'S'), c(7, 'S')], [c(8, 'S')]], {
      tableau: [[c(8, 'S'), c(7, 'S')], [c(8, 'S')], ...Array.from({ length: 8 }, () => [c(13, 'C')])],
    });
    expect(hint(s)).toBeNull();
  });

  it('hints an empty column only when it uncovers something', () => {
    const fill = () => Array.from({ length: 8 }, () => [c(13, 'C')]);
    const hidden = board([], { tableau: [[c(2, 'D', false), c(7, 'S')], [], ...fill()] });
    expect(hint(hidden)).toEqual({ src: { index: 0, cardIndex: 1 }, dst: 1 });
    const alone = board([], { tableau: [[c(7, 'S')], [], ...fill()] });
    expect(hint(alone)).toBeNull();
  });

  it('still reports a board that really is stuck', () => {
    const s = board([], {
      tableau: [[c(9, 'H'), c(4, 'S')], [c(6, 'D')], [c(2, 'C')], ...Array.from({ length: 7 }, () => [c(13, 'C')])],
    });
    expect(hint(s)).toBeNull();
    expect(dealBlocker(s)).toBe('No deals left');
  });
});

describe('winning and sharing', () => {
  it.each([1, 2, 4] as SuitCount[])('wins the %i-suit test board in one move', (suits: SuitCount) => {
    const s = nearlyWonGame(suits);
    expect(isWon(s)).toBe(false);
    const after = smartMove(s, { index: 1, cardIndex: 0 })!;
    expect(isWon(after)).toBe(true);
    expect(after.tableau.every((p) => p.length === 0)).toBe(true);
  });

  it('writes share text', () => {
    const won = { ...nearlyWonGame(2), completed: Array(8).fill('S'), moves: 140, score: 1160 } as GameState;
    expect(shareText({ game: won, seed: 42, daily: null, won: true, ms: 600000, undos: 1, url: 'u' })).toBe(
      'Spider #42 · 2 suits\n✅ Solved in 140 moves · 10:00 · score 1160 · 1 undo\nu',
    );
    const part = { ...newGame(1, mulberry32(1)), completed: ['S', 'S'] } as GameState;
    expect(shareText({ game: part, seed: 1, daily: '2026-12-29', won: false, ms: 0, undos: 0, url: 'u' })).toBe(
      'Spider Daily 2026-12-29 · 1 suit\n🕷️ 2/8 runs cleared · 0 moves · no undos\nu',
    );
  });
});

describe('random play never breaks the rules', () => {
  it('keeps 104 cards and valid state through many random moves', () => {
    for (const suits of [1, 2, 4] as SuitCount[]) {
      const rng = mulberry32(suits * 99);
      let s = newGame(suits, rng);
      for (let step = 0; step < 400; step++) {
        const options: GameState[] = [];
        s.tableau.forEach((pile, index) => {
          for (let i = 0; i < pile.length; i++) {
            for (let dst = 0; dst < 10; dst++) {
              const next = moveCards(s, { index, cardIndex: i }, dst);
              if (next) options.push(next);
            }
          }
        });
        const dealt = deal(s);
        if (dealt) options.push(dealt);
        if (options.length === 0) break;
        s = options[Math.floor(rng() * options.length)];
        const total = s.stock.length + s.tableau.reduce((a, p) => a + p.length, 0) + s.completed.length * 13;
        expect(total).toBe(104);
        expect(s.tableau.every((p) => p.length === 0 || p[p.length - 1].faceUp)).toBe(true);
      }
    }
  });
});
