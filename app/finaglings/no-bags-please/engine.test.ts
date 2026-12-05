import { describe, expect, it } from 'vitest';
import {
  CUSTOMERS_PER_DAY,
  DAY_SECONDS,
  EXPENSES,
  FEATURED,
  FREE_WRITE_UPS,
  ITEMS,
  ITEM_BY_ID,
  LAST_DAY,
  MEMOS,
  PAY_PER_CORRECT,
  PEEK_SECONDS,
  STARTING_SAVINGS,
  WRITE_UP_FINE,
  createQueue,
  currentCustomer,
  decide,
  expectedDecision,
  formatClock,
  newGame,
  nextDay,
  peek,
  rulesForDay,
  startShift,
  tick,
} from './engine';
import type { Decision, GameState } from './engine';

const verdicts = (id: string) => [1, 2, 3, 4, 5].map((day) => expectedDecision(ITEM_BY_ID[id], day).decision);

/** Answer every customer of the day, right or wrong. */
function playDay(state: GameState, right: boolean): GameState {
  let s = state.phase === 'memo' ? startShift(state) : state;
  while (s.phase === 'booth') {
    const c = currentCustomer(s)!;
    const want = expectedDecision(ITEM_BY_ID[c.itemId], s.day).decision;
    const wrong: Decision = want === 'wave' ? 'check' : 'wave';
    s = decide(s, right ? want : wrong);
  }
  return s;
}

describe('expectedDecision', () => {
  it('cello in a case: a bag on day 1, an important non-bag from day 2', () => {
    expect(verdicts('cello')).toEqual(['check', 'wave', 'wave', 'wave', 'wave']);
  });

  it('a gig bag holding a guitar is protecting an instrument, an empty or grocery one is a bag', () => {
    expect(verdicts('guitar-gig-bag')).toEqual(['check', 'wave', 'wave', 'wave', 'wave']);
    expect(verdicts('empty-gig-bag').slice(1)).toEqual(['check', 'check', 'check', 'check']);
    expect(verdicts('grocery-gig-bag').slice(1)).toEqual(['check', 'check', 'check', 'check']);
  });

  it('grand piano gets in until the wheels policy', () => {
    expect(verdicts('piano')).toEqual(['wave', 'wave', 'deny', 'deny', 'deny']);
  });

  it('rolling suitcase is a bag, then a vehicle', () => {
    expect(verdicts('suitcase')).toEqual(['check', 'check', 'deny', 'deny', 'deny']);
  });

  it('concert harp and upright bass are too tall from day 4', () => {
    expect(verdicts('harp')).toEqual(['wave', 'wave', 'wave', 'deny', 'deny']);
    expect(verdicts('upright-bass')).toEqual(['wave', 'wave', 'wave', 'deny', 'deny']);
  });

  it("bagpipes: not a bag until it's in the name", () => {
    expect(verdicts('bagpipes')).toEqual(['wave', 'wave', 'wave', 'check', 'check']);
  });

  it('a worn drum kit is never a bag', () => {
    expect(verdicts('drum-kit')).toEqual(['wave', 'wave', 'wave', 'wave', 'wave']);
  });

  it('bag of milk is a bag until Dairy wins the appeal', () => {
    expect(verdicts('milk')).toEqual(['check', 'check', 'check', 'check', 'wave']);
  });

  it('the humming hockey bag is denied even though it holds an instrument', () => {
    expect(expectedDecision(ITEM_BY_ID['cello-hockey-bag'], 5).decision).toBe('deny');
  });

  it('every verdict has a reason', () => {
    for (const item of ITEMS) for (let d = 1; d <= LAST_DAY; d++) expect(expectedDecision(item, d).reason).toBeTruthy();
  });
});

describe('rules and memos', () => {
  it('every day has a memo, and the rulebook only grows', () => {
    for (let d = 1; d <= LAST_DAY; d++) {
      expect(MEMOS[d]).toBeDefined();
      expect(rulesForDay(d).length).toBeGreaterThan(d > 1 ? rulesForDay(d - 1).length : 0);
    }
  });
});

