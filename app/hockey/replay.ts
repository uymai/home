import { carrierOf, nameOf, oneTimerContests } from './engine';
import { FEET_PER_CELL, PointFt, cellCenterFt, targetGoalFt } from './rink';
import { GameState } from './types';

// A one-timer is two rolls at once, so without help it is hard to tell what just happened. This
// works out a short clip to show on the ice first: the pass, then the shot.
export type Replay = {
  // The game as it was, to keep on the ice while the clip runs. By the time a goal has been
  // counted, everyone is already lined up for the next faceoff.
  before: GameState;
  caption: string;
  // Where the puck goes, in order.
  stops: PointFt[];
  // The part of the rink to zoom to.
  frame: { left: number; right: number; top: number; bottom: number };
};

const FRAME_MARGIN_FT = 2 * FEET_PER_CELL;
// How far along the puck gets before the clip cuts to the dice, which have the last word.
const SHOT_SHOWN = 0.7;
const MISSED_PASS_SHOWN = 0.6;

function partWay(from: PointFt, to: PointFt, share: number): PointFt {
  return { x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share };
}

// Null if there was no one-timer to show. `after` only decides whether the pass got there; a
// goal and a save look the same, so the clip never spoils the roll.
export function oneTimerReplay(before: GameState, after: GameState, targetId: string): Replay | null {
  const passer = carrierOf(before);
  const shooter = before.skaters.find(({ id }) => id === targetId);
  if (!passer || !shooter || !oneTimerContests(before, targetId)) {
    return null;
  }
  const from = cellCenterFt(passer.position);
  const to = cellCenterFt(shooter.position);
  const goal = targetGoalFt(shooter.team);
  const passConnected = after.lastContest?.kind === 'shot';
  const xs = [from.x, to.x, goal.x];
  const ys = [from.y, to.y, goal.y];
  return {
    before,
    caption: `${nameOf(passer)} looks for ${nameOf(shooter)}…`,
    stops: passConnected ? [from, to, partWay(to, goal, SHOT_SHOWN)] : [from, partWay(from, to, MISSED_PASS_SHOWN)],
    frame: {
      left: Math.min(...xs) - FRAME_MARGIN_FT,
      right: Math.max(...xs) + FRAME_MARGIN_FT,
      top: Math.min(...ys) - FRAME_MARGIN_FT,
      bottom: Math.max(...ys) + FRAME_MARGIN_FT,
    },
  };
}
