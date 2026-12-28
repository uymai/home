import { describe, expect, it } from 'vitest';
import {
  BRACE_BONUS,
  CLEAN_STEAL_MARGIN,
  FORWARD_FREE_STEPS,
  FREEZE_AFTER_TURNS,
  JUST_WON_BONUS,
  MISSED_CHECK_MOVEMENT,
  GOALS_TO_WIN,
  KNOCKED_LOOSE_CELLS,
  canBrace,
  isOffside,
  skateRoutes,
  DEFENSE_FAR_STEP_COST,
  carrierOf,
  checkContest,
  createInitialState,
  legsBonus,
  legalSteps,
  movementDie,
  oneTimerChance,
  oneTimerContests,
  passContest,
  profileOf,
  reduceGameState,
  shotContest,
  stepCost,
  turnsUntilFrozen,
} from './engine';
import { contestChance } from './dice';
import { distanceInCells, isInCrease, isNetCell, isPlayableCell } from './rink';
import { Setup, board } from './testBoard';
import { Contest, Direction, GameAction, GameState, Position, Team } from './types';

const find = (state: GameState, id: string) => state.skaters.find((skater) => skater.id === id)!;

// Tries seeds until the action comes out the way the test needs.
function untilOutcome(setup: Setup, action: GameAction, wanted: (state: GameState) => boolean): GameState {
  for (let i = 0; i < 500; i += 1) {
    const next = reduceGameState(board({ ...setup, seed: `try-${i}` }), action);
    if (wanted(next)) return next;
  }
  throw new Error('No seed produced the wanted outcome');
}

function expectSaneBoard(state: GameState) {
  const cells = state.skaters.map((skater) => `${skater.position.col},${skater.position.row}`);
  expect(new Set(cells).size).toBe(cells.length);
  for (const skater of state.skaters) {
    expect(isPlayableCell(skater.position.col, skater.position.row)).toBe(true);
    expect(isNetCell(skater.position)).toBe(false);
    const inOwnCrease = isInCrease(skater.position, skater.team);
    expect(inOwnCrease).toBe(skater.profileId === 'goalie');
  }
  expect(isPlayableCell(state.puck.position.col, state.puck.position.row)).toBe(true);
  expect(isNetCell(state.puck.position)).toBe(false);
  const carrier = carrierOf(state);
  if (carrier) expect(state.puck.position).toEqual(carrier.position);
  if (carrier) expect(isOffside(state, carrier)).toBe(false);
  expect(state.points).toBeGreaterThanOrEqual(0);
}

describe('createInitialState', () => {
  it('lines up two mirrored teams of six for a faceoff', () => {
    const state = createInitialState('a-seed');
    expect(state.phase).toBe('faceoff');
    expect(state.score).toEqual({ home: 0, away: 0 });
    for (const team of ['home', 'away'] as const) {
      const profiles = state.skaters.filter((skater) => skater.team === team).map((skater) => skater.profileId);
      expect(profiles.sort()).toEqual(['center', 'defense', 'defense', 'goalie', 'wing', 'wing']);
    }
    for (const skater of state.skaters.filter((entry) => entry.team === 'home')) {
      const twin = find(state, skater.id.replace('home', 'away'));
      expect(twin.position).toEqual({ col: 40 - skater.position.col, row: skater.position.row });
    }
    expectSaneBoard(state);
  });

  it('gives each profile a different set of dice', () => {
    const state = createInitialState('a-seed');
    const dice = ['home-c', 'home-lw', 'home-ld', 'home-g'].map((id) => JSON.stringify(profileOf(find(state, id)).dice));
    expect(new Set(dice).size).toBe(4);
  });
});

describe('faceoff', () => {
  it('gives the puck and the first turn to whichever center rolled higher', () => {
    const winners = new Set<Team>();
    for (let i = 0; i < 40; i += 1) {
      const state = reduceGameState(createInitialState(`drop-${i}`), { type: 'drop-puck' });
      const { home, away } = state.faceoffRolls!;
      expect(home).not.toBe(away);
      const winner: Team = home > away ? 'home' : 'away';
      expect(state.turn).toBe(winner);
      expect(state.puck.carrierId).toBe(`${winner}-c`);
      expect(state.phase).toBe('roll');
      winners.add(winner);
    }
    expect(winners.size).toBe(2);
  });

  it('is the only thing you can do before the puck drops', () => {
    const state = createInitialState('a-seed');
    expect(reduceGameState(state, { type: 'roll' })).toBe(state);
    expect(reduceGameState(state, { type: 'end-turn' })).toBe(state);
  });
});

describe('rolling for movement', () => {
  // Rolls the same moment with many seeds, and returns the lowest and highest results.
  const range = (ready: GameState) => {
    const rolls = Array.from({ length: 400 }, (_, i) => reduceGameState({ ...ready, rngState: i * 7919 }, { type: 'roll' }).roll!);
    return [Math.min(...rolls), Math.max(...rolls)];
  };

  it('uses a d10 right after a faceoff and a d20 on every other turn', () => {
    const afterFaceoff = reduceGameState(createInitialState('dice'), { type: 'drop-puck' });
    expect(movementDie(afterFaceoff)).toBe(10);
    expect(range(afterFaceoff)).toEqual([1, 10]);

    const nextTurn = reduceGameState(reduceGameState(afterFaceoff, { type: 'roll' }), { type: 'end-turn' });
    expect(movementDie(nextTurn)).toBe(20);
    expect(range(nextTurn)).toEqual([1, 20]);
  });

  it('rolls into a pool the whole team shares, once per turn', () => {
    const ready = reduceGameState(createInitialState('roll'), { type: 'drop-puck' });
    const rolled = reduceGameState(ready, { type: 'roll' });
    expect(rolled.phase).toBe('skate');
    expect(rolled.points).toBeGreaterThanOrEqual(1);
    expect(rolled.roll).toBe(rolled.points);
    expect(reduceGameState(rolled, { type: 'roll' })).toBe(rolled);
  });
});

describe('skating', () => {
  it('spends forwards free steps before touching the pool', () => {
    let state = board({ points: 5 });
    for (let i = 0; i < FORWARD_FREE_STEPS; i += 1) {
      state = reduceGameState(state, { type: 'step', skaterId: 'home-lw', direction: 'W' });
      expect(state.points).toBe(5);
    }
    state = reduceGameState(state, { type: 'step', skaterId: 'home-lw', direction: 'W' });
    expect(state.points).toBe(4);
  });

  it('lets one roll move as many different players as you like', () => {
    let state = board({ points: 4 });
    const before = state;
    for (const skaterId of ['home-ld', 'home-rd', 'home-g']) {
      state = reduceGameState(state, { type: 'step', skaterId, direction: 'E' });
      expect(find(state, skaterId).position.col).toBe(find(before, skaterId).position.col + 1);
    }
    expect(state.points).toBe(1);
  });

  it('charges defensemen double past the red line, and only them', () => {
    const state = board({ points: 5, at: { 'home-ld': { col: 20, row: 2 }, 'away-ld': { col: 20, row: 4 } } });
    expect(stepCost(find(state, 'home-ld'), { col: 21, row: 2 })).toBe(2);
    expect(stepCost(find(state, 'home-ld'), { col: 19, row: 2 })).toBe(1);
    expect(stepCost(find(state, 'away-ld'), { col: 19, row: 4 })).toBe(2);
    const next = reduceGameState(state, { type: 'step', skaterId: 'home-ld', direction: 'E' });
    expect(next.points).toBe(3);
  });

  it('will not let a defenseman cross without the points for it', () => {
    const state = board({ points: 1, at: { 'home-ld': { col: 20, row: 2 } } });
    expect(reduceGameState(state, { type: 'step', skaterId: 'home-ld', direction: 'E' })).toBe(state);
  });

  it('refuses boards, nets, other players, the crease and the other team', () => {
    const state = board({
      at: {
        'home-lw': { col: 20, row: 0 },
        'home-rw': { col: 21, row: 0 },
        'home-ld': { col: 1, row: 7 },
        'home-rd': { col: 4, row: 8 },
      },
    });
    const refused: GameAction[] = [
      { type: 'step', skaterId: 'home-lw', direction: 'N' },
      { type: 'step', skaterId: 'home-lw', direction: 'E' },
      { type: 'step', skaterId: 'home-ld', direction: 'S' },
      { type: 'step', skaterId: 'home-rd', direction: 'W' },
      { type: 'step', skaterId: 'away-c', direction: 'E' },
    ];
    for (const action of refused) expect(reduceGameState(state, action)).toBe(state);
  });

  it('keeps the goalie in the crease', () => {
    const state = board({ points: 10 });
    const out = reduceGameState(state, { type: 'step', skaterId: 'home-g', direction: 'E' });
    expect(find(out, 'home-g').position).toEqual({ col: 3, row: 8 });
    expect(reduceGameState(out, { type: 'step', skaterId: 'home-g', direction: 'E' })).toBe(out);
  });

  it('carries the puck along, and scoops up a loose one', () => {
    const carrying = reduceGameState(board({ carrier: 'home-c' }), { type: 'step', skaterId: 'home-c', direction: 'N' });
    expect(carrying.puck).toMatchObject({ carrierId: 'home-c', position: { col: 19, row: 7 } });
    const scooped = reduceGameState(board({ puckAt: { col: 20, row: 8 } }), { type: 'step', skaterId: 'home-c', direction: 'E' });
    expect(scooped.puck.carrierId).toBe('home-c');
  });
});

