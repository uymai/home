import { describe, expect, it } from 'vitest';
import {
  BONK_NOISE,
  HIDE_REVEAL_DISTANCE,
  LEVEL,
  LOONIES,
  VISION_FOV,
  VISION_RANGE,
  createInitialState,
  formatTime,
  guardSeesPlayer,
  hasLineOfSight,
  inVisionCone,
  isHidden,
  moveWithCollision,
  noiseRadius,
  step,
} from './engine';
import type { GameState, Input } from './types';

const IDLE: Input = { dx: 0, dy: 0, sneak: false, toss: false };

function withPlayerAt(x: number, y: number, overrides: Partial<GameState> = {}): GameState {
  const base = createInitialState();
  return { ...base, ...overrides, player: { ...base.player, pos: { x, y } } };
}

function run(state: GameState, input: Input, seconds: number, dt = 1 / 30): GameState {
  let s = state;
  for (let t = 0; t < seconds; t += dt) s = step(s, input, dt);
  return s;
}

describe('geometry', () => {
  it('blocks movement into an obstacle and reports a hit', () => {
    const car = LEVEL.obstacles.find((o) => o.kind === 'car')!;
    const start = { x: car.x - 12, y: car.y + car.h / 2 };
    const { pos, hit } = moveWithCollision(start, { x: 20, y: 0 }, 9);
    expect(hit).toBe(true);
    expect(pos.x).toBe(start.x);
  });

  it('slides along an obstacle on the free axis', () => {
    const car = LEVEL.obstacles.find((o) => o.kind === 'car')!;
    const start = { x: car.x - 12, y: car.y + 20 };
    const { pos } = moveWithCollision(start, { x: 5, y: 5 }, 9);
    expect(pos.x).toBe(start.x);
    expect(pos.y).toBe(start.y + 5);
  });

  it('keeps the player inside the world', () => {
    const { pos } = moveWithCollision({ x: 10, y: 490 }, { x: -50, y: 50 }, 9);
    expect(pos.x).toBe(9);
    expect(pos.y).toBe(491);
  });

  it('has line of sight in the open and not through a car', () => {
    expect(hasLineOfSight({ x: 20, y: 440 }, { x: 60, y: 440 })).toBe(true);
    const car = LEVEL.obstacles.find((o) => o.kind === 'car')!;
    const a = { x: car.x - 20, y: car.y + car.h / 2 };
    const b = { x: car.x + car.w + 20, y: car.y + car.h / 2 };
    expect(hasLineOfSight(a, b)).toBe(false);
  });
});

describe('vision', () => {
  const guard = { pos: { x: 400, y: 200 }, angle: 0 };

  it('sees targets inside the cone and range', () => {
    expect(inVisionCone(guard, { x: 500, y: 200 })).toBe(true);
  });

  it('does not see beyond range, outside the angle, or behind', () => {
    expect(inVisionCone(guard, { x: 400 + VISION_RANGE + 5, y: 200 })).toBe(false);
    const a = VISION_FOV / 2 + 0.1;
    expect(inVisionCone(guard, { x: 400 + Math.cos(a) * 100, y: 200 + Math.sin(a) * 100 })).toBe(false);
    expect(inVisionCone(guard, { x: 300, y: 200 })).toBe(false);
  });

  it('hides the player in a hedge unless the guard is very close', () => {
    const hedge = LEVEL.hedges[0];
    const inside = { x: hedge.x + hedge.w / 2, y: hedge.y + hedge.h / 2 };
    expect(isHidden(inside, { x: inside.x + 100, y: inside.y })).toBe(true);
    expect(isHidden(inside, { x: inside.x + HIDE_REVEAL_DISTANCE - 5, y: inside.y })).toBe(false);
    expect(isHidden({ x: 5, y: 5 }, { x: 300, y: 300 })).toBe(false);
  });

  it('guardSeesPlayer respects hedges', () => {
    const hedge = LEVEL.hedges[2]; // open ground around it
    const spot = { x: hedge.x + hedge.w / 2, y: hedge.y + hedge.h / 2 };
    const guard2 = { ...createInitialState().guard, pos: { x: spot.x + 80, y: spot.y }, angle: Math.PI };
    expect(guardSeesPlayer(guard2, spot)).toBe(false);
    expect(guardSeesPlayer(guard2, { x: spot.x + 60, y: spot.y })).toBe(true);
  });
});

describe('noise', () => {
  it('sneaking and standing still are silent; walking is not', () => {
    expect(noiseRadius(true, true)).toBe(0);
    expect(noiseRadius(false, false)).toBe(0);
    expect(noiseRadius(false, true)).toBeGreaterThan(0);
  });
});

