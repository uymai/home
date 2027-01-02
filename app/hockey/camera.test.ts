import { describe, expect, it } from 'vitest';
import { frameAround, nearestTo, sharedFocus } from './camera';

describe('sharedFocus', () => {
  // A view 100 feet across, keeping both ends at least 10 feet from the edge.
  const focus = (puck: number) => sharedFocus(50, puck, 100, 10);

  it('sits halfway between the player and the puck while both fit', () => {
    expect(focus(50)).toBe(50);
    expect(focus(90)).toBe(70);
    expect(focus(10)).toBe(30);
  });

  it('keeps the player well inside the view however far the puck goes', () => {
    for (let puck = -200; puck <= 300; puck += 5) {
      expect(Math.abs(focus(puck) - 50)).toBeLessThanOrEqual(40);
    }
  });

  it('eases back to the player once the puck is too far to show, without jumping', () => {
    expect(focus(400)).toBe(50);
    for (let puck = 50; puck <= 400; puck += 1) {
      expect(Math.abs(focus(puck + 1) - focus(puck))).toBeLessThanOrEqual(0.5);
    }
  });

  it('just follows the player in a view too small for both', () => {
    expect(sharedFocus(50, 60, 15, 10)).toBe(50);
  });
});

describe('frameAround', () => {
  it('covers every point with room to spare', () => {
    expect(frameAround([{ x: 10, y: 40 }, { x: 60, y: 20 }], 5)).toEqual({ left: 5, right: 65, top: 15, bottom: 45 });
  });
});

describe('nearestTo', () => {
  const spots = [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 30, y: 0 }];
  const at = (x: number) => nearestTo({ x, y: 0 }, spots, (spot) => spot, 20)?.id;

  it('finds the closest one within reach of a finger', () => {
    expect(at(5)).toBe('a');
    expect(at(18)).toBe('b');
    expect(at(51)).toBeUndefined();
  });
});