describe('skating to a spot', () => {
  const routeTo = (state: GameState, skaterId: string, { col, row }: Position) =>
    skateRoutes(state, skaterId).find(({ to }) => to.col === col && to.row === row);

  it('gets there in one go, for the same price as stepping', () => {
    const state = board({ points: 10, at: { 'home-lw': { col: 12, row: 3 } } });
    const to = { col: 17, row: 5 };
    // Five steps, the first two of them free.
    expect(routeTo(state, 'home-lw', to)!.cost).toBe(3);
    const next = reduceGameState(state, { type: 'skate', skaterId: 'home-lw', to });
    expect(find(next, 'home-lw')).toMatchObject({ position: to, freeSteps: 0 });
    expect(next.points).toBe(7);
  });

  it('offers exactly the next squares a single step could reach', () => {
    const state = board({ points: 1, at: { 'home-ld': { col: 20, row: 3 } } });
    // One point, and past the red line costs a defenseman two.
    expect(skateRoutes(state, 'home-ld')).toHaveLength(legalSteps(state, 'home-ld').length);
    expect(routeTo(state, 'home-ld', { col: 21, row: 3 })).toBeUndefined();
  });

  it('goes around players instead of through them', () => {
    const wall = { 'away-c': { col: 15, row: 2 }, 'away-lw': { col: 15, row: 3 }, 'away-rw': { col: 15, row: 4 } };
    const state = board({ points: 12, at: { 'home-ld': { col: 14, row: 3 }, ...wall } });
    expect(routeTo(state, 'home-ld', { col: 16, row: 3 })!.cost).toBe(4);
  });

  it('charges a defenseman double for the part past the red line', () => {
    const state = board({ points: 12, at: { 'home-ld': { col: 18, row: 3 } } });
    expect(routeTo(state, 'home-ld', { col: 22, row: 5 })!.cost).toBe(2 + 2 * DEFENSE_FAR_STEP_COST);
  });

  it('picks the cheapest of several equally short ways there', () => {
    const cost = (from: Position, to: Position) => routeTo(board({ points: 12, at: { 'home-ld': from } }), 'home-ld', to)!.cost;
    // Five steps either way. Heading out over the red line, cross it last; coming back, first.
    expect(cost({ col: 20, row: 2 }, { col: 21, row: 7 })).toBe(4 + DEFENSE_FAR_STEP_COST);
    expect(cost({ col: 21, row: 2 }, { col: 20, row: 7 })).toBe(5);
  });

  it('picks up a loose puck at the end, and carries one along', () => {
    const state = board({ points: 10, puckAt: { col: 16, row: 3 }, at: { 'home-ld': { col: 12, row: 3 } } });
    const scooped = reduceGameState(state, { type: 'skate', skaterId: 'home-ld', to: { col: 16, row: 3 } });
    expect(scooped.puck.carrierId).toBe('home-ld');
    const carried = reduceGameState(scooped, { type: 'skate', skaterId: 'home-ld', to: { col: 18, row: 5 } });
    expect(carried.puck.position).toEqual({ col: 18, row: 5 });
  });

  it('takes the straightest of several equally cheap ways', () => {
    const state = board({ carrier: 'home-ld', points: 12, at: { 'home-ld': { col: 8, row: 3 } } });
    // Any zigzag of six steps would cost the same.
    expect(routeTo(state, 'home-ld', { col: 14, row: 3 })).toMatchObject({ cost: 6, length: 6 });
  });

  it('never takes a longer way to look tidier, if that costs more points', () => {
    // Straight down the far side of the red line is 5 steps at 2 points. Popping back over the
    // line on the way is a longer skate, but only the last step costs double.
    const state = board({ points: 12, at: { 'home-ld': { col: 21, row: 2 } } });
    expect(routeTo(state, 'home-ld', { col: 21, row: 7 })).toMatchObject({ cost: 4 + DEFENSE_FAR_STEP_COST, length: 3 + 2 * Math.SQRT2 });
  });

  it('strands nobody offside if an equally cheap way does not', () => {
    // Around an opponent on the blue line, on either side of it. Tried for both teams.
    const home = board({ carrier: 'home-c', points: 10, at: { 'home-c': { col: 26, row: 5 }, 'away-c': { col: 26, row: 6 }, 'home-lw': { col: 32, row: 3 } } });
    const away = board({ turn: 'away', carrier: 'away-c', points: 10, at: { 'away-c': { col: 14, row: 5 }, 'home-c': { col: 14, row: 6 }, 'away-lw': { col: 8, row: 3 } } });
    expect(routeTo(home, 'home-c', { col: 26, row: 7 })).toMatchObject({ cost: 0, offside: [] });
    expect(routeTo(away, 'away-c', { col: 14, row: 7 })).toMatchObject({ cost: 0, offside: [] });
  });

  it('lets an offside skater touch up at the blue line and come back for a loose puck', () => {
    const state = board({ points: 8, puckAt: { col: 29, row: 7 }, at: { 'home-lw': { col: 28, row: 4 } } });
    const early = { ...state, skaters: state.skaters.map((skater) => (skater.id === 'home-lw' ? { ...skater, offside: true } : skater)) };
    const route = routeTo(early, 'home-lw', { col: 29, row: 7 });
    expect(route).toMatchObject({ offside: [] });
    expect(route!.arrival.puck.carrierId).toBe('home-lw');
    expect(route!.cost).toBeGreaterThan(routeTo(early, 'home-lw', { col: 28, row: 7 })!.cost);
    // Too few points to go out and back in, so no puck.
    expect(routeTo({ ...early, points: 2 }, 'home-lw', { col: 29, row: 7 })).toBeUndefined();
  });

  it('refuses anywhere out of reach, and anyone who is not yours', () => {
    const state = board({ points: 3 });
    expect(reduceGameState(state, { type: 'skate', skaterId: 'home-ld', to: { col: 35, row: 8 } })).toBe(state);
    expect(reduceGameState(state, { type: 'skate', skaterId: 'home-ld', to: find(state, 'home-ld').position })).toBe(state);
    expect(skateRoutes(state, 'away-ld')).toEqual([]);
    expect(skateRoutes({ ...state, phase: 'roll' }, 'home-ld')).toEqual([]);
  });

  it('warns who each spot would put offside: the skater, or the teammates a carrier leaves behind', () => {
    const state = board({ carrier: 'home-c', points: 10, at: { 'home-c': { col: 27, row: 8 }, 'home-lw': { col: 32, row: 3 }, 'home-rw': { col: 24, row: 14 } } });
    expect(routeTo(state, 'home-c', { col: 26, row: 8 })!.offside).toEqual([]);
    expect(routeTo(state, 'home-c', { col: 25, row: 8 })!.offside).toEqual(['LW']);
    expect(routeTo(state, 'home-rw', { col: 27, row: 14 })!.offside).toEqual([]);
    const outside = board({ carrier: 'home-c', points: 10, at: { 'home-c': { col: 22, row: 8 }, 'home-rw': { col: 24, row: 14 } } });
    expect(routeTo(outside, 'home-rw', { col: 25, row: 14 })!.offside).toEqual([]);
    expect(routeTo(outside, 'home-rw', { col: 27, row: 14 })!.offside).toEqual(['RW']);
    // Not the left wing, who is offside already.
    const oneAlready = board({ carrier: 'home-c', points: 10, at: { 'home-c': { col: 22, row: 8 }, 'home-lw': { col: 32, row: 3 }, 'home-rw': { col: 24, row: 14 } } });
    expect(routeTo(oneAlready, 'home-rw', { col: 27, row: 14 })!.offside).toEqual(['RW']);
    // Nor an opponent: bringing the puck into your own end can put their forwards offside too.
    const theirs = board({ carrier: 'home-c', points: 10, at: { 'home-c': { col: 13, row: 8 }, 'away-lw': { col: 10, row: 3 } } });
    const out = routeTo(theirs, 'home-c', { col: 16, row: 8 })!;
    expect(find(out.arrival, 'away-lw').offside).toBe(true);
    expect(out.offside).toEqual([]);
  });
});

