import type { GameState, Guard, Input, Obstacle, Rect, Vec } from './types';

// ---- Balance constants -----------------------------------------------------
export const WORLD_W = 800;
export const WORLD_H = 500;
export const PLAYER_RADIUS = 9;
export const GUARD_RADIUS = 10;

export const WALK_SPEED = 110;
export const SNEAK_SPEED = 55;
export const WALK_NOISE = 90;
export const BONK_NOISE = 140;
export const BONK_COOLDOWN = 0.6;
export const STEP_PING_INTERVAL = 0.4;

export const GUARD_PATROL_SPEED = 65;
export const GUARD_INVESTIGATE_SPEED = 85;
export const GUARD_TURN_RATE = 3;
export const GUARD_LOOK_AROUND = 2;
export const GUARD_SWEEP_RATE = 1.6;
export const INVESTIGATE_TIMEOUT = 7;

export const VISION_RANGE = 200;
export const VISION_FOV = (80 * Math.PI) / 180;
/** Inside a hedge you are invisible unless the guard is this close. */
export const HIDE_REVEAL_DISTANCE = 40;
export const DETECT_FILL_FAR = 1.1;
export const DETECT_FILL_NEAR = 3;
export const DETECT_DECAY = 0.5;

export const LOONIES = 2;
export const TOSS_DISTANCE = 150;
export const CLINK_HEARING = 400;
export const PING_LIFE = 0.7;

// ---- Level -----------------------------------------------------------------
export const LEVEL: {
  start: Vec;
  door: Rect;
  obstacles: Obstacle[];
  hedges: Rect[];
  waypoints: Vec[];
} = {
  start: { x: 40, y: 462 },
  door: { x: 350, y: 20, w: 100, h: 36 },
  obstacles: [
    // Storefront either side of the entrance
    { x: 0, y: 0, w: 350, h: 56, kind: 'wall' },
    { x: 450, y: 0, w: 350, h: 56, kind: 'wall' },
    // Parked cars
    { x: 100, y: 300, w: 40, h: 80, kind: 'car', color: '#2563eb' },
    { x: 180, y: 300, w: 40, h: 80, kind: 'car', color: '#a3a3a3' },
    { x: 580, y: 300, w: 40, h: 80, kind: 'car', color: '#16a34a' },
    { x: 660, y: 300, w: 40, h: 80, kind: 'car', color: '#eab308' },
    // Cart corral and light poles
    { x: 330, y: 250, w: 140, h: 36, kind: 'cart' },
    { x: 280, y: 160, w: 12, h: 12, kind: 'pole' },
    { x: 510, y: 160, w: 12, h: 12, kind: 'pole' },
  ],
  hedges: [
    { x: 230, y: 410, w: 90, h: 32 },
    { x: 480, y: 410, w: 90, h: 32 },
    { x: 40, y: 200, w: 70, h: 40 },
    { x: 690, y: 200, w: 70, h: 40 },
    { x: 250, y: 80, w: 70, h: 26 },
    { x: 480, y: 80, w: 70, h: 26 },
  ],
  waypoints: [
    { x: 240, y: 180 },
    { x: 560, y: 180 },
    { x: 560, y: 110 },
    { x: 240, y: 110 },
  ],
};

// ---- Geometry helpers ------------------------------------------------------
export function dist(a: Vec, b: Vec): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function normalizeAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

export function turnToward(angle: number, target: number, maxStep: number): number {
  const diff = normalizeAngle(target - angle);
  if (Math.abs(diff) <= maxStep) return target;
  return angle + Math.sign(diff) * maxStep;
}

export function circleHitsRect(c: Vec, r: number, rect: Rect): boolean {
  const nx = Math.max(rect.x, Math.min(c.x, rect.x + rect.w));
  const ny = Math.max(rect.y, Math.min(c.y, rect.y + rect.h));
  return (c.x - nx) ** 2 + (c.y - ny) ** 2 < r * r;
}

export function pointInRect(p: Vec, rect: Rect): boolean {
  return p.x >= rect.x && p.x <= rect.x + rect.w && p.y >= rect.y && p.y <= rect.y + rect.h;
}

function segmentHitsRect(a: Vec, b: Vec, rect: Rect): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const checks: [number, number][] = [
    [-dx, a.x - rect.x],
    [dx, rect.x + rect.w - a.x],
    [-dy, a.y - rect.y],
    [dy, rect.y + rect.h - a.y],
  ];
  for (const [p, q] of checks) {
    if (p === 0) {
      if (q < 0) return false;
    } else {
      const t = q / p;
      if (p < 0) {
        if (t > t1) return false;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return false;
        if (t < t1) t1 = t;
      }
    }
  }
  return true;
}

export function hasLineOfSight(a: Vec, b: Vec, obstacles: Rect[] = LEVEL.obstacles): boolean {
  return !obstacles.some((o) => segmentHitsRect(a, b, o));
}

