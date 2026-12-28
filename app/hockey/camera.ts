import { PointFt } from './rink';

// Where to point the camera, worked out in plain numbers so it can be tested without a browser.

export type Frame = { left: number; right: number; top: number; bottom: number };

// The smallest box with every point in it, plus some room around the edge.
export function frameAround(points: PointFt[], margin: number): Frame {
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  return { left: Math.min(...xs) - margin, right: Math.max(...xs) + margin, top: Math.min(...ys) - margin, bottom: Math.max(...ys) + margin };
}

// One axis of the view while skating. Halfway between the player and the puck shows both, as
// long as they fit. Past that it eases back to the player alone, so it never jumps.
export function sharedFocus(player: number, puck: number, viewSize: number, margin: number): number {
  const mostShift = Math.max(0, viewSize / 2 - margin);
  const halfway = (puck - player) / 2;
  const shift = Math.min(Math.abs(halfway), Math.max(0, 2 * mostShift - Math.abs(halfway)));
  return player + Math.sign(halfway) * shift;
}

// Whichever item a tap was closest to, if it was close enough to have been aimed at one.
export function nearestTo<T>(tap: PointFt, items: T[], where: (item: T) => PointFt, reach: number): T | undefined {
  const distance = (item: T) => Math.hypot(where(item).x - tap.x, where(item).y - tap.y);
  return items.filter((item) => distance(item) <= reach).sort((a, b) => distance(a) - distance(b))[0];
}