describe('undoing a skate', () => {
  const start = board({ points: 10, puckAt: { col: 16, row: 3 }, at: { 'home-ld': { col: 12, row: 3 } } });

  it('takes back one move at a time, points and puck included', () => {
    const once = reduceGameState(start, { type: 'skate', skaterId: 'home-ld', to: { col: 16, row: 3 } });
    const twice = reduceGameState(once, { type: 'step', skaterId: 'home-ld', direction: 'E' });
    expect(reduceGameState(twice, { type: 'undo' })).toEqual(once);
    const back = reduceGameState(reduceGameState(twice, { type: 'undo' }), { type: 'undo' });
    expect(back).toEqual(start);
    expect(reduceGameState(back, { type: 'undo' })).toBe(back);
  });

  it('stops at anything that rolled dice or changed whose turn it is', () => {
    const cannotTakeBack = (state: GameState, action: GameAction) => {
      const next = reduceGameState(state, action);
      expect(next).not.toBe(state);
      expect(reduceGameState(next, { type: 'undo' })).toBe(next);
    };
    const step = (state: GameState, skaterId: string) => reduceGameState(state, { type: 'step', skaterId, direction: 'W' });

    const carrying = step(board({ carrier: 'home-c', points: 10, at: { 'home-c': { col: 34, row: 6 }, 'home-lw': { col: 33, row: 11 } } }), 'home-c');
    expect(carrying.undo).not.toBeNull();
    for (const action of [
      { type: 'pass', targetId: 'home-ld' },
      { type: 'brace' },
      { type: 'shoot' },
      { type: 'one-timer', targetId: 'home-lw' },
      { type: 'end-turn' },
    ] as GameAction[]) {
      cannotTakeBack(carrying, action);
    }
    cannotTakeBack(step(board({ carrier: 'away-c', at: { 'home-c': { col: 22, row: 8 }, 'away-c': { col: 20, row: 8 } } }), 'home-c'), { type: 'check', skaterId: 'home-c' });
    cannotTakeBack(reduceGameState(carrying, { type: 'end-turn' }), { type: 'roll' });
  });
});

describe('fresh legs', () => {
  it('never decreases as points go up', () => {
    for (let points = 1; points <= 20; points += 1) {
      expect(legsBonus(points)).toBeGreaterThanOrEqual(legsBonus(points - 1));
    }
    expect(legsBonus(20)).toBeGreaterThan(legsBonus(1));
  });
});

describe('checking', () => {
  const setup: Setup = { carrier: 'away-c', at: { 'away-c': { col: 20, row: 8 } }, points: 12 };
  const check: GameAction = { type: 'check', skaterId: 'home-c' };

  it('works better the more movement you have left', () => {
    const chance = (points: number) => contestChance(checkContest(board({ ...setup, points }), 'home-c')!);
    expect(chance(20)).toBeGreaterThan(chance(10));
    expect(chance(10)).toBeGreaterThan(chance(1));
  });

  it('needs an adjacent opposing puck carrier, a point and an unused action', () => {
    expect(checkContest(board(setup), 'home-c')).not.toBeNull();
    expect(checkContest(board(setup), 'home-lw')).toBeNull();
    expect(checkContest(board({ ...setup, points: 0 }), 'home-c')).toBeNull();
    expect(checkContest(board({ ...setup, actionUsed: true }), 'home-c')).toBeNull();
    expect(checkContest(board({ ...setup, carrier: 'home-lw' }), 'home-c')).toBeNull();
    expect(checkContest(board({ ...setup, turn: 'away' }), 'home-c')).toBeNull();
  });

  const margin = ({ lastContest }: GameState) => lastContest!.result.attackTotal - lastContest!.result.defendTotal;
  const isNatural20 = ({ lastContest }: GameState) => lastContest!.result.attackRolls[0].value === 20;

  it('steals the puck cleanly on a big win, knocks it loose on a narrow one, and does nothing on a loss', () => {
    const stolen = untilOutcome(setup, check, (state) => margin(state) >= CLEAN_STEAL_MARGIN);
    expect(stolen.puck).toMatchObject({ carrierId: 'home-c', position: { col: 19, row: 8 } });

    const loose = untilOutcome(setup, check, (state) => state.lastContest!.success && margin(state) < CLEAN_STEAL_MARGIN && !isNatural20(state));
    expect(loose.puck.carrierId).toBeNull();
    expect(distanceInCells(loose.puck.position, { col: 20, row: 8 })).toBeLessThanOrEqual(KNOCKED_LOOSE_CELLS);

    const lost = untilOutcome(setup, check, (state) => !state.lastContest!.success);
    expect(lost.puck.carrierId).toBe('away-c');

    for (const state of [stolen, loose, lost]) {
      expect(state.points).toBe(11);
      expect(state.turn).toBe('home');
      expectSaneBoard(state);
    }
  });

  it('always steals it cleanly on a natural 20', () => {
    // One point against a braced carrier, so a 20 usually wins narrowly or not at all on totals.
    const hard = { ...setup, points: 1 };
    const state = untilOutcome(hard, check, (next) => isNatural20(next) && margin(next) < CLEAN_STEAL_MARGIN);
    expect(state.puck.carrierId).toBe('home-c');
  });

  it('gives you your action back when it works, so a steal can turn into a chance', () => {
    const inTheirEnd: Setup = { carrier: 'away-c', points: 12, at: { 'away-c': { col: 33, row: 8 }, 'home-c': { col: 32, row: 8 } } };
    const stolen = untilOutcome(inTheirEnd, check, (state) => state.puck.carrierId === 'home-c');
    expect(shotContest(stolen)).not.toBeNull();
    expect(shotContest(stolen)!.attack.modifiers.map(({ label }) => label)).not.toContain('Rebound');
    expect(passContest(stolen, 'home-ld')).not.toBeNull();

    const loose = untilOutcome(inTheirEnd, check, (state) => state.puck.carrierId === null);
    expect(loose.actionUsed).toBe(false);

    // The shot is that action, so there isn't another after it.
    const shot = reduceGameState(stolen, { type: 'shoot' });
    expect(shot.phase === 'faceoff' || shot.actionUsed).toBe(true);
  });

  it('uses up your action and hands them extra movement when it misses', () => {
    const missed = untilOutcome(setup, check, (state) => !state.lastContest!.success);
    expect(missed.actionUsed).toBe(true);
    const theirTurn = reduceGameState(missed, { type: 'end-turn' });
    expect(theirTurn.bonusMovement).toBe(MISSED_CHECK_MOVEMENT);
    const rolled = reduceGameState(theirTurn, { type: 'roll' });
    expect(rolled.points).toBe(rolled.roll! + MISSED_CHECK_MOVEMENT);
    expect(rolled.log.at(-1)).toContain(`+${MISSED_CHECK_MOVEMENT}`);
    // Once only.
    const ourTurn = reduceGameState(reduceGameState(rolled, { type: 'end-turn' }), { type: 'roll' });
    expect(ourTurn.points).toBe(ourTurn.roll);
  });

  it('hands out no extra movement when it works', () => {
    const won = untilOutcome(setup, check, (state) => state.lastContest!.success);
    expect(won.bonusMovement).toBe(0);
  });

  it('is harder against a carrier who braced to take the check', () => {
    const state = board(setup);
    const braced = { ...state, skaters: state.skaters.map((s) => (s.id === 'away-c' ? { ...s, braced: true } : s)) };
    expect(contestChance(checkContest(braced, 'home-c')!)).toBeLessThan(contestChance(checkContest(state, 'home-c')!));
    expect(checkContest(braced, 'home-c')!.defend.modifiers).toContainEqual(expect.objectContaining({ value: BRACE_BONUS }));
  });
});