/** Slides a circle by `delta`, resolving each axis separately. */
export function moveWithCollision(
  pos: Vec,
  delta: Vec,
  radius: number,
  obstacles: Rect[] = LEVEL.obstacles,
): { pos: Vec; hit: boolean } {
  let hit = false;
  let x = pos.x;
  let y = pos.y;

  const nextX = Math.max(radius, Math.min(WORLD_W - radius, x + delta.x));
  if (obstacles.some((o) => circleHitsRect({ x: nextX, y }, radius, o))) hit = true;
  else x = nextX;

  const nextY = Math.max(radius, Math.min(WORLD_H - radius, y + delta.y));
  if (obstacles.some((o) => circleHitsRect({ x, y: nextY }, radius, o))) hit = true;
  else y = nextY;

  return { pos: { x, y }, hit };
}

export function inVisionCone(guard: Pick<Guard, 'pos' | 'angle'>, target: Vec): boolean {
  const d = dist(guard.pos, target);
  if (d > VISION_RANGE) return false;
  if (d < 1) return true;
  const toTarget = Math.atan2(target.y - guard.pos.y, target.x - guard.pos.x);
  return Math.abs(normalizeAngle(toTarget - guard.angle)) <= VISION_FOV / 2;
}

export function isHidden(playerPos: Vec, guardPos: Vec, hedges: Rect[] = LEVEL.hedges): boolean {
  if (!hedges.some((h) => pointInRect(playerPos, h))) return false;
  return dist(playerPos, guardPos) > HIDE_REVEAL_DISTANCE;
}

export function noiseRadius(sneaking: boolean, moving: boolean, magnitude = 1): number {
  if (!moving || sneaking) return 0;
  return WALK_NOISE * magnitude;
}

export function guardSeesPlayer(guard: Guard, playerPos: Vec): boolean {
  return (
    inVisionCone(guard, playerPos) &&
    !isHidden(playerPos, guard.pos) &&
    hasLineOfSight(guard.pos, playerPos)
  );
}

