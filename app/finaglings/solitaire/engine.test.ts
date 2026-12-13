import { describe, expect, it } from 'vitest';
import {
  autoStep,
  canAutoComplete,
  canPlaceOnFoundation,
  canPlaceOnTableau,
  cardsAt,
  drawFromStock,
  isWon,
  moveCards,
  mulberry32,
  nearlyWonGame,
  newGame,
  smartMove,
  type Card,
  type GameState,
  type Suit,
} from './engine';

const c = (rank: number, suit: Suit, faceUp = true): Card => ({ id: `${rank}${suit}`, suit, rank, faceUp });

function empty(overrides: Partial<GameState> = {}): GameState {
  return {
    stock: [],
    waste: [],
    foundations: [[], [], [], []],
    tableau: [[], [], [], [], [], [], []],
    drawCount: 1,
    moves: 0,
    passes: 0,
    ...overrides,
  };
}

describe('newGame', () => {
  it('deals 28 cards to the tableau and 24 to the stock', () => {
    const g = newGame(1, mulberry32(42));
    expect(g.tableau.map((p) => p.length)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(g.stock).toHaveLength(24);
    const ids = new Set([...g.stock, ...g.tableau.flat()].map((x) => x.id));
    expect(ids.size).toBe(52);
  });

  it('turns only the top card of each pile face up', () => {
    const g = newGame(3, mulberry32(7));
    for (const pile of g.tableau) {
      expect(pile.map((x) => x.faceUp)).toEqual(pile.map((_, i) => i === pile.length - 1));
    }
    expect(g.stock.every((x) => !x.faceUp)).toBe(true);
  });

  it('is reproducible with a seed', () => {
    expect(newGame(1, mulberry32(5))).toEqual(newGame(1, mulberry32(5)));
  });
});

describe('drawFromStock', () => {
  it('draws one card in draw-1 mode', () => {
    const g = drawFromStock(newGame(1, mulberry32(1)))!;
    expect(g.waste).toHaveLength(1);
    expect(g.stock).toHaveLength(23);
    expect(g.waste[0].faceUp).toBe(true);
  });

  it('draws three cards in draw-3 mode, top of stock first', () => {
    const start = newGame(3, mulberry32(1));
    const g = drawFromStock(start)!;
    expect(g.waste.map((x) => x.id)).toEqual(start.stock.slice(-3).reverse().map((x) => x.id));
    expect(g.stock).toHaveLength(21);
  });

  it('draws whatever is left when fewer than three remain', () => {
    const g = drawFromStock(empty({ drawCount: 3, stock: [c(1, 'S', false), c(2, 'S', false)] }))!;
    expect(g.waste).toHaveLength(2);
    expect(g.stock).toHaveLength(0);
  });

  it('recycles the waste back into the stock in original order', () => {
    let g = newGame(3, mulberry32(9));
    const original = g.stock.map((x) => x.id);
    for (let i = 0; i < 8; i++) g = drawFromStock(g)!;
    expect(g.stock).toHaveLength(0);
    g = drawFromStock(g)!;
    expect(g.stock.map((x) => x.id)).toEqual(original);
    expect(g.waste).toHaveLength(0);
    expect(g.passes).toBe(1);
  });

  it('does nothing when stock and waste are both empty', () => {
    expect(drawFromStock(empty())).toBeNull();
  });
});

describe('placement rules', () => {
  it('foundations build up by suit from Ace', () => {
    expect(canPlaceOnFoundation(c(1, 'H'), [])).toBe(true);
    expect(canPlaceOnFoundation(c(2, 'H'), [])).toBe(false);
    expect(canPlaceOnFoundation(c(2, 'H'), [c(1, 'H')])).toBe(true);
    expect(canPlaceOnFoundation(c(2, 'D'), [c(1, 'H')])).toBe(false);
  });

  it('tableau builds down in alternating colours, Kings on empty', () => {
    expect(canPlaceOnTableau(c(13, 'S'), [])).toBe(true);
    expect(canPlaceOnTableau(c(12, 'S'), [])).toBe(false);
    expect(canPlaceOnTableau(c(6, 'H'), [c(7, 'S')])).toBe(true);
    expect(canPlaceOnTableau(c(6, 'C'), [c(7, 'S')])).toBe(false);
    expect(canPlaceOnTableau(c(5, 'H'), [c(7, 'S')])).toBe(false);
  });
});

describe('moveCards', () => {
  it('moves a run and flips the newly exposed card', () => {
    const g = empty({
      tableau: [[c(3, 'C', false), c(9, 'S'), c(8, 'H')], [c(10, 'D')], [], [], [], [], []],
    });
    const next = moveCards(g, { kind: 'tableau', index: 0, cardIndex: 1 }, { kind: 'tableau', index: 1 })!;
    expect(next.tableau[1].map((x) => x.rank)).toEqual([10, 9, 8]);
    expect(next.tableau[0]).toEqual([c(3, 'C', true)]);
    expect(next.moves).toBe(1);
  });

  it('refuses to pick up face-down cards or broken runs', () => {
    const g = empty({ tableau: [[c(3, 'C', false), c(9, 'S'), c(4, 'H')], [], [], [], [], [], []] });
    expect(cardsAt(g, { kind: 'tableau', index: 0, cardIndex: 0 })).toBeNull();
    expect(cardsAt(g, { kind: 'tableau', index: 0, cardIndex: 1 })).toBeNull();
  });

  it('only sends single cards to a foundation', () => {
    const g = empty({ tableau: [[c(2, 'S'), c(1, 'H')], [], [], [], [], [], []] });
    expect(moveCards(g, { kind: 'tableau', index: 0, cardIndex: 0 }, { kind: 'foundation', index: 0 })).toBeNull();
  });

  it('lets a foundation card come back down to the tableau', () => {
    const g = empty({ foundations: [[c(1, 'H'), c(2, 'H')], [], [], []], tableau: [[c(3, 'S')], [], [], [], [], [], []] });
    const next = moveCards(g, { kind: 'foundation', index: 0 }, { kind: 'tableau', index: 0 })!;
    expect(next.tableau[0].map((x) => x.id)).toEqual(['3S', '2H']);
    expect(next.foundations[0]).toHaveLength(1);
  });
});

describe('smartMove', () => {
  it('prefers the foundation for a single playable card', () => {
    const g = empty({ waste: [c(1, 'D')], tableau: [[c(2, 'S')], [], [], [], [], [], []] });
    const next = smartMove(g, { kind: 'waste' })!;
    expect(next.foundations.some((p) => p[0]?.id === '1D')).toBe(true);
  });

  it('puts the card on the matching suit pile', () => {
    const g = empty({ waste: [c(2, 'C')], foundations: [[c(1, 'S')], [c(1, 'C')], [], []] });
    expect(smartMove(g, { kind: 'waste' })!.foundations[1]).toHaveLength(2);
  });

  it('falls back to a tableau pile', () => {
    const g = empty({ waste: [c(6, 'H')], tableau: [[c(9, 'S')], [c(7, 'C')], [], [], [], [], []] });
    expect(smartMove(g, { kind: 'waste' })!.tableau[1].map((x) => x.id)).toEqual(['7C', '6H']);
  });

  it("doesn't shuffle a bottom King between empty columns", () => {
    const g = empty({ tableau: [[c(13, 'S')], [], [], [], [], [], []] });
    expect(smartMove(g, { kind: 'tableau', index: 0, cardIndex: 0 })).toBeNull();
  });

  it('returns null when there is nowhere to go', () => {
    const g = empty({ waste: [c(6, 'H')], tableau: [[c(9, 'S')], [], [], [], [], [], []] });
    // empty columns only accept Kings
    expect(smartMove(g, { kind: 'waste' })).toBeNull();
  });
});

describe('auto-complete', () => {
  it('finishes a fully revealed game', () => {
    const piles: Card[][] = [[], [], [], [], [], [], []];
    // Lay each suit out as one descending column so everything is face up.
    (['S', 'H', 'D', 'C'] as Suit[]).forEach((suit, i) => {
      for (let r = 13; r >= 1; r--) piles[i].push(c(r, suit));
    });
    let g: GameState | null = empty({ tableau: piles });
    expect(canAutoComplete(g)).toBe(true);
    let steps = 0;
    while (g && !isWon(g)) {
      g = autoStep(g);
      steps++;
    }
    expect(steps).toBe(52);
    expect(g && isWon(g)).toBe(true);
  });

  it('is not offered while cards are hidden', () => {
    expect(canAutoComplete(newGame(1, mulberry32(3)))).toBe(false);
  });
});

describe('nearlyWonGame', () => {
  it('holds all 52 cards face up and auto-finishes to a win', () => {
    let g: GameState | null = nearlyWonGame(3);
    expect(new Set(g.tableau.flat().map((x) => x.id)).size).toBe(52);
    expect(canAutoComplete(g)).toBe(true);
    // every column is a legal run, so it can be picked up whole
    for (let i = 0; i < 4; i++) expect(cardsAt(g, { kind: 'tableau', index: i, cardIndex: 0 })).toHaveLength(13);
    while (g && !isWon(g)) g = autoStep(g);
    expect(g && isWon(g)).toBe(true);
  });
});
