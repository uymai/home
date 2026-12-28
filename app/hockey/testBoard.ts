import { createInitialState, isOffside } from './engine';
import { GameState, Position, Team } from './types';

export type Setup = {
  turn?: Team;
  points?: number;
  actionUsed?: boolean;
  carrier?: string | null;
  puckAt?: Position;
  turnsHeld?: number;
  justWon?: boolean;
  lostBy?: Team;
  at?: Record<string, Position>;
  seed?: string;
};

// For tests: builds an exact position instead of hunting for a lucky seed. Every skater not
// mentioned in `at` stays where the faceoff put them.
export function board({ turn = 'home', points = 10, actionUsed = false, carrier = null, puckAt, turnsHeld = 0, justWon = false, lostBy, at = {}, seed = 'board' }: Setup): GameState {
  const base = createInitialState(seed);
  const skaters = base.skaters.map((skater) => ({ ...skater, position: at[skater.id] ?? skater.position }));
  const carrying = skaters.find((skater) => skater.id === carrier);
  const state: GameState = {
    ...base,
    phase: 'skate',
    turn,
    points,
    roll: points,
    actionUsed,
    skaters,
    puck: { carrierId: carrier, position: carrying?.position ?? puckAt ?? { col: 20, row: 8 }, turnsHeld, justWon, lostBy: lostBy ?? null },
  };
  return { ...state, skaters: skaters.map((skater) => ({ ...skater, offside: isOffside(state, skater) })) };
}