export function formatTime(seconds: number): string {
  const total = Math.max(0, seconds);
  const m = Math.floor(total / 60);
  const s = total - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

// ---- State -----------------------------------------------------------------
export function createInitialState(): GameState {
  return {
    status: 'playing',
    time: 0,
    player: { pos: { ...LEVEL.start }, facing: { x: 0, y: -1 }, sneaking: false, moving: false },
    guard: {
      pos: { ...LEVEL.waypoints[2] },
      angle: Math.PI,
      mode: 'patrol',
      waypointIndex: 3,
      target: null,
      pause: 0,
      investigateTimer: 0,
      sweepDir: 1,
    },
    meter: 0,
    seen: false,
    loonies: LOONIES,
    pings: [],
    noiseTimer: 0,
    bonkCooldown: 0,
    events: [],
  };
}

function alertGuard(guard: Guard, pos: Vec): void {
  guard.mode = 'investigate';
  guard.target = { ...pos };
  guard.pause = 0;
  guard.investigateTimer = INVESTIGATE_TIMEOUT;
}

function updateGuard(guard: Guard, dt: number, seesPlayer: boolean, playerPos: Vec): void {
  if (seesPlayer) {
    // Stops and stares at whatever it spotted.
    const toPlayer = Math.atan2(playerPos.y - guard.pos.y, playerPos.x - guard.pos.x);
    guard.angle = turnToward(guard.angle, toPlayer, GUARD_TURN_RATE * dt);
    return;
  }

  if (guard.mode === 'investigate' && guard.target) {
    guard.investigateTimer -= dt;
    if (guard.pause > 0) {
      guard.pause -= dt;
      guard.angle = normalizeAngle(guard.angle + guard.sweepDir * GUARD_SWEEP_RATE * dt);
      if (guard.pause <= 0) {
        guard.mode = 'patrol';
        guard.target = null;
        guard.sweepDir = guard.sweepDir === 1 ? -1 : 1;
      }
      return;
    }
    if (guard.investigateTimer <= 0) {
      guard.mode = 'patrol';
      guard.target = null;
      return;
    }
    if (dist(guard.pos, guard.target) < 6) {
      guard.pause = GUARD_LOOK_AROUND;
      return;
    }
    walkToward(guard, guard.target, GUARD_INVESTIGATE_SPEED, dt);
    return;
  }

  const wp = LEVEL.waypoints[guard.waypointIndex];
  if (dist(guard.pos, wp) < 4) {
    guard.waypointIndex = (guard.waypointIndex + 1) % LEVEL.waypoints.length;
    return;
  }
  walkToward(guard, wp, GUARD_PATROL_SPEED, dt);
}

function walkToward(guard: Guard, target: Vec, speed: number, dt: number): void {
  const desired = Math.atan2(target.y - guard.pos.y, target.x - guard.pos.x);
  guard.angle = turnToward(guard.angle, desired, GUARD_TURN_RATE * dt);
  if (Math.abs(normalizeAngle(desired - guard.angle)) > 0.6) return; // pivot first
  const step = Math.min(speed * dt, dist(guard.pos, target));
  const moved = moveWithCollision(
    guard.pos,
    { x: Math.cos(guard.angle) * step, y: Math.sin(guard.angle) * step },
    GUARD_RADIUS,
  );
  guard.pos = moved.pos;
}

/** Advances the game by `dt` seconds. Pure: returns a new state. */
export function step(prev: GameState, input: Input, dt: number): GameState {
  if (prev.status !== 'playing') return { ...prev, events: [] };

  const events: GameState['events'] = [];
  const guard: Guard = { ...prev.guard, pos: { ...prev.guard.pos }, target: prev.guard.target && { ...prev.guard.target } };
  const player = { ...prev.player, pos: { ...prev.player.pos }, facing: { ...prev.player.facing } };
  const pings = prev.pings.map((p) => ({ ...p, age: p.age + dt })).filter((p) => p.age < PING_LIFE);
  let { noiseTimer, bonkCooldown, loonies } = prev;
  noiseTimer = Math.max(0, noiseTimer - dt);
  bonkCooldown = Math.max(0, bonkCooldown - dt);

  // --- Player movement
  const rawMag = Math.hypot(input.dx, input.dy);
  const mag = Math.min(1, rawMag);
  const moving = rawMag > 0.1;
  const sneaking = input.sneak;
  let hit = false;
  if (moving) {
    const ux = input.dx / rawMag;
    const uy = input.dy / rawMag;
    const speed = (sneaking ? SNEAK_SPEED : WALK_SPEED) * mag;
    const moved = moveWithCollision(player.pos, { x: ux * speed * dt, y: uy * speed * dt }, PLAYER_RADIUS);
    player.pos = moved.pos;
    hit = moved.hit;
    player.facing = { x: ux, y: uy };
  }
  player.sneaking = sneaking;
  player.moving = moving;

  // --- Win
  if (circleHitsRect(player.pos, PLAYER_RADIUS, LEVEL.door)) {
    events.push('won');
    return {
      ...prev,
      status: 'won',
      time: prev.time + dt,
      player,
      guard,
      pings,
      noiseTimer,
      bonkCooldown,
      loonies,
      events,
    };
  }

  // --- Noise
  const seesBefore = guardSeesPlayer(guard, player.pos);
  const radius = noiseRadius(sneaking, moving, mag);
  if (radius > 0) {
    if (noiseTimer <= 0) {
      pings.push({ pos: { ...player.pos }, radius, age: 0, kind: 'step' });
      noiseTimer = STEP_PING_INTERVAL;
    }
    if (!seesBefore && dist(guard.pos, player.pos) <= radius) alertGuard(guard, player.pos);
  }
  if (hit && moving && bonkCooldown <= 0) {
    bonkCooldown = BONK_COOLDOWN;
    events.push('bonk');
    pings.push({ pos: { ...player.pos }, radius: BONK_NOISE, age: 0, kind: 'bonk' });
    if (!seesBefore && dist(guard.pos, player.pos) <= BONK_NOISE) alertGuard(guard, player.pos);
  }

  // --- Toss a loonie
  if (input.toss && loonies > 0) {
    loonies -= 1;
    const land = moveWithCollision(
      player.pos,
      { x: player.facing.x * TOSS_DISTANCE, y: player.facing.y * TOSS_DISTANCE },
      2,
    ).pos;
    events.push('clink');
    pings.push({ pos: land, radius: 60, age: 0, kind: 'clink' });
    if (!seesBefore && dist(guard.pos, land) <= CLINK_HEARING) alertGuard(guard, land);
  }

  // --- Guard & detection
  const sees = guardSeesPlayer(guard, player.pos);
  updateGuard(guard, dt, sees, player.pos);
  let meter = prev.meter;
  if (sees) {
    const closeness = 1 - Math.min(1, dist(guard.pos, player.pos) / VISION_RANGE);
    meter += (DETECT_FILL_FAR + (DETECT_FILL_NEAR - DETECT_FILL_FAR) * closeness) * dt;
    if (!prev.seen) events.push('spotted');
  } else {
    meter -= DETECT_DECAY * dt;
  }
  meter = Math.max(0, Math.min(1, meter));

  let status: GameState['status'] = 'playing';
  if (meter >= 1) {
    status = 'caught';
    events.push('caught');
  }

  return {
    status,
    time: prev.time + dt,
    player,
    guard,
    meter,
    seen: sees,
    loonies,
    pings,
    noiseTimer,
    bonkCooldown,
    events,
  };
}
