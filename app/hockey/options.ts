import { contestChance } from './dice';
import { OneTimerContests, checkContest, oneTimerChance, oneTimerContests, passContest } from './engine';
import { Contest, GameState, Skater } from './types';

// Everything this turn's team could do that involves picking a player, with its odds. Shared by
// the buttons and the ice, so tapping a teammate always means the same as pressing their button.
export type PlayerOption = { skater: Skater; contest: Contest; chance: number };
export type OneTimerOption = { skater: Skater; contests: OneTimerContests; chance: number };

export function teammatesOf(state: GameState): Skater[] {
  return state.skaters.filter((skater) => skater.team === state.turn);
}

export function passOptions(state: GameState): PlayerOption[] {
  return teammatesOf(state).flatMap((skater) => {
    const contest = passContest(state, skater.id);
    return contest ? [{ skater, contest, chance: contestChance(contest) }] : [];
  });
}

export function oneTimerOptions(state: GameState): OneTimerOption[] {
  return teammatesOf(state).flatMap((skater) => {
    const contests = oneTimerContests(state, skater.id);
    return contests ? [{ skater, contests, chance: oneTimerChance(contests) }] : [];
  });
}

export function checkOptions(state: GameState): PlayerOption[] {
  return teammatesOf(state).flatMap((skater) => {
    const contest = checkContest(state, skater.id);
    return contest ? [{ skater, contest, chance: contestChance(contest) }] : [];
  });
}