describe('just won the puck', () => {
  const nextToEachOther = { 'home-c': { col: 19, row: 8 }, 'away-c': { col: 20, row: 8 } };
  const steal: Setup = { carrier: 'away-c', at: nextToEachOther, points: 12 };
  const check: GameAction = { type: 'check', skaterId: 'home-c' };

  it('makes the carrier harder to check', () => {
    const bonus = (justWon: boolean) => checkContest(board({ ...steal, justWon }), 'home-c')!.defend.modifiers.find(({ label }) => label === 'Just won it');
    expect(bonus(true)?.value).toBe(JUST_WON_BONUS);
    expect(bonus(false)).toBeUndefined();
  });

  it('comes from a steal, a loose puck or an interception', () => {
    expect(untilOutcome(steal, check, (next) => next.puck.carrierId === 'home-c').puck.justWon).toBe(true);

    const beside = board({ puckAt: { col: 21, row: 8 }, at: { 'home-c': { col: 20, row: 8 }, 'away-c': { col: 25, row: 8 } } });
    expect(reduceGameState(beside, { type: 'step', skaterId: 'home-c', direction: 'E' }).puck).toMatchObject({ carrierId: 'home-c', justWon: true });

    const lane: Setup = { carrier: 'home-c', at: { 'home-c': { col: 14, row: 8 }, 'home-lw': { col: 24, row: 8 }, 'away-c': { col: 19, row: 8 } } };
    const picked = untilOutcome(lane, { type: 'pass', targetId: 'home-lw' }, (next) => next.puck.carrierId === 'away-c');
    expect(picked.puck.justWon).toBe(true);
  });

  it('does not come from picking up a puck your own team lost', () => {
    const missed = untilOutcome({ carrier: 'home-c' }, { type: 'pass', targetId: 'home-lw' }, (next) => next.puck.carrierId === null);
    expect(missed.puck.lostBy).toBe('home');
    const pickUp = (lostBy: Team) =>
      reduceGameState(board({ lostBy, puckAt: { col: 21, row: 8 }, at: { 'home-c': { col: 20, row: 8 }, 'away-c': { col: 25, row: 8 } } }), {
        type: 'step',
        skaterId: 'home-c',
        direction: 'E',
      });
    expect(pickUp('home').puck).toMatchObject({ carrierId: 'home-c', justWon: false });
    expect(pickUp('away').puck).toMatchObject({ carrierId: 'home-c', justWon: true });
    // Knocked off the other team by a check, which is winning it.
    expect(untilOutcome(steal, check, (next) => next.puck.carrierId === null).puck.lostBy).toBe('away');
  });

  it('does not come from a pass between teammates or a faceoff', () => {
    const passed = untilOutcome({ carrier: 'home-c', justWon: true }, { type: 'pass', targetId: 'home-lw' }, (next) => next.lastContest!.success);
    expect(passed.puck).toMatchObject({ carrierId: 'home-lw', justWon: false });
    expect(reduceGameState(createInitialState('draw'), { type: 'drop-puck' }).puck.justWon).toBe(false);
  });

  it('lasts through the other team\'s next turn, and no longer', () => {
    const won = untilOutcome(steal, check, (next) => next.puck.carrierId === 'home-c');
    const theirTurn = reduceGameState(won, { type: 'end-turn' });
    expect(theirTurn.puck.justWon).toBe(true);
    const ourTurn = reduceGameState(reduceGameState(theirTurn, { type: 'roll' }), { type: 'end-turn' });
    expect(ourTurn.turn).toBe('home');
    expect(ourTurn.puck.justWon).toBe(false);
  });
});

describe('bracing', () => {
  it('lasts through the opponent turn and wears off when your next turn starts', () => {
    const ready = board({ carrier: 'home-c' });
    expect(canBrace(ready)).toBe(true);
    let state = reduceGameState(ready, { type: 'brace' });
    expect(find(state, 'home-c').braced).toBe(true);
    expect(state.actionUsed).toBe(true);
    state = reduceGameState(state, { type: 'end-turn' });
    expect(find(state, 'home-c').braced).toBe(true);
    state = reduceGameState(reduceGameState(state, { type: 'roll' }), { type: 'end-turn' });
    expect(find(state, 'home-c').braced).toBe(false);
  });

  it('stops as soon as they lose the puck', () => {
    const braced = reduceGameState(board({ carrier: 'home-c', at: { 'home-c': { col: 19, row: 8 }, 'away-c': { col: 20, row: 8 } } }), { type: 'brace' });
    const theirTurn = { ...reduceGameState(reduceGameState(braced, { type: 'end-turn' }), { type: 'roll' }), points: 20 };
    const taken = Array.from({ length: 100 }, (_, rngState) => reduceGameState({ ...theirTurn, rngState }, { type: 'check', skaterId: 'away-c' })).find(
      (state) => state.puck.carrierId === 'away-c',
    )!;
    expect(find(theirTurn, 'home-c').braced).toBe(true);
    expect(find(taken, 'home-c').braced).toBe(false);
  });

  it('is not on offer to someone who just won the puck, and is that hard to check already', () => {
    expect(canBrace(board({ carrier: 'home-c', justWon: true }))).toBe(false);
  });

  it('needs the puck', () => {
    expect(canBrace(board({ carrier: 'away-c' }))).toBe(false);
    expect(canBrace(board({ carrier: null }))).toBe(false);
  });
});

describe('passing', () => {
  const setup: Setup = { carrier: 'home-c' };
  const pass: GameAction = { type: 'pass', targetId: 'home-lw' };
  const chance = (extra: Setup) => contestChance(passContest(board({ ...setup, ...extra }), 'home-lw')!);

  it('gets harder with distance and with opponents in the lane', () => {
    const near = chance({ at: { 'home-lw': { col: 19, row: 4 } } });
    const far = chance({ at: { 'home-lw': { col: 7, row: 4 } } });
    const covered = chance({ at: { 'home-lw': { col: 19, row: 4 }, 'away-lw': { col: 19, row: 6 } } });
    expect(far).toBeLessThan(near);
    expect(covered).toBeLessThan(near);
  });

  it('counts a defender only once, even when they are beside both players', () => {
    const at = { 'home-c': { col: 20, row: 8 }, 'home-lw': { col: 22, row: 8 }, 'away-c': { col: 21, row: 7 } };
    const { modifiers } = passContest(board({ carrier: 'home-c', at }), 'home-lw')!.defend;
    const value = (label: string) => modifiers.find((modifier) => modifier.label === label)!.value;
    expect(value('Pressure')).toBeGreaterThan(0);
    expect(value('Receiver covered')).toBe(0);
  });

  it('arrives on a success', () => {
    const state = untilOutcome(setup, pass, (next) => next.lastContest!.success);
    expect(state.puck).toMatchObject({ carrierId: 'home-lw', position: find(state, 'home-lw').position });
  });

  it('is picked off by a defender in the lane, or goes loose if nobody is there', () => {
    const failed = (next: GameState) => !next.lastContest!.success;
    const picked = untilOutcome({ ...setup, at: { 'home-lw': { col: 19, row: 4 }, 'away-lw': { col: 19, row: 6 } } }, pass, failed);
    expect(picked.puck.carrierId).toBe('away-lw');
    const loose = untilOutcome({ ...setup, at: { 'home-lw': { col: 7, row: 2 } } }, pass, failed);
    expect(loose.puck.carrierId).toBeNull();
    expectSaneBoard(loose);
  });

  it('only goes to a teammate, and only from your own carrier', () => {
    expect(passContest(board(setup), 'away-c')).toBeNull();
    expect(passContest(board(setup), 'home-c')).toBeNull();
    expect(passContest(board({ carrier: 'away-c' }), 'home-lw')).toBeNull();
  });
});