describe('step', () => {
  it('moves faster walking than sneaking', () => {
    const walk = run(createInitialState(), { ...IDLE, dx: 1 }, 0.5);
    const sneak = run(createInitialState(), { ...IDLE, dx: 1, sneak: true }, 0.5);
    expect(walk.player.pos.x).toBeGreaterThan(sneak.player.pos.x);
  });

  it('fills the detection meter when seen and decays when not', () => {
    const base = createInitialState();
    const g = { ...base.guard, pos: { x: 100, y: 440 }, angle: 0, waypointIndex: 1 };
    const seen = step({ ...withPlayerAt(160, 440), guard: g }, IDLE, 0.1);
    expect(seen.seen).toBe(true);
    expect(seen.meter).toBeGreaterThan(0);

    const away = step({ ...withPlayerAt(160, 300), guard: g, meter: 0.5 }, IDLE, 0.1);
    expect(away.seen).toBe(false);
    expect(away.meter).toBeLessThan(0.5);
  });

  it('catches the player once the meter fills', () => {
    const base = createInitialState();
    const g = { ...base.guard, pos: { x: 100, y: 440 }, angle: 0 };
    const s = run({ ...withPlayerAt(130, 440), guard: g }, IDLE, 3);
    expect(s.status).toBe('caught');
    expect(s.events).toEqual([]); // events only on the step they happen
  });

  it('wins when reaching the door', () => {
    const door = LEVEL.door;
    const s = step(withPlayerAt(door.x + door.w / 2, door.y + door.h + 5), { ...IDLE, dy: -1 }, 0.1);
    expect(s.status).toBe('won');
    expect(s.events).toContain('won');
  });

  it('sends a nearby guard to investigate a walking player, then back to patrol', () => {
    const base = createInitialState();
    const g = { ...base.guard, pos: { x: 200, y: 400 }, angle: Math.PI }; // facing away
    let s = step({ ...withPlayerAt(240, 400), guard: g }, { ...IDLE, dx: 1 }, 0.05);
    expect(s.guard.mode).toBe('investigate');
    expect(s.guard.target).not.toBeNull();

    s = run({ ...s, player: { ...s.player, pos: { x: 780, y: 480 } } }, IDLE, 20);
    expect(s.guard.mode).toBe('patrol');
  });

  it('does not alert the guard when sneaking at the same spot', () => {
    const base = createInitialState();
    const g = { ...base.guard, pos: { x: 200, y: 400 }, angle: Math.PI };
    const s = step({ ...withPlayerAt(240, 400), guard: g }, { ...IDLE, dx: 1, sneak: true }, 0.05);
    expect(s.guard.mode).toBe('patrol');
  });

  it('bonks into a car, with a cooldown', () => {
    const car = LEVEL.obstacles.find((o) => o.kind === 'car')!;
    const start = withPlayerAt(car.x - 10, car.y + car.h / 2);
    const first = step(start, { ...IDLE, dx: 1 }, 0.05);
    expect(first.events).toContain('bonk');
    expect(first.pings.some((p) => p.kind === 'bonk' && p.radius === BONK_NOISE)).toBe(true);
    const second = step(first, { ...IDLE, dx: 1 }, 0.05);
    expect(second.events).not.toContain('bonk');
  });

  it('tossing a loonie distracts the guard and uses one up', () => {
    const base = createInitialState();
    const g = { ...base.guard, pos: { x: 300, y: 440 }, angle: 0 }; // facing away from the player
    const base2 = withPlayerAt(100, 440);
    const start = { ...base2, guard: g, player: { ...base2.player, facing: { x: 1, y: 0 } } };
    const s = step(start, { ...IDLE, toss: true }, 0.05);
    expect(s.loonies).toBe(LOONIES - 1);
    expect(s.events).toContain('clink');
    expect(s.guard.mode).toBe('investigate');
    expect(s.guard.target!.x).toBeGreaterThan(100);
  });

  it('cannot toss with no loonies left', () => {
    const s = step(withPlayerAt(100, 440, { loonies: 0 }), { ...IDLE, toss: true }, 0.05);
    expect(s.events).not.toContain('clink');
  });

  it('freezes once the game is over', () => {
    const won = { ...createInitialState(), status: 'won' as const };
    expect(step(won, { ...IDLE, dx: 1 }, 1)).toEqual({ ...won, events: [] });
  });
});

describe('level balance', () => {
  function dash(delay: number): GameState {
    let s = createInitialState();
    for (let i = 0; i < 60 * 30 && s.status === 'playing'; i++) {
      const go = s.time >= delay;
      s = step(s, { dx: go ? 1 : 0, dy: go ? -1 : 0, sneak: false, toss: false }, 1 / 30);
    }
    return s;
  }

  it('punishes a blind dash for the door', () => {
    expect(dash(0).status).toBe('caught');
  });

  it('is winnable by waiting for the guard to patrol away', () => {
    expect(dash(8).status).toBe('won');
  });
});

describe('formatTime', () => {
  it('formats minutes and tenths', () => {
    expect(formatTime(0)).toBe('0:00.0');
    expect(formatTime(75.34)).toBe('1:15.3');
  });
});
