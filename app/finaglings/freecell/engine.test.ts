import { describe, expect, it } from 'vitest';
import { RANK_LABEL, type Card, type Suit } from '../../components/cards/deck';
import {
  autoplayAll,
  autoplayStep,
  canAutoComplete,
  cardsAt,
  dailyGame,
  finishStep,
  isStuck,
  isWon,
  maxMovable,
  moveCards,
  msDeal,
  nearlyWonGame,
  newGame,
  runStart,
  shareText,
  smartMove,
  type GameState,
} from './engine';

const c = (rank: number, suit: Suit): Card => ({ id: `${RANK_LABEL[rank]}${suit}`, suit, rank, faceUp: true });
const label = (card: Card) => `${RANK_LABEL[card.rank]}${card.suit}`;

function board(tableau: Card[][], overrides: Partial<GameState> = {}): GameState {
  const cols = [...tableau];
  while (cols.length < 8) cols.push([]);
  return { cells: [null, null, null, null], foundations: [[], [], [], []], tableau: cols, moves: 0, ...overrides };
}

const pile = (suit: Suit, upTo: number) => Array.from({ length: upTo }, (_, i) => c(i + 1, suit));

describe('Microsoft deals', () => {
  it('deals game #1 exactly as Windows does', () => {
    const rows = msDeal(1).map((col) => col.map(label).join(' '));
    expect(rows[0]).toBe('JD KD 2S 4C 3S 6D 6S');
    expect(rows[1]).toBe('2D KC KS 5C 10D 8S 9C');
    expect(rows[7]).toBe('5H 3H 3C 7S 7D 10C');
  });

  it('deals all 52 cards, 7 to the first four columns and 6 to the rest', () => {
    const t = msDeal(11982);
    expect(t.map((p) => p.length)).toEqual([7, 7, 7, 7, 6, 6, 6, 6]);
    expect(new Set(t.flat().map((x) => x.id)).size).toBe(52);
    expect(t.flat().every((x) => x.faceUp)).toBe(true);
  });

  it('keeps the daily game in the classic range', () => {
    for (const seed of [0, 1, 31999, 32000, 0xffffffff]) {
      const g = dailyGame(seed);
      expect(g).toBeGreaterThanOrEqual(1);
      expect(g).toBeLessThanOrEqual(32000);
    }
  });
});