describe('offside', () => {
  // Home attacks right, so its attacking zone starts at column 26.
  const parked = { 'home-lw': { col: 34, row: 8 } };
  const step = (state: GameState, skaterId: string, direction: Direction) => reduceGameState(state, { type: 'step', skaterId, direction });

  it('stops you passing to someone waiting at the net', () => {
    const state = board({ carrier: 'home-c', at: { 'home-c': { col: 24, row: 8 }, ...parked } });
    expect(isOffside(state, find(state, 'home-lw'))).toBe(true);
    expect(passContest(state, 'home-lw')).toBeNull();
    expect(oneTimerContests(state, 'home-lw')).toBeNull();
    expect(reduceGameState(state, { type: 'pass', targetId: 'home-lw' })).toBe(state);
  });

  it('is not cured by the puck catching up, only by skating back to the blue line', () => {
    let state = board({ carrier: 'home-c', points: 20, at: { 'home-c': { col: 25, row: 8 }, 'home-lw': { col: 27, row: 3 } } });
    state = step(state, 'home-c', 'E');
    expect(find(state, 'home-c').offside).toBe(false);
    expect(passContest(state, 'home-lw')).toBeNull();

    state = step(state, 'home-lw', 'W');
    expect(find(state, 'home-lw').offside).toBe(true);
    state = step(state, 'home-lw', 'W');
    expect(find(state, 'home-lw').offside).toBe(false);
    state = step(state, 'home-lw', 'E');
    expect(find(state, 'home-lw').offside).toBe(false);
    expect(passContest(state, 'home-lw')).not.toBeNull();
  });

  it('never applies to the carrier, or to anyone who follows the puck in', () => {
    let state = board({ carrier: 'home-c', points: 20, at: { 'home-c': { col: 25, row: 8 }, 'home-rw': { col: 25, row: 10 } } });
    expect(find(step(state, 'home-rw', 'E'), 'home-rw').offside).toBe(true);
    state = step(state, 'home-c', 'E');
    state = step(state, 'home-rw', 'E');
    expect(state.skaters.filter(({ offside }) => offside)).toEqual([]);
  });

  it('catches attackers left behind when the puck comes out', () => {
    const state = board({ turn: 'away', carrier: 'away-c', at: { 'away-c': { col: 26, row: 8 }, ...parked } });
    expect(isOffside(state, find(state, 'home-lw'))).toBe(false);
    const cleared = step(state, 'away-c', 'W');
    expect(find(cleared, 'home-lw').offside).toBe(true);
  });

  it('means no picking up a loose puck, but checking is still allowed', () => {
    const base = board({ puckAt: { col: 33, row: 8 }, at: parked });
    const offside = { ...base, skaters: base.skaters.map((skater) => (skater.id === 'home-lw' ? { ...skater, offside: true } : skater)) };
    expect(legalSteps(base, 'home-lw')).toContain('W');
    expect(legalSteps(offside, 'home-lw')).not.toContain('W');

    const beside = { ...offside, puck: { ...offside.puck, carrierId: 'away-ld' }, skaters: offside.skaters.map((skater) => (skater.id === 'away-ld' ? { ...skater, position: { col: 33, row: 8 } } : skater)) };
    expect(checkContest(beside, 'home-lw')).not.toBeNull();
  });

  it('works the same for the other team, attacking left', () => {
    const state = board({ turn: 'away', carrier: 'away-c', at: { 'away-c': { col: 16, row: 8 }, 'away-lw': { col: 6, row: 8 }, 'away-rw': { col: 15, row: 4 } } });
    expect(passContest(state, 'away-lw')).toBeNull();
    expect(passContest(state, 'away-rw')).not.toBeNull();
  });

  it('catches them when a pass takes the puck out, even if it comes straight back in', () => {
    const out = untilOutcome(
      { carrier: 'home-c', points: 20, at: { 'home-c': { col: 28, row: 8 }, 'home-lw': { col: 25, row: 8 }, 'home-rw': { col: 32, row: 12 } } },
      { type: 'pass', targetId: 'home-lw' },
      (next) => next.puck.carrierId === 'home-lw',
    );
    const backIn = step(out, 'home-lw', 'E');
    expect(find(backIn, 'home-rw').offside).toBe(true);
    expect(find(backIn, 'home-c').offside).toBe(true);
    expect(find(backIn, 'home-lw').offside).toBe(false);
  });

  it('is cured for a checker who steals the puck, because now they have it', () => {
    const setup: Setup = { carrier: 'away-c', points: 20, at: { 'away-c': { col: 25, row: 8 }, 'home-lw': { col: 26, row: 8 } } };
    expect(find(board(setup), 'home-lw').offside).toBe(true);
    const stolen = untilOutcome(setup, { type: 'check', skaterId: 'home-lw' }, (next) => next.puck.carrierId === 'home-lw');
    expect(find(stolen, 'home-lw').offside).toBe(false);
  });

  it('does not stop you picking off the other team\'s pass', () => {
    const setup: Setup = {
      turn: 'away',
      carrier: 'away-c',
      at: { 'away-c': { col: 25, row: 8 }, 'home-lw': { col: 26, row: 8 }, 'away-ld': { col: 29, row: 8 }, 'home-c': { col: 10, row: 2 } },
    };
    expect(find(board(setup), 'home-lw').offside).toBe(true);
    const picked = untilOutcome(setup, { type: 'pass', targetId: 'away-ld' }, (next) => next.puck.carrierId === 'home-lw');
    expect(find(picked, 'home-lw').offside).toBe(false);
  });

  it('covers a loose puck just inside the line, unless you cross with it already in the zone', () => {
    // The puck is over the line already, so following it in is fine.
    expect(legalSteps(board({ puckAt: { col: 26, row: 8 }, at: { 'home-lw': { col: 25, row: 8 } } }), 'home-lw')).toContain('E');
    // The puck is on the line and so is the way out: stepping back onto it puts them onside.
    const state = board({ puckAt: { col: 25, row: 8 }, at: { 'home-lw': { col: 26, row: 8 } } });
    expect(find(state, 'home-lw').offside).toBe(true);
    expect(legalSteps(state, 'home-lw')).toContain('W');
  });

  it('is forgotten at a faceoff', () => {
    const state = board({ carrier: 'home-c', turnsHeld: FREEZE_AFTER_TURNS, at: parked });
    const whistle = reduceGameState(state, { type: 'end-turn' });
    expect(whistle.phase).toBe('faceoff');
    expect(whistle.skaters.some((skater) => skater.offside || isOffside(whistle, skater))).toBe(false);
  });
});

describe('passing plays', () => {
  const breakout: Setup = {
    carrier: 'home-ld',
    points: 12,
    at: { 'home-ld': { col: 8, row: 5 }, 'home-c': { col: 17, row: 5 }, 'home-lw': { col: 25, row: 4 }, 'away-c': { col: 20, row: 11 } },
  };
  const toCenter: GameAction = { type: 'pass', targetId: 'home-c' };
  const connected = (state: GameState) => state.lastContest!.success;
  const afterOne = () => untilOutcome(breakout, toCenter, connected);
  // Rolls the same moment with many seeds until the action comes out the way the test needs.
  const until = (state: GameState, action: GameAction, wanted: (next: GameState) => boolean) => {
    for (let i = 0; i < 500; i += 1) {
      const next = reduceGameState({ ...state, rngState: i * 7919 }, action);
      if (wanted(next)) return next;
    }
    throw new Error('No seed produced the wanted outcome');
  };

  it('go from defense to center to winger, a point at a time', () => {
    const second = until(afterOne(), { type: 'pass', targetId: 'home-lw' }, connected);
    expect(second.puck.carrierId).toBe('home-lw');
    expect(second.points).toBe(10);
    expect(second.turn).toBe('home');
  });

  it('let players skate into position between passes, and allow a give-and-go', () => {
    const moved = reduceGameState(afterOne(), { type: 'step', skaterId: 'home-ld', direction: 'E' });
    expect(passContest(moved, 'home-lw')).not.toBeNull();
    expect(until(moved, { type: 'pass', targetId: 'home-ld' }, connected).puck.carrierId).toBe('home-ld');
  });

  // The same three players once they are all in the zone.
  const inZone: Setup = { ...breakout, at: { ...breakout.at, 'home-ld': { col: 27, row: 5 }, 'home-c': { col: 30, row: 11 }, 'home-lw': { col: 33, row: 7 } } };
  const finish: GameAction = { type: 'one-timer', targetId: 'home-lw' };

  it('can finish with a one-timer, but not an ordinary shot or a brace', () => {
    const state = untilOutcome(inZone, toCenter, connected);
    expect(shotContest(state)).toBeNull();
    expect(canBrace(state)).toBe(false);
    expect(oneTimerContests(state, 'home-lw')).not.toBeNull();
    const goal = until(state, finish, (next) => next.score.home === 1);
    expect(goal).toMatchObject({ phase: 'faceoff', passingOpen: false });
  });

  it('end when a pass misses, even if a teammate gets to the loose puck', () => {
    const missed = until(afterOne(), { type: 'pass', targetId: 'home-lw' }, (next) => next.puck.carrierId === null);
    expect(missed.passingOpen).toBe(false);
    const recovered = { ...missed, puck: { ...missed.puck, carrierId: 'home-lw' } };
    expect(passContest(recovered, 'home-c')).toBeNull();
  });

  it('end when the points run out, when a one-timer is stopped, and when the turn is over', () => {
    expect(passContest({ ...afterOne(), points: 0 }, 'home-lw')).toBeNull();
    const saved = until(untilOutcome(inZone, toCenter, connected), finish, (next) => next.lastContest!.kind === 'shot' && !next.lastContest!.success);
    expect(saved.passingOpen).toBe(false);
    expect(reduceGameState(afterOne(), { type: 'end-turn' }).passingOpen).toBe(false);
  });

  it('cannot start once the action went on something else', () => {
    const braced = reduceGameState(board(breakout), { type: 'brace' });
    expect(passContest(braced, 'home-c')).toBeNull();
  });
});

