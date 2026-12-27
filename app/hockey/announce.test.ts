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
      skaters: state.skaters.map((skater) => (skater.id === 'home-c' ? { ...skater, braced: true } : skater)),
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

  it('says where a loose puck is and warns when it is about to freeze', () => {
    const loose: GameState = { ...skate, puck: { ...skate.puck, carrierId: null, position: { col: 30, row: 4 } } };
    expect(announcement(loose, carrier)).toContain('The puck is loose: right end, column 31, row 5.');
    const cold: GameState = { ...skate, puck: { ...skate.puck, turnsHeld: 3 } };
    expect(announcement(cold, carrier)).toContain('freez');
  });
});
