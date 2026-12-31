import { describe, expect, it } from 'vitest';
import { actionHint, checkAftermath, endTurnNote, missingActions, skaterNote } from './advice';
import { board } from './testBoard';
import { GameState } from './types';

const find = (state: GameState, id: string) => state.skaters.find((skater) => skater.id === id)!;
const hint = (state: GameState, id = 'home-c') => actionHint(state, find(state, id));
const reboundTo = (carrier: string | null, at: { col: number; row: number }, points = 5) => ({
  ...board({ carrier, points, actionUsed: true, puckAt: at, at: { 'home-c': carrier ? at : { col: 34, row: 5 } } }),
  reboundLive: true,
});

describe('actionHint', () => {
  it('sends you after a rebound, then out in front of the net with it', () => {
    expect(hint(reboundTo(null, { col: 36, row: 5 }))).toMatch(/Get to it for a tap-in/);
    // Behind the goal line, where there is nothing to shoot at.
    expect(hint(reboundTo('home-c', { col: 39, row: 6 }))).toMatch(/in front of the net/);
    expect(hint(reboundTo('home-c', { col: 39, row: 6 }, 0))).not.toMatch(/tap/);
  });

  it('never tells you to check your own goalie', () => {
    const everyoneOffside = { 'home-c': { col: 30, row: 8 }, 'home-lw': { col: 30, row: 3 }, 'home-rw': { col: 30, row: 13 }, 'home-ld': { col: 28, row: 5 }, 'home-rd': { col: 28, row: 11 } };
    const stuck = hint(board({ carrier: 'home-g', at: everyoneOffside }));
    expect(stuck).toMatch(/offside/);
    expect(stuck).not.toMatch(/check/);
    expect(hint(board({ carrier: 'away-lw' }))).toMatch(/throw a check/);
  });

  it('says you still have your action after winning a check', () => {
    const lastContest = { kind: 'check', success: true } as GameState['lastContest'];
    expect(hint({ ...board({ carrier: 'home-c' }), lastContest })).toMatch(/still have your action/);
    expect(hint({ ...board({ carrier: null, puckAt: { col: 25, row: 3 } }), lastContest })).toMatch(/still have your action/);
    expect(hint({ ...board({ carrier: 'home-c', points: 0 }), lastContest })).not.toMatch(/still have your action/);
  });

  it('offers one more pass, but only mentions a one-timer when there are points for it', () => {
    const open = (points: number) => ({
      ...board({ carrier: 'home-c', points, actionUsed: true, at: { 'home-c': { col: 32, row: 4 }, 'home-lw': { col: 32, row: 11 } } }),
      passingOpen: true,
    });
    expect(hint(open(5))).toMatch(/finish with a one-timer/);
    expect(hint(open(1))).toMatch(/one more pass/);
  });
});

describe('missingActions', () => {
  const inTheZone = { 'home-c': { col: 32, row: 4 }, 'home-lw': { col: 32, row: 11 } };

  it('says what a one-timer still needs', () => {
    expect(missingActions(board({ carrier: 'home-c', points: 1, at: inTheZone })).join()).toMatch(/One-timer.*2 points/);
    expect(missingActions(board({ carrier: 'home-c', points: 5, at: inTheZone })).join()).not.toMatch(/One-timer/);
    expect(missingActions(board({ carrier: 'home-c', points: 5 })).join()).toMatch(/One-timer.*attacking zone/);
  });

  it('says why there is no shot', () => {
    const why = (setup: Parameters<typeof board>[0]) => missingActions(board({ points: 5, ...setup })).join();
    expect(why({ carrier: 'home-c' })).toMatch(/Shoot.*red line/);
    expect(why({ carrier: 'home-c', at: { 'home-c': { col: 39, row: 5 } } })).toMatch(/Shoot.*in front/);
    expect(why({ carrier: 'home-g' })).not.toMatch(/Shoot/);
    expect(why({ carrier: 'home-c', at: inTheZone })).not.toMatch(/Shoot/);
  });

  it('says why a passing play cannot end in an ordinary shot', () => {
    const passed = { ...board({ carrier: 'home-c', points: 5, actionUsed: true, at: inTheZone }), passingOpen: true };
    expect(missingActions(passed).join()).toMatch(/Shoot.*one-timer/);
  });

  it('has nothing to say without the puck, or once the turn is spent', () => {
    expect(missingActions(board({ carrier: 'away-c' }))).toEqual([]);
    expect(missingActions(board({ carrier: 'home-c', points: 0 }))).toEqual([]);
    expect(missingActions(board({ carrier: 'home-c', actionUsed: true }))).toEqual([]);
  });
});

describe('endTurnNote', () => {
  it('says what ending the turn does with the puck', () => {
    expect(endTurnNote(board({ carrier: 'home-c' }))).toMatch(/C protects, \+5/);
    expect(endTurnNote(board({ carrier: 'home-g', turnsHeld: 1 }))).toMatch(/faceoff/i);
    expect(endTurnNote(board({ carrier: 'home-c', actionUsed: true }))).toBeNull();
    expect(endTurnNote(board({ carrier: 'away-c' }))).toBeNull();
    expect(endTurnNote(board({ carrier: null }))).toBeNull();
  });
});

describe('checkAftermath', () => {
  const after = (success: boolean, points: number) => checkAftermath({ ...board({ points, actionUsed: !success }), lastContest: { kind: 'check', success } as GameState['lastContest'] });

  it('says what the check changed besides the puck', () => {
    expect(after(true, 5)).toMatch(/still have your action/);
    expect(after(false, 5)).toMatch(/Away gets \+3 movement/);
  });

  it('does not promise an action there are no points for, or speak up about anything else', () => {
    expect(after(true, 0)).toBeNull();
    expect(checkAftermath({ ...board({}), lastContest: { kind: 'shot', success: false } as GameState['lastContest'] })).toBeNull();
  });
});

describe('skaterNote', () => {
  it('explains cold hands to the player who has them', () => {
    const state = board({ carrier: 'home-c', turnsHeld: 2 });
    expect(skaterNote(state, find(state, 'home-c'), [])).toMatch(/Cold hands −2/);
    // Passing only helps once it leaves their own end, so say so in there.
    const inOwnEnd = board({ carrier: 'home-c', turnsHeld: 2, at: { 'home-c': { col: 8, row: 5 } } });
    expect(skaterNote(inOwnEnd, find(inOwnEnd, 'home-c'), [])).toMatch(/out of your end/);
    expect(skaterNote(state, find(state, 'home-c'), [])).not.toMatch(/out of your end/);
    expect(skaterNote(state, find(state, 'home-lw'), [])).not.toMatch(/Cold hands/);
  });

  it('counts down free steps, and gives everyone else their rule', () => {
    const state = board({});
    expect(skaterNote(state, find(state, 'home-lw'), [])).toMatch(/2 free steps/);
    expect(skaterNote(state, { ...find(state, 'home-lw'), freeSteps: 0 }, [])).toMatch(/No free steps left/);
    expect(skaterNote(state, find(state, 'home-ld'), [])).toMatch(/red line/);
  });

  it('puts offside first', () => {
    const state = board({ carrier: 'home-c', at: { 'home-lw': { col: 32, row: 3 } } });
    expect(skaterNote(state, find(state, 'home-lw'), [])).toMatch(/^Offside/);
    expect(skaterNote(state, find(state, 'home-rw'), ['RW'])).toMatch(/is offside/);
    expect(skaterNote(state, find(state, 'home-c'), ['LW'])).toMatch(/leaves LW offside/);
  });
});