describe('shooting', () => {
  const setup: Setup = { carrier: 'home-c', at: { 'home-c': { col: 32, row: 8 } }, points: 10 };
  const chance = (extra: Setup) => contestChance(shotContest(board({ ...setup, ...extra }))!);

  it('is only allowed from the attacking half, in front of the goal line, and never by a goalie', () => {
    expect(shotContest(board(setup))).not.toBeNull();
    expect(shotContest(board({ carrier: 'home-c' }))).toBeNull();
    expect(shotContest(board({ carrier: 'home-c', at: { 'home-c': { col: 40, row: 8 } } }))).toBeNull();
    expect(shotContest(board({ carrier: 'home-g' }))).toBeNull();
  });

  it('gets harder from further out and with bodies in the lane', () => {
    expect(chance({ at: { 'home-c': { col: 23, row: 8 } } })).toBeLessThan(chance({}));
    expect(chance({ at: { 'home-c': { col: 32, row: 8 }, 'away-ld': { col: 35, row: 8 } } })).toBeLessThan(chance({}));
  });

  it('is harder still from outside the attacking zone, so it pays to carry the puck in', () => {
    const from = (col: number) => shotContest(board({ carrier: 'home-c', at: { 'home-c': { col, row: 8 } } }))!;
    const longShot = (contest: Contest) => contest.defend.modifiers.find(({ label }) => label === 'Long shot')?.value ?? 0;
    expect(longShot(from(26))).toBe(0);
    expect(longShot(from(25))).toBeGreaterThan(0);
    // One step over the line helps by more than one step anywhere else.
    expect(contestChance(from(26)) - contestChance(from(25))).toBeGreaterThan(contestChance(from(27)) - contestChance(from(26)));
  });

  it('gets harder when the goalie is well positioned', () => {
    const wide = { 'home-c': { col: 34, row: 3 } };
    const onAngle = chance({ at: { ...wide, 'away-g': { col: 37, row: 7 } } });
    const caughtOut = chance({ at: { ...wide, 'away-g': { col: 37, row: 9 } } });
    expect(onAngle).toBeLessThan(caughtOut);
  });

  it('scores: one up on the board and back to center ice', () => {
    const state = untilOutcome(setup, { type: 'shoot' }, (next) => next.lastContest!.success);
    expect(state.score).toEqual({ home: 1, away: 0 });
    expect(state.phase).toBe('faceoff');
    expect(state.puck).toMatchObject({ carrierId: null, position: { col: 20, row: 8 } });
    expect(find(state, 'home-c').position).toEqual({ col: 19, row: 8 });
  });

  it('is either held by the goalie or kicked out as a rebound when stopped', () => {
    const held = untilOutcome(setup, { type: 'shoot' }, (next) => next.puck.carrierId === 'away-g');
    const rebound = untilOutcome(setup, { type: 'shoot' }, (next) => next.phase === 'skate' && next.puck.carrierId === null);
    for (const state of [held, rebound]) {
      expect(state.score.home).toBe(0);
      expect(state.turn).toBe('home');
      expectSaneBoard(state);
    }
  });

  it('never leaves a rebound in a crease, where skaters could not reach it', () => {
    for (let i = 0; i < 300; i += 1) {
      const { puck } = reduceGameState(board({ ...setup, seed: `rebound-${i}` }), { type: 'shoot' });
      if (puck.carrierId === null) {
        expect(isInCrease(puck.position, 'home') || isInCrease(puck.position, 'away')).toBe(false);
      }
    }
  });

  it('punishes a goalie who is out of position and rewards one who is square to the shot', () => {
    const position = (goalie: Position) =>
      shotContest(board({ ...setup, at: { 'home-c': { col: 34, row: 3 }, 'away-g': goalie } }))!.defend.modifiers.find(
        (modifier) => modifier.label === 'Goalie position',
      )!.value;
    expect(position({ col: 37, row: 9 })).toBeLessThan(0);
    expect(position({ col: 37, row: 7 })).toBeGreaterThan(0);
  });

  it('ends the game at the winning goal, after which only a new game works', () => {
    let won: GameState | null = null;
    for (let i = 0; i < 500 && !won; i += 1) {
      const state = { ...board({ ...setup, seed: `win-${i}` }), score: { home: GOALS_TO_WIN - 1, away: 0 } };
      const next = reduceGameState(state, { type: 'shoot' });
      if (next.lastContest!.success) won = next;
    }
    expect(won!.phase).toBe('game-over');
    expect(won!.winner).toBe('home');
    expect(reduceGameState(won!, { type: 'drop-puck' })).toBe(won);
    expect(reduceGameState(won!, { type: 'new-game' }).score).toEqual({ home: 0, away: 0 });
  });
});

describe('rebounds', () => {
  const setup: Setup = { carrier: 'home-c', at: { 'home-c': { col: 32, row: 8 } }, points: 12 };
  const isRebound = (state: GameState) => state.phase === 'skate' && state.puck.carrierId === null;
  // Puts a home winger on the loose puck without caring how they got there.
  const scoop = (state: GameState): GameState => ({
    ...state,
    skaters: state.skaters.map((skater) => (skater.id === 'home-lw' ? { ...skater, position: { col: 34, row: 6 } } : skater)),
    puck: { carrierId: 'home-lw', position: { col: 34, row: 6 }, turnsHeld: 0, justWon: true, lostBy: null },
  });
  const rebound = () => scoop(untilOutcome(setup, { type: 'shoot' }, isRebound));

  it('let whoever scoops one up take a tap-in, even though the action is used', () => {
    const state = rebound();
    expect(state.actionUsed).toBe(true);
    const contest = shotContest(state)!;
    expect(contest.attack.modifiers).toContainEqual({ label: 'Rebound', value: expect.any(Number) });
    const shot = reduceGameState(state, { type: 'shoot' });
    expect(shot.lastContest!.kind).toBe('shot');
    expect(shot).not.toBe(state);
  });

  it('allow only the tap-in: no pass, one-timer or brace', () => {
    const state = rebound();
    expect(passContest(state, 'home-c')).toBeNull();
    expect(oneTimerContests(state, 'home-c')).toBeNull();
    expect(canBrace(state)).toBe(false);
  });

  it('give one tap-in a turn, however many times the goalie kicks it out', () => {
    let second: GameState | null = null;
    for (let i = 0; i < 500 && !second; i += 1) {
      const next = reduceGameState({ ...rebound(), rngState: i * 7919 }, { type: 'shoot' });
      if (isRebound(next)) second = next;
    }
    expect(shotContest(scoop(second!))).toBeNull();
  });

  it('are gone by the next turn', () => {
    const state = reduceGameState(rebound(), { type: 'end-turn' });
    expect(state.reboundLive).toBe(false);
  });

  it('are the only loose pucks that earn a second shot', () => {
    expect(shotContest(board({ ...setup, actionUsed: true }))).toBeNull();
  });
});

describe('position', () => {
  // Every other skater is parked out of the way, so only the players a test names matter.
  const parked: Record<string, Position> = {
    'home-lw': { col: 10, row: 1 },
    'home-rw': { col: 10, row: 15 },
    'away-c': { col: 14, row: 1 },
    'away-lw': { col: 12, row: 1 },
    'away-rw': { col: 12, row: 15 },
    'away-ld': { col: 14, row: 15 },
    'away-rd': { col: 16, row: 15 },
  };
  const modifier = (contest: Contest | null, label: string) =>
    [...contest!.attack.modifiers, ...contest!.defend.modifiers].find((entry) => entry.label === label)?.value ?? 0;

  describe('of a shooter', () => {
    const shot = (at: Record<string, Position>) => shotContest(board({ carrier: 'home-c', at: { ...parked, ...at } }));

    it('gets worse as the angle to the net gets sharper, on either side', () => {
      // All about six cells from the net, swinging round from the slot to the goal line.
      const angles = [{ col: 33, row: 8 }, { col: 34, row: 4 }, { col: 37, row: 2 }].map((cell) => modifier(shot({ 'home-c': cell }), 'Sharp angle'));
      expect(angles[0]).toBe(0);
      expect(angles[1]).toBeGreaterThan(angles[0]);
      expect(angles[2]).toBeGreaterThan(angles[1]);
      expect(modifier(shot({ 'home-c': { col: 37, row: 14 } }), 'Sharp angle')).toBe(angles[2]);
    });

    it('makes the slot a better place to shoot from than the same distance out wide', () => {
      expect(contestChance(shot({ 'home-c': { col: 33, row: 8 } })!)).toBeGreaterThan(contestChance(shot({ 'home-c': { col: 37, row: 2 } })!));
    });

    it('is worth skating closer for, even though each step costs fresh legs', () => {
      for (const roll of [10, 15, 20]) {
        const chances: number[] = [];
        let state = board({
          carrier: 'home-lw',
          points: roll,
          at: { ...parked, 'home-c': { col: 10, row: 3 }, 'home-lw': { col: 21, row: 8 } },
        });
        // Stop at the edge of the slot, or when there is only a point left to shoot with.
        while (state.points > 1 && find(state, 'home-lw').position.col < 34) {
          chances.push(contestChance(shotContest(state)!));
          state = reduceGameState(state, { type: 'step', skaterId: 'home-lw', direction: 'E' });
        }
        for (let i = 1; i < chances.length; i += 1) {
          expect(chances[i], `roll ${roll}, step ${i}`).toBeGreaterThanOrEqual(chances[i - 1]);
        }
        expect(chances.at(-1)! - chances[0], `roll ${roll}`).toBeGreaterThan(0.08);
      }
    });

    it('is hurt by each opponent right beside them, but the goalie does not count', () => {
      const shooter = { 'home-c': { col: 33, row: 8 } };
      const alone = modifier(shot(shooter), 'Pressure');
      const one = modifier(shot({ ...shooter, 'away-ld': { col: 33, row: 7 } }), 'Pressure');
      const two = modifier(shot({ ...shooter, 'away-ld': { col: 33, row: 7 }, 'away-rd': { col: 33, row: 9 } }), 'Pressure');
      expect(alone).toBe(0);
      expect(one).toBeGreaterThan(0);
      expect(two).toBe(one * 2);
      expect(modifier(shot({ 'home-c': { col: 36, row: 8 }, 'away-g': { col: 37, row: 8 } }), 'Pressure')).toBe(0);
    });

    it('counts a defender in the shooting lane once, as a body and not as pressure too', () => {
      const blocked = shot({ 'home-c': { col: 33, row: 8 }, 'away-ld': { col: 34, row: 8 } });
      expect(modifier(blocked, 'Bodies in lane')).toBeGreaterThan(0);
      expect(modifier(blocked, 'Pressure')).toBe(0);
    });
  });

  describe('of a passer and receiver', () => {
    const pass = (at: Record<string, Position>) =>
      passContest(board({ carrier: 'home-c', at: { ...parked, 'home-c': { col: 16, row: 8 }, 'home-lw': { col: 22, row: 8 }, ...at } }), 'home-lw');

    it('hurts when the passer is pressured or the receiver is covered', () => {
      expect(modifier(pass({}), 'Pressure')).toBe(0);
      expect(modifier(pass({}), 'Receiver covered')).toBe(0);
      expect(modifier(pass({ 'away-c': { col: 15, row: 7 } }), 'Pressure')).toBeGreaterThan(0);
      expect(modifier(pass({ 'away-c': { col: 23, row: 7 } }), 'Receiver covered')).toBeGreaterThan(0);
    });

    it('counts a defender in the passing lane only once', () => {
      const inLane = pass({ 'away-c': { col: 17, row: 8 } });
      expect(modifier(inLane, 'Players in lane')).toBeGreaterThan(0);
      expect(modifier(inLane, 'Pressure')).toBe(0);
    });
  });

  describe('of a checker', () => {
    // Away carries the puck and attacks the left-hand net, so "goal-side" is to their left.
    const check = (at: Record<string, Position>) =>
      checkContest(board({ carrier: 'away-c', at: { ...parked, 'away-c': { col: 25, row: 8 }, ...at } }), 'home-c');

    it('is best between the carrier and the net, and worst chasing from behind', () => {
      const goalSide = check({ 'home-c': { col: 24, row: 8 } });
      const beside = check({ 'home-c': { col: 25, row: 7 } });
      const behind = check({ 'home-c': { col: 26, row: 8 } });
      expect(contestChance(goalSide!)).toBeGreaterThan(contestChance(beside!));
      expect(contestChance(beside!)).toBeGreaterThan(contestChance(behind!));
      expect(modifier(goalSide, 'Goal side')).toBeGreaterThan(0);
      expect(modifier(behind, 'From behind')).toBeLessThan(0);
    });

    it('mirrors for the other team', () => {
      const away = (col: number) =>
        checkContest(
          board({ turn: 'away', carrier: 'home-c', at: { ...parked, 'home-c': { col: 25, row: 8 }, 'away-c': { col, row: 8 } } }),
          'away-c',
        );
      expect(modifier(away(26), 'Goal side')).toBeGreaterThan(0);
      expect(modifier(away(24), 'From behind')).toBeLessThan(0);
    });

    it('is helped by teammates closing in on the same carrier', () => {
      const checker = { 'home-c': { col: 24, row: 8 } };
      expect(modifier(check(checker), 'Support')).toBe(0);
      expect(modifier(check({ ...checker, 'home-lw': { col: 25, row: 7 } }), 'Support')).toBeGreaterThan(0);
    });

    it('is easier when the carrier is up against the boards', () => {
      expect(modifier(check({ 'home-c': { col: 24, row: 8 } }), 'Against the boards')).toBe(0);
      expect(modifier(check({ 'away-c': { col: 25, row: 0 }, 'home-c': { col: 24, row: 0 } }), 'Against the boards')).toBeGreaterThan(0);
    });
  });
});