describe('moves', () => {
  it('stacks one lower in the other colour, and anything on an empty column', () => {
    const s = board([[c(9, 'S')], [c(8, 'H')], [c(8, 'C')]]);
    expect(moveCards(s, { kind: 'tableau', index: 1, cardIndex: 0 }, { kind: 'tableau', index: 0 })).not.toBeNull();
    expect(moveCards(s, { kind: 'tableau', index: 2, cardIndex: 0 }, { kind: 'tableau', index: 0 })).toBeNull();
    expect(moveCards(s, { kind: 'tableau', index: 2, cardIndex: 0 }, { kind: 'tableau', index: 5 })).not.toBeNull();
  });

  it('puts single cards in free cells and takes them back out', () => {
    const s = board([[c(9, 'S'), c(4, 'H')], [c(5, 'S')]]);
    const parked = moveCards(s, { kind: 'tableau', index: 0, cardIndex: 1 }, { kind: 'cell', index: 2 })!;
    expect(parked.cells[2]?.id).toBe('4H');
    expect(parked.tableau[0].map(label)).toEqual(['9S']);
    const back = moveCards(parked, { kind: 'cell', index: 2 }, { kind: 'tableau', index: 1 })!;
    expect(back.tableau[1].map(label)).toEqual(['5S', '4H']);
    expect(back.cells[2]).toBeNull();
    expect(back.moves).toBe(2);
  });

  it('won\'t fill a full cell or park more than one card', () => {
    const s = board([[c(9, 'S'), c(8, 'H')]], { cells: [c(1, 'S'), null, null, null] });
    expect(moveCards(s, { kind: 'tableau', index: 0, cardIndex: 1 }, { kind: 'cell', index: 0 })).toBeNull();
    expect(moveCards(s, { kind: 'tableau', index: 0, cardIndex: 0 }, { kind: 'cell', index: 1 })).toBeNull();
  });

  it('only picks up a proper alternating run', () => {
    const s = board([[c(9, 'S'), c(8, 'H'), c(7, 'C')], [c(9, 'S'), c(8, 'S')]]);
    expect(cardsAt(s, { kind: 'tableau', index: 0, cardIndex: 0 })?.length).toBe(3);
    expect(cardsAt(s, { kind: 'tableau', index: 1, cardIndex: 0 })).toBeNull();
    expect(runStart(s.tableau[0])).toBe(0);
    expect(runStart(s.tableau[1])).toBe(1);
  });

  it('limits run length by free cells and empty columns', () => {
    const run = [c(10, 'H'), c(9, 'S'), c(8, 'H'), c(7, 'S'), c(6, 'H')];
    const full = [c(1, 'S'), c(1, 'H'), c(1, 'D'), null];
    // 1 free cell, 2 empty columns: (1+1) * 2^2 = 8, or 4 onto an empty column.
    const filler = [[c(2, 'C')], [c(2, 'D')], [c(3, 'C')], [c(3, 'D')]];
    const s = board([run, [c(11, 'C')], ...filler], { cells: full });
    expect(maxMovable(s, false)).toBe(8);
    expect(maxMovable(s, true)).toBe(4);
    const tight = { ...s, tableau: s.tableau.map((p, i) => (i >= 6 ? [c(13, 'C')] : p)) };
    // 1 free cell, no empty columns: 2 cards at most.
    expect(maxMovable(tight, false)).toBe(2);
    expect(moveCards(tight, { kind: 'tableau', index: 0, cardIndex: 0 }, { kind: 'tableau', index: 1 })).toBeNull();
    expect(moveCards(tight, { kind: 'tableau', index: 0, cardIndex: 3 }, { kind: 'tableau', index: 1 })).toBeNull();
    const roomy = { ...tight, cells: [null, null, null, null] };
    // 4 free cells: 5 cards.
    const moved = moveCards(roomy, { kind: 'tableau', index: 0, cardIndex: 0 }, { kind: 'tableau', index: 1 })!;
    expect(moved.tableau[1].length).toBe(6);
    expect(moved.moves).toBe(1);
  });

  it('builds foundations up by suit', () => {
    const s = board([[c(2, 'H')], [c(2, 'S')]], { foundations: [[c(1, 'H')], [], [], []] });
    expect(moveCards(s, { kind: 'tableau', index: 0, cardIndex: 0 }, { kind: 'foundation', index: 0 })).not.toBeNull();
    expect(moveCards(s, { kind: 'tableau', index: 1, cardIndex: 0 }, { kind: 'foundation', index: 0 })).toBeNull();
  });
});

describe('tap to play', () => {
  it('sends a card home first, then onto a column, then into a free cell', () => {
    const home = board([[c(1, 'S')]]);
    expect(smartMove(home, { kind: 'tableau', index: 0, cardIndex: 0 })!.foundations.some((p) => p.length === 1)).toBe(true);
    const col = board([[c(4, 'H'), c(9, 'S')], [c(10, 'D')]]);
    expect(smartMove(col, { kind: 'tableau', index: 0, cardIndex: 1 })!.tableau[1].map(label)).toEqual(['10D', '9S']);
    const full = board(Array.from({ length: 8 }, (_, i) => [c(13, i % 2 ? 'S' : 'C'), c(5 + (i % 3), 'D')]));
    const cell = smartMove(full, { kind: 'tableau', index: 0, cardIndex: 1 })!;
    expect(cell.cells[0]?.id).toBe('5D');
  });

  it('doesn\'t move a whole column to an empty one', () => {
    const s = board([[c(9, 'S'), c(8, 'H')]], { cells: [c(1, 'S'), c(1, 'H'), c(1, 'D'), c(1, 'C')] });
    expect(smartMove(s, { kind: 'tableau', index: 0, cardIndex: 0 })).toBeNull();
  });
});

