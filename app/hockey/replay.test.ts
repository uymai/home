import { describe, expect, it } from 'vitest';
import { createInitialState, oneTimerContests, reduceGameState } from './engine';
import { oneTimerReplay } from './replay';
import { cellCenterFt } from './rink';
import { GameState, Position } from './types';

const PASSER: Position = { col: 34, row: 4 };
const SHOOTER: Position = { col: 34, row: 12 };

// The center has the puck in the zone, with the left wing open on the far side.
function before(seed: string): GameState {
  const base = createInitialState(seed);
  const at: Record<string, Position> = { 'home-c': PASSER, 'home-lw': SHOOTER };
  return {
    ...base,
    phase: 'skate',
    turn: 'home',
    points: 10,
    roll: 10,
    skaters: base.skaters.map((skater) => ({ ...skater, position: at[skater.id] ?? skater.position })),
    puck: { carrierId: 'home-c', position: PASSER, turnsHeld: 0, justWon: false, lostBy: null },
  };
}

function play(wanted: (after: GameState) => boolean) {
  for (let i = 0; i < 500; i += 1) {
    const start = before(`replay-${i}`);
    expect(oneTimerContests(start, 'home-lw')).not.toBeNull();
    const after = reduceGameState(start, { type: 'one-timer', targetId: 'home-lw' });
    if (wanted(after)) {
      return { start, after, replay: oneTimerReplay(start, after, 'home-lw')! };
    }
  }
  throw new Error('No seed produced the wanted outcome');
}

describe('oneTimerReplay', () => {
  it('sends the puck from the passer to the shooter, then at the net', () => {
    const { replay, start } = play((after) => after.score.home === 1);
    expect(replay.before).toBe(start);
    expect(replay.stops).toHaveLength(3);
    expect(replay.stops[0]).toEqual(cellCenterFt(PASSER));
    expect(replay.stops[1]).toEqual(cellCenterFt(SHOOTER));
    expect(replay.stops[2].x).toBeGreaterThan(cellCenterFt(SHOOTER).x);
  });

  it('looks the same for a goal and a save, so it never gives the ending away', () => {
    const goal = play((after) => after.score.home === 1).replay;
    const save = play((after) => after.lastContest!.kind === 'shot' && !after.lastContest!.success).replay;
    expect(save.stops).toEqual(goal.stops);
    expect(save.caption).toBe(goal.caption);
  });

  it('cuts away with the puck still on its way when the pass misses', () => {
    const { replay } = play((after) => after.lastContest!.kind === 'pass');
    expect(replay.stops).toHaveLength(2);
    const [from, to] = replay.stops;
    expect(to.y).toBeGreaterThan(from.y);
    expect(to.y).toBeLessThan(cellCenterFt(SHOOTER).y);
  });

  it('frames everything that matters: both players and the net', () => {
    const { replay } = play((after) => after.score.home === 1);
    const { left, right, top, bottom } = replay.frame;
    for (const { x, y } of replay.stops) {
      expect(x).toBeGreaterThan(left);
      expect(x).toBeLessThan(right);
      expect(y).toBeGreaterThan(top);
      expect(y).toBeLessThan(bottom);
    }
  });

  it('has nothing to show when the one-timer was not allowed', () => {
    const start = { ...before('none'), points: 0 };
    expect(oneTimerReplay(start, reduceGameState(start, { type: 'one-timer', targetId: 'home-lw' }), 'home-lw')).toBeNull();
  });
});