describe('one-timers', () => {
  // Center has the puck out wide with the goalie squared up to them; the winger is alone
  // on the far side.
  const setup: Setup = {
    carrier: 'home-c',
    points: 10,
    at: { 'home-c': { col: 34, row: 4 }, 'home-lw': { col: 34, row: 12 }, 'away-g': { col: 37, row: 7 } },
  };
  const oneTimer: GameAction = { type: 'one-timer', targetId: 'home-lw' };

  it('needs a receiver who could shoot, a point for the pass and a point for the shot', () => {
    expect(oneTimerContests(board(setup), 'home-lw')).not.toBeNull();
    expect(oneTimerContests(board({ ...setup, points: 1 }), 'home-lw')).toBeNull();
    expect(oneTimerContests(board({ ...setup, actionUsed: true }), 'home-lw')).toBeNull();
    expect(oneTimerContests(board(setup), 'home-ld')).toBeNull();
    expect(oneTimerContests(board(setup), 'home-g')).toBeNull();
    expect(oneTimerContests(board(setup), 'away-c')).toBeNull();
  });

  it('needs the shooter in scoring position: inside the attacking zone', () => {
    const from = (col: number) => oneTimerContests(board({ carrier: 'home-c', at: { 'home-c': { col: 28, row: 4 }, 'home-lw': { col, row: 8 } } }), 'home-lw');
    expect(from(26)).not.toBeNull();
    expect(from(25)).toBeNull();
  });

  it('is never on from outside the zone, so no long bombs from your goalie', () => {
    const state = board({ carrier: 'home-g', points: 20, at: { 'home-lw': { col: 24, row: 8 }, 'home-rw': { col: 30, row: 8 } } });
    expect(passContest(state, 'home-lw')).not.toBeNull();
    for (const { id } of state.skaters) {
      expect(oneTimerContests(state, id)).toBeNull();
    }
  });

  it('credits the passer with the assist', () => {
    const goal = untilOutcome(setup, oneTimer, (next) => next.score.home === 1);
    expect(goal.lastContest!.headline).toBe('Home LW scores on the one-timer, from Home C!');
  });

  it('is judged on the goalie being set for the passer, not the shooter', () => {
    const state = board(setup);
    const position = (contest: { defend: { modifiers: { label: string; value: number }[] } }) =>
      contest.defend.modifiers.find((modifier) => modifier.label === 'Goalie position')!.value;
    expect(position(oneTimerContests(state, 'home-lw')!.shot)).toBeLessThan(position(shotContest(state)!));
  });

  it('shows the odds of the pass and the shot both coming off', () => {
    const contests = oneTimerContests(board(setup), 'home-lw')!;
    expect(oneTimerChance(contests)).toBeCloseTo(contestChance(contests.pass) * contestChance(contests.shot), 10);
  });

  it('rolls exactly the contests it advertised', () => {
    const state = board(setup);
    const contests = oneTimerContests(state, 'home-lw')!;
    const next = untilOutcome(setup, oneTimer, (after) => after.lastContest!.kind === 'shot');
    expect(next.lastContest!.setup!.contest).toEqual(contests.pass);
    expect(next.lastContest!.contest).toEqual(contests.shot);
  });

  it('scores, or is saved, as the one action of the turn', () => {
    const goal = untilOutcome(setup, oneTimer, (next) => next.score.home === 1);
    expect(goal.phase).toBe('faceoff');
    const saved = untilOutcome(setup, oneTimer, (next) => next.lastContest!.kind === 'shot' && !next.lastContest!.success);
    expect(saved.points).toBe(8);
    expect(saved.actionUsed).toBe(true);
    expectSaneBoard(saved);
  });

  it('never gets to the shot if the pass fails', () => {
    const missed = untilOutcome(setup, oneTimer, (next) => next.lastContest!.kind === 'pass');
    expect(missed.lastContest!.success).toBe(false);
    expect(missed.puck.carrierId).not.toBe('home-lw');
    expect(missed.points).toBe(9);
    expect(missed.actionUsed).toBe(true);
    expect(missed.score.home).toBe(0);
  });

  it('does not open the door to an ordinary pass and then a shot', () => {
    const passed = untilOutcome(setup, { type: 'pass', targetId: 'home-lw' }, (next) => next.lastContest!.success);
    expect(shotContest(passed)).toBeNull();
    expect(reduceGameState(passed, { type: 'shoot' })).toBe(passed);
  });
});

describe('ending a turn', () => {
  it('hands over to the other team with a clean slate', () => {
    const tired = reduceGameState(board({ points: 6, actionUsed: true }), { type: 'step', skaterId: 'home-lw', direction: 'W' });
    const next = reduceGameState(tired, { type: 'end-turn' });
    expect(next).toMatchObject({ turn: 'away', phase: 'roll', points: 0, actionUsed: false, roll: null });
    expect(find(next, 'home-lw').freeSteps).toBe(FORWARD_FREE_STEPS);
  });
});

