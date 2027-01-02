import { describe, expect, it } from 'vitest';
import { announcement, skaterDescription } from './announce';
import { createInitialState, reduceGameState } from './engine';
import { GameState } from './types';

const find = (state: GameState, id: string) => state.skaters.find((skater) => skater.id === id)!;

describe('skaterDescription', () => {
  const state = createInitialState('words');

  it('says when they are offside', () => {
    const early: GameState = { ...state, skaters: state.skaters.map((skater) => (skater.id === 'home-lw' ? { ...skater, position: { col: 33, row: 7 } } : skater)) };
    expect(skaterDescription(early, find(early, 'home-lw'))).toBe('Home LW, Wing, right end, column 34, row 8, offside');
  });

  it('says who, where, and what they are up to', () => {
    expect(skaterDescription(state, find(state, 'home-g'))).toBe('Home G, Goalie, left end, column 3, row 9');
    const carrying: GameState = {
      ...state,
      puck: { ...state.puck, carrierId: 'home-c' },
      skaters: state.skaters.map((skater) => (skater.id === 'home-c' ? { ...skater, protecting: true } : skater)),
    };
    expect(skaterDescription(carrying, find(carrying, 'home-c'))).toBe('Home C, Center, center ice, column 20, row 9, has the puck, protecting it');
  });
});

describe('announcement', () => {
  const faceoff = createInitialState('words');
  const roll = reduceGameState(faceoff, { type: 'drop-puck' });
  const skate = reduceGameState(roll, { type: 'roll' });
  const carrier = find(skate, skate.puck.carrierId!);

  it('says whose turn it is and which die they roll', () => {
    const team = roll.turn === 'home' ? 'Home' : 'Away';
    expect(announcement(roll, carrier)).toContain(`${team}'s turn. Roll a d10`);
  });

  it('says what is left to spend and where the selected player is, and changes with every step', () => {
    const before = announcement(skate, carrier);
    expect(before).toContain(`${skate.points} point`);
    expect(before).toContain(skaterDescription(skate, carrier));
    const moved = reduceGameState(skate, { type: 'step', skaterId: carrier.id, direction: 'N' });
    expect(announcement(moved, find(moved, carrier.id))).not.toBe(before);
  });

  it('says who has the puck after a pass, once, and that another pass is allowed', () => {
    const headline = 'Home C finds Home LW.';
    const passed: GameState = { ...skate, points: 5, actionUsed: true, passingOpen: true, undo: null, lastContest: { headline } as GameState['lastContest'] };
    expect(announcement(passed, carrier)).toContain(headline);
    expect(announcement(passed, carrier)).toContain('You can pass again.');
    expect(announcement({ ...passed, undo: skate }, carrier)).not.toContain(headline);
    expect(announcement({ ...passed, passingOpen: false }, carrier)).not.toContain(headline);
    expect(announcement({ ...passed, points: 0 }, carrier)).not.toContain('You can pass again.');
  });

  it('mentions the extra movement after a missed check', () => {
    expect(announcement({ ...roll, bonusMovement: 3 }, carrier)).toContain('Roll a d10 for movement, plus 3 for the missed check.');
  });

  it('says that winning a check leaves you your action', () => {
    const won: GameState = { ...skate, undo: null, lastContest: { kind: 'check', success: true, headline: 'Home C takes it!' } as GameState['lastContest'] };
    expect(announcement(won, carrier)).toContain('You still have your action.');
    expect(announcement({ ...won, actionUsed: true }, carrier)).not.toContain('You still have your action.');
  });

  it('says where a loose puck is and warns when it is about to freeze', () => {
    const loose: GameState = { ...skate, puck: { ...skate.puck, carrierId: null, position: { col: 30, row: 4 } } };
    expect(announcement(loose, carrier)).toContain('The puck is loose: right end, column 31, row 5.');
    const cold: GameState = { ...skate, puck: { ...skate.puck, turnsHeld: 3 } };
    expect(announcement(cold, carrier)).toContain('freez');
  });
});