describe('auto-move to foundations', () => {
  it('plays Aces and 2s at once', () => {
    const s = board([[c(5, 'S'), c(2, 'H')], [c(1, 'H')]]);
    const after = autoplayAll(s);
    expect(after.foundations.flat().map(label)).toEqual(['AH', '2H']);
    expect(after.moves).toBe(0);
  });

  it('holds a card back while an opposite-colour card might still need it', () => {
    // 3♥ can go once both black 2s are home, but 4♥ waits while a black 3
    // might still need it to land on.
    const s = board([[c(3, 'H')], [c(4, 'H')], [c(3, 'S')]], {
      foundations: [pile('H', 2), pile('S', 2), pile('C', 2), []],
    });
    const after = autoplayAll(s);
    expect(after.foundations[0].length).toBe(3); // 3♥ goes: both black foundations are at 2
    expect(after.tableau[1].map(label)).toEqual(['4H']); // 4♥ waits for the black 3s
  });

  it('returns null when nothing is safe', () => {
    expect(autoplayStep(board([[c(9, 'S')]]))).toBeNull();
  });
});

describe('finishing', () => {
  it('offers auto-finish once every column runs downhill, and it wins', () => {
    let s = nearlyWonGame();
    expect(canAutoComplete(s)).toBe(true);
    for (let i = 0; i < 60 && !isWon(s); i++) s = finishStep(s)!;
    expect(isWon(s)).toBe(true);
    expect(s.moves).toBe(52);
  });

  it('doesn\'t offer it while a high card is buried', () => {
    expect(canAutoComplete(board([[c(2, 'S'), c(9, 'H')]]))).toBe(false);
    expect(canAutoComplete(newGame(1))).toBe(false);
  });

  it('spots a board with no moves left', () => {
    const cols = Array.from({ length: 8 }, (_, i) => [c(13, 'S'), c(3 + i, i % 2 ? 'H' : 'D')]);
    const cells = [c(12, 'C'), c(12, 'S'), c(11, 'C'), c(11, 'S')];
    expect(isStuck(board(cols, { cells }))).toBe(true);
    expect(isStuck(board(cols))).toBe(false);
  });
});

describe('share text', () => {
  it('reports a win, and progress by suit otherwise', () => {
    const won = shareText({ game: { ...nearlyWonGame(), moves: 88 }, seed: 617, daily: null, won: true, ms: 125000, undos: 0, url: 'u' });
    expect(won).toBe('FreeCell #617\n✅ Solved in 88 moves · 2:05 · no undos\nu');
    const part = shareText({
      game: board([], { foundations: [pile('S', 3), pile('H', 1), [], []], moves: 1 }),
      seed: 1,
      daily: '2026-12-29',
      won: false,
      ms: 0,
      undos: 2,
      url: 'u',
    });
    expect(part).toBe('FreeCell Daily 2026-12-29\n🃏 4/52 cards home · 1 move · 2 undos\n♠3 ♥1 ♦0 ♣0\nu');
  });
});

describe('random play never breaks the rules', () => {
  it('keeps all 52 cards and valid columns through many random moves', () => {
    for (const seed of [1, 617, 11982, 31999]) {
      let s = autoplayAll(newGame(seed));
      let r = seed;
      const rand = (n: number) => {
        r = (r * 1103515245 + 12345) % 2147483648;
        return r % n;
      };
      for (let step = 0; step < 300; step++) {
        const options: GameState[] = [];
        const sources = [
          ...s.cells.map((_, index) => ({ kind: 'cell' as const, index })),
          ...s.tableau.flatMap((p, index) => p.map((_, cardIndex) => ({ kind: 'tableau' as const, index, cardIndex }))),
        ];
        for (const src of sources) {
          for (let i = 0; i < 8; i++) {
            for (const dst of [{ kind: 'tableau' as const, index: i }, ...(i < 4 ? [{ kind: 'cell' as const, index: i }, { kind: 'foundation' as const, index: i }] : [])]) {
              const next = moveCards(s, src, dst);
              if (next) options.push(next);
            }
          }
        }
        if (options.length === 0) break;
        s = autoplayAll(options[rand(options.length)]);
        const total = s.cells.filter(Boolean).length + s.foundations.flat().length + s.tableau.flat().length;
        expect(total).toBe(52);
        expect(new Set([...s.cells.filter(Boolean), ...s.foundations.flat(), ...s.tableau.flat()].map((x) => x!.id)).size).toBe(52);
        expect(s.foundations.every((p) => p.every((x, i) => x.rank === i + 1 && x.suit === p[0].suit))).toBe(true);
      }
    }
  });
});