describe('createQueue', () => {
  it('is deterministic for a seed', () => {
    expect(createQueue(3, 42)).toEqual(createQueue(3, 42));
    expect(createQueue(3, 42)).not.toEqual(createQueue(3, 43));
  });

  it("has the day's size, its featured items, and only items that are allowed yet", () => {
    for (let day = 1; day <= LAST_DAY; day++) {
      for (const seed of [1, 2, 3, 99, 12345]) {
        const q = createQueue(day, seed);
        expect(q).toHaveLength(CUSTOMERS_PER_DAY[day]);
        const ids = q.map((c) => c.itemId);
        for (const f of FEATURED[day]) expect(ids).toContain(f);
        for (const id of ids) expect(ITEM_BY_ID[id].minDay).toBeLessThanOrEqual(day);
        for (const c of q) expect(ITEM_BY_ID[c.itemId].claims).toContain(c.claim);
      }
    }
  });

  it('the cello smuggler only shows up on the last day', () => {
    for (let day = 1; day < LAST_DAY; day++) expect(createQueue(day, 7).some((c) => c.itemId === 'cello-hockey-bag')).toBe(false);
  });
});

describe('a shift', () => {
  it('starts with the memo, then the booth', () => {
    const s = newGame(1);
    expect(s.phase).toBe('memo');
    expect(currentCustomer(s)).toBeNull();
    expect(startShift(s).phase).toBe('booth');
  });

  it('pays for correct calls and writes up wrong ones', () => {
    let s = startShift(newGame(5));
    const c = currentCustomer(s)!;
    const want = expectedDecision(ITEM_BY_ID[c.itemId], 1).decision;
    s = decide(s, want);
    expect(s.earned).toBe(PAY_PER_CORRECT);
    expect(s.last?.correct).toBe(true);
    s = decide(s, 'deny'); // nothing should be denied on day 1
    expect(s.writeUps).toBe(1);
    expect(s.last?.correct).toBe(false);
    expect(s.last?.fined).toBe(false);
  });

  it('fines write-ups past the free ones', () => {
    let s = startShift(newGame(5));
    for (let i = 0; i < FREE_WRITE_UPS + 2; i++) s = decide(s, 'deny');
    expect(s.writeUps).toBe(FREE_WRITE_UPS + 2);
    expect(s.fines).toBe(2 * WRITE_UP_FINE);
  });

  it('peeking costs time, once, and only for carryalls', () => {
    let s = startShift(newGame(5));
    while (!ITEM_BY_ID[currentCustomer(s)!.itemId].carryall) s = decide(s, 'wave');
    const before = s.clock;
    s = peek(s);
    expect(s.peeked).toBe(true);
    expect(s.clock).toBe(before + PEEK_SECONDS);
    expect(peek(s).clock).toBe(s.clock);
    s = decide(s, 'check');
    expect(s.peeked).toBe(false);
  });

  it('closes at 9 PM and counts the customers left in line', () => {
    let s = startShift(newGame(5));
    s = decide(s, 'check');
    s = tick(s, DAY_SECONDS + 10);
    expect(s.phase).toBe('ledger');
    expect(s.ledger?.served).toBe(1);
    expect(s.ledger?.missed).toBe(CUSTOMERS_PER_DAY[1] - 1);
  });

  it('closes when the line is empty and settles the books', () => {
    const s = playDay(newGame(5), true);
    expect(s.phase).toBe('ledger');
    const spent = EXPENSES[1].reduce((a, e) => a + e.amount, 0);
    expect(s.savings).toBe(STARTING_SAVINGS + CUSTOMERS_PER_DAY[1] * PAY_PER_CORRECT - spent);
  });
});

describe('the run', () => {
  it('a perfect guard makes Employee of the Month', () => {
    let s = newGame(11);
    for (let d = 1; d <= LAST_DAY; d++) {
      s = playDay(s, true);
      s = nextDay(s);
    }
    expect(s.phase).toBe('won');
    expect(s.totalWrong).toBe(0);
  });

  it('a guard who gets everything wrong is fired', () => {
    let s = playDay(newGame(11), false);
    s = nextDay(s);
    expect(s.phase).toBe('fired');
  });

  it('the next day resets the shift but keeps the savings', () => {
    let s = playDay(newGame(11), true);
    const savings = s.savings;
    s = nextDay(s);
    expect(s).toMatchObject({ day: 2, phase: 'memo', index: 0, clock: 0, earned: 0, writeUps: 0, savings });
  });
});

describe('formatClock', () => {
  it('runs 9 AM to 9 PM', () => {
    expect(formatClock(0)).toBe('9:00 AM');
    expect(formatClock(DAY_SECONDS / 4)).toBe('12:00 PM');
    expect(formatClock(DAY_SECONDS)).toBe('9:00 PM');
  });
});
