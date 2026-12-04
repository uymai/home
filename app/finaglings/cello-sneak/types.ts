export type Vec = { x: number; y: number };

export type Rect = { x: number; y: number; w: number; h: number };

export type ObstacleKind = 'wall' | 'car' | 'cart' | 'pole';

export type Obstacle = Rect & { kind: ObstacleKind; color?: string };

export type Status = 'playing' | 'won' | 'caught';

export type GuardMode = 'patrol' | 'investigate';

export type GameEvent = 'bonk' | 'clink' | 'spotted' | 'won' | 'caught';

export type Input = {
  /** Movement direction, each axis -1..1 (analog magnitude is respected up to 1). */
  dx: number;
  dy: number;
  sneak: boolean;
  /** True for exactly one step when the player taps toss. */
  toss: boolean;
};

export type Guard = {
  pos: Vec;
  angle: number;
  mode: GuardMode;
  waypointIndex: number;
  target: Vec | null;
  /** Seconds left looking around after reaching an investigation target. */
  pause: number;
  /** Seconds left before an investigation is abandoned. */
  investigateTimer: number;
  sweepDir: 1 | -1;
};

export type Ping = {
  pos: Vec;
  radius: number;
  age: number;
  kind: 'step' | 'bonk' | 'clink';
};

export type GameState = {
  status: Status;
  time: number;
  player: { pos: Vec; facing: Vec; sneaking: boolean; moving: boolean };
  guard: Guard;
  /** 0..1, caught at 1. */
  meter: number;
  seen: boolean;
  loonies: number;
  pings: Ping[];
  noiseTimer: number;
  bonkCooldown: number;
  /** One-shot events from the latest step, for sound and effects. */
  events: GameEvent[];
};