describe('freezing the puck', () => {
  const passTurn = (state: GameState) => reduceGameState(state, { type: 'end-turn' });
  const roll = (state: GameState) => reduceGameState(state, { type: 'roll' });
  // Ends the holder's turn, then the opponent's, and rolls for the holder's next one.
  const fullRound = (state: GameState) => roll(passTurn(roll(passTurn(state))));

  it('makes shots, passes and holding on all worse the longer you have had the puck', () => {
    const slot: Setup = { carrier: 'home-c', at: { 'home-c': { col: 33, row: 8 }, 'away-c': { col: 34, row: 9 } } };
    const odds = (turnsHeld: number) => {
      const mine = board({ ...slot, turnsHeld });
      const theirs = board({ ...slot, turnsHeld, turn: 'away' });
      return {
        shot: contestChance(shotContest(mine)!),
        pass: contestChance(passContest(mine, 'home-ld')!),
        stolen: contestChance(checkContest(theirs, 'away-c')!),
      };
    };
    expect(odds(1)).toEqual(odds(0));
    for (let turns = 2; turns <= FREEZE_AFTER_TURNS; turns += 1) {
      expect(odds(turns).shot).toBeLessThan(odds(turns - 1).shot);
      expect(odds(turns).pass).toBeLessThan(odds(turns - 1).pass);
      expect(odds(turns).stolen).toBeGreaterThan(odds(turns - 1).stolen);
    }
  });

  it('counts turns the holder starts with the puck, not the one they got it in', () => {
    let state = passTurn(board({ carrier: 'home-c' }));
    expect(state.puck.turnsHeld).toBe(0);
    state = passTurn(roll(state));
    expect(state.puck.turnsHeld).toBe(1);
    state = reduceGameState(roll(state), { type: 'step', skaterId: 'home-c', direction: 'N' });
    expect(state.puck.turnsHeld).toBe(1);
  });

  it('warms up again for whoever gets the puck next', () => {
    const passed = untilOutcome({ carrier: 'home-c', turnsHeld: 2 }, { type: 'pass', targetId: 'home-lw' }, (next) => next.lastContest!.success);
    expect(passed.puck).toMatchObject({ carrierId: 'home-lw', turnsHeld: 0 });
    const stolen = untilOutcome(
      { carrier: 'away-c', turnsHeld: 2, at: { 'away-c': { col: 20, row: 8 } } },
      { type: 'check', skaterId: 'home-c' },
      (next) => next.puck.carrierId === 'home-c',
    );
    expect(stolen.puck).toMatchObject({ carrierId: 'home-c', turnsHeld: 0 });
  });

  it('stays cold on a little pass to someone standing next to you, so two players cannot stall', () => {
    const near: Setup = { carrier: 'home-g', turnsHeld: 1, at: { 'home-ld': { col: 4, row: 7 } } };
    const pass = (setup: Setup, targetId: string) => untilOutcome(setup, { type: 'pass', targetId }, (next) => next.lastContest!.success);
    const toDefense = pass(near, 'home-ld');
    expect(toDefense.puck).toMatchObject({ carrierId: 'home-ld', turnsHeld: 1 });
    expect(passTurn(toDefense).phase).toBe('roll');

    const back = pass({ ...near, carrier: 'home-ld', turnsHeld: 2 }, 'home-g');
    expect(back.puck).toMatchObject({ carrierId: 'home-g', turnsHeld: 2 });
    expect(turnsUntilFrozen(back)).toBe(1);
    expect(passTurn(back).phase).toBe('faceoff');
  });

  it('gives a one-timer receiver a fresh puck, so only the pass is cold', () => {
    const setup: Setup = { carrier: 'home-c', turnsHeld: 2, at: { 'home-c': { col: 33, row: 4 }, 'home-lw': { col: 33, row: 12 } } };
    const labels = (contest: Contest) => contest.attack.modifiers.filter(({ value }) => value !== 0).map(({ label }) => label);
    const { pass, shot } = oneTimerContests(board(setup), 'home-lw')!;
    expect(labels(pass)).toContain('Cold hands');
    expect(labels(shot)).not.toContain('Cold hands');
  });

  it('blows the whistle when one player holds on too long', () => {
    let state = board({ carrier: 'home-c' });
    for (let turn = 1; turn <= FREEZE_AFTER_TURNS; turn += 1) {
      state = fullRound(state);
      expect(state.phase).toBe('skate');
    }
    state = passTurn(state);
    expect(state.phase).toBe('faceoff');
    expect(state.puck.carrierId).toBeNull();
    expect(state.log.at(-1)).toMatch(/froze/i);
  });

  it('gives a goalie one turn to move the puck, even with nobody able to reach them', () => {
    // The only two cells a goalie can be checked from, both taken by teammates.
    const at = { 'home-ld': { col: 1, row: 7 }, 'home-rd': { col: 1, row: 9 } };
    const saved = board({ turn: 'away', carrier: 'home-g', at });
    const theirTurn = roll(passTurn(saved));
    expect(theirTurn.phase).toBe('skate');
    expect(turnsUntilFrozen(theirTurn)).toBe(1);
    expect(passContest(theirTurn, 'home-c')).not.toBeNull();
    const whistle = passTurn(theirTurn);
    expect(whistle.phase).toBe('faceoff');
    expect(whistle.puck.position.col).toBe(6);
  });

  it('still lets you pass back to your goalie without an instant whistle', () => {
    const back = untilOutcome({ carrier: 'home-ld' }, { type: 'pass', targetId: 'home-g' }, (next) => next.lastContest!.success);
    expect(passTurn(back).phase).toBe('roll');
  });

  describe('decides where the faceoff is', () => {
    const whistleAt = (cell: Position) =>
      passTurn(board({ carrier: 'home-c', turnsHeld: FREEZE_AFTER_TURNS, at: { 'home-c': cell, 'away-c': { col: 20, row: 8 } } }));

    it('at the nearest dot in the zone it was frozen in, or center ice in between', () => {
      expect(whistleAt({ col: 5, row: 5 }).puck.position).toEqual({ col: 6, row: 4 });
      expect(whistleAt({ col: 5, row: 11 }).puck.position).toEqual({ col: 6, row: 12 });
      expect(whistleAt({ col: 35, row: 5 }).puck.position).toEqual({ col: 34, row: 4 });
      expect(whistleAt({ col: 18, row: 5 }).puck.position).toEqual({ col: 20, row: 8 });
    });

    it('with both teams legally lined up and the centers at the dot', () => {
      for (const cell of [{ col: 5, row: 5 }, { col: 5, row: 11 }, { col: 35, row: 5 }, { col: 35, row: 11 }, { col: 18, row: 5 }]) {
        const state = whistleAt(cell);
        expectSaneBoard(state);
        const dot = state.puck.position;
        expect(find(state, 'home-c').position).toEqual({ col: dot.col - 1, row: dot.row });
        expect(find(state, 'away-c').position).toEqual({ col: dot.col + 1, row: dot.row });
        const dropped = reduceGameState(state, { type: 'drop-puck' });
        expect(dropped.puck).toMatchObject({ carrierId: `${dropped.turn}-c`, turnsHeld: 1 });
      }
    });

    it('leaves the score alone', () => {
      const state = { ...board({ carrier: 'home-c', turnsHeld: FREEZE_AFTER_TURNS }), score: { home: 1, away: 2 } };
      expect(passTurn(state).score).toEqual({ home: 1, away: 2 });
    });
  });
});

describe('whole games', () => {
  // A deliberately silly random player. It is not here to play well, only to push the
  // rules through thousands of odd positions and check that none of them break.
  function playRandomGame(seed: string, actions: number, onState: (state: GameState) => void): GameState {
    let state = createInitialState(seed);
    let dice = seed.length * 7919 + 1;
    const pick = (max: number) => {
      dice = (Math.imul(dice, 1103515245) + 12345) >>> 0;
      return Math.floor((dice / 2 ** 32) * max);
    };
    for (let i = 0; i < actions && state.phase !== 'game-over'; i += 1) {
      if (state.phase === 'faceoff') state = reduceGameState(state, { type: 'drop-puck' });
      else if (state.phase === 'roll') state = reduceGameState(state, { type: 'roll' });
      else {
        const mine = state.skaters.filter((skater) => skater.team === state.turn);
        const skater = mine[pick(mine.length)];
        const steps = legalSteps(state, skater.id);
        const before = state;
        const choice = pick(40);
        if (choice === 0) state = reduceGameState(state, { type: 'shoot' });
        else if (choice === 1) state = reduceGameState(state, { type: 'check', skaterId: skater.id });
        else if (choice === 2) state = reduceGameState(state, { type: 'pass', targetId: skater.id });
        else if (choice === 3) state = reduceGameState(state, { type: 'one-timer', targetId: skater.id });
        else if (choice === 4) state = reduceGameState(state, { type: 'brace' });
        else if (choice === 5) state = reduceGameState(state, { type: 'end-turn' });
        else if (steps.length > 0) state = reduceGameState(state, { type: 'step', skaterId: skater.id, direction: steps[pick(steps.length)] });
        if (state === before && state.points === 0) state = reduceGameState(state, { type: 'end-turn' });
      }
      onState(state);
    }
    return state;
  }

  it('never puts the board in an impossible position', () => {
    for (let game = 0; game < 10; game += 1) {
      playRandomGame(`random-${'x'.repeat(game)}`, 600, expectSaneBoard);
    }
  });

  it('replays identically from the same seed', () => {
    expect(playRandomGame('same', 800, () => {})).toEqual(playRandomGame('same', 800, () => {}));
  });
});
