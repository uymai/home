import { describe, expect, it } from 'vitest';
import {
  CORNER_RADIUS_FT,
  DIRECTIONS,
  FEET_PER_CELL,
  GOALIE_HOME,
  RINK_COLS,
  RINK_ROWS,
  RINK_WIDTH_FT,
  directionDelta,
  distanceInCells,
  distanceToPathInCells,
  isAdjacent,
  isInAttackingHalf,
  isInAttackingZone,
  isInCrease,
  isNetCell,
  isPlayableCell,
  openNetFraction,
} from './rink';

describe('rink geometry', () => {
  it('marks interior cells as playable', () => {
    const centerCol = Math.floor(RINK_COLS / 2);
    const centerRow = Math.floor(RINK_ROWS / 2);
    expect(isPlayableCell(centerCol, centerRow)).toBe(true);
  });

  it('marks out-of-bounds cells as not playable', () => {
    expect(isPlayableCell(-1, 3)).toBe(false);
    expect(isPlayableCell(RINK_COLS, 3)).toBe(false);
    expect(isPlayableCell(3, -1)).toBe(false);
    expect(isPlayableCell(3, RINK_ROWS)).toBe(false);
  });

  it('marks the exact corner tips as not playable, symmetric across all 4 corners', () => {
    expect(isPlayableCell(0, 0)).toBe(false);
    expect(isPlayableCell(RINK_COLS - 1, 0)).toBe(false);
    expect(isPlayableCell(0, RINK_ROWS - 1)).toBe(false);
    expect(isPlayableCell(RINK_COLS - 1, RINK_ROWS - 1)).toBe(false);
  });

  it('marks the midpoint of each straight edge as playable', () => {
    const centerCol = Math.floor(RINK_COLS / 2);
    const centerRow = Math.floor(RINK_ROWS / 2);
    expect(isPlayableCell(centerCol, 0)).toBe(true);
    expect(isPlayableCell(centerCol, RINK_ROWS - 1)).toBe(true);
    expect(isPlayableCell(0, centerRow)).toBe(true);
    expect(isPlayableCell(RINK_COLS - 1, centerRow)).toBe(true);
  });

  it('marks a point well inside a corner arc as not playable', () => {
    expect(isPlayableCell(1, 1)).toBe(false);
  });

  it('marks a point just outside the corner arc but still in bounds as playable', () => {
    const cornerRadiusCells = CORNER_RADIUS_FT / FEET_PER_CELL;
    const farEnough = Math.ceil(cornerRadiusCells) + 1;
    expect(isPlayableCell(farEnough, 0)).toBe(true);
    expect(isPlayableCell(0, farEnough)).toBe(true);
  });

  it('keeps the center cell playable', () => {
    const centerCol = Math.floor(RINK_COLS / 2);
    const centerRow = Math.floor(RINK_ROWS / 2);
    expect(isPlayableCell(centerCol, centerRow)).toBe(true);
  });

  it('keeps the corner radius smaller than half the rink width', () => {
    expect(CORNER_RADIUS_FT).toBeLessThan(RINK_WIDTH_FT / 2);
  });
});

describe('directions', () => {
  it('has exactly 8 unique compass directions', () => {
    expect(DIRECTIONS).toHaveLength(8);
    expect(new Set(DIRECTIONS).size).toBe(8);
  });

  it('maps each direction to a unique unit-vector delta with no (0,0)', () => {
    const deltas = DIRECTIONS.map(directionDelta);
    for (const delta of deltas) {
      expect([-1, 0, 1]).toContain(delta.dc);
      expect([-1, 0, 1]).toContain(delta.dr);
      expect(delta.dc === 0 && delta.dr === 0).toBe(false);
    }
    const uniqueDeltas = new Set(deltas.map((d) => `${d.dc},${d.dr}`));
    expect(uniqueDeltas.size).toBe(8);
  });
});

describe('nets and creases', () => {
  it('puts a solid net behind each goal line', () => {
    expect(isNetCell({ col: 1, row: 8 })).toBe(true);
    expect(isNetCell({ col: 39, row: 8 })).toBe(true);
    expect(isNetCell({ col: 20, row: 8 })).toBe(false);
  });

  it('gives each team its own crease, mirrored end to end', () => {
    for (let col = 0; col < RINK_COLS; col += 1) {
      for (let row = 0; row < RINK_ROWS; row += 1) {
        expect(isInCrease({ col, row }, 'home')).toBe(isInCrease({ col: RINK_COLS - 1 - col, row }, 'away'));
      }
    }
    expect(isInCrease(GOALIE_HOME.home, 'home')).toBe(true);
    expect(isInCrease(GOALIE_HOME.away, 'away')).toBe(true);
    expect(isInCrease(GOALIE_HOME.home, 'away')).toBe(false);
  });
});

describe('halves', () => {
  it('home attacks right, away attacks left, and the red line itself is neutral', () => {
    expect(isInAttackingHalf({ col: 21, row: 8 }, 'home')).toBe(true);
    expect(isInAttackingHalf({ col: 19, row: 8 }, 'home')).toBe(false);
    expect(isInAttackingHalf({ col: 19, row: 8 }, 'away')).toBe(true);
    expect(isInAttackingHalf({ col: 20, row: 8 }, 'home')).toBe(false);
    expect(isInAttackingHalf({ col: 20, row: 8 }, 'away')).toBe(false);
  });

  it('starts the attacking zone just past the blue line, mirrored for each team', () => {
    expect(isInAttackingZone({ col: 25, row: 8 }, 'home')).toBe(false);
    expect(isInAttackingZone({ col: 26, row: 8 }, 'home')).toBe(true);
    expect(isInAttackingZone({ col: 15, row: 8 }, 'away')).toBe(false);
    expect(isInAttackingZone({ col: 14, row: 8 }, 'away')).toBe(true);
  });
});

describe('distances', () => {
  it('treats all 8 neighbours as adjacent, but not the cell itself', () => {
    const cell = { col: 10, row: 8 };
    for (const direction of DIRECTIONS) {
      const { dc, dr } = directionDelta(direction);
      expect(isAdjacent(cell, { col: 10 + dc, row: 8 + dr })).toBe(true);
    }
    expect(isAdjacent(cell, cell)).toBe(false);
    expect(isAdjacent(cell, { col: 12, row: 8 })).toBe(false);
  });

  it('measures straight-line distance', () => {
    expect(distanceInCells({ col: 0, row: 0 }, { col: 3, row: 4 })).toBe(5);
  });

  it('measures how far a player is from a passing lane, not from the endless line through it', () => {
    const from = { col: 10, row: 8 };
    const to = { col: 20, row: 8 };
    expect(distanceToPathInCells({ col: 15, row: 8 }, from, to)).toBe(0);
    expect(distanceToPathInCells({ col: 15, row: 10 }, from, to)).toBe(2);
    expect(distanceToPathInCells({ col: 25, row: 8 }, from, to)).toBe(5);
  });
});

describe('openNetFraction', () => {
  const slot = { col: 30, row: 8 };
  const wideShot = { col: 34, row: 3 };

  it('is a fraction, and identical for mirror-image shots at either end', () => {
    for (let col = 21; col <= 37; col += 1) {
      for (let row = 0; row < RINK_ROWS; row += 1) {
        // Only the goalie can stand in the crease, so nobody ever shoots from there.
        if (isInCrease({ col, row }, 'away')) continue;
        const open = openNetFraction({ col, row }, { col: 37, row: 7 }, 'home');
        expect(open).toBeGreaterThanOrEqual(0);
        expect(open).toBeLessThanOrEqual(1);
        expect(openNetFraction({ col: 40 - col, row }, { col: 3, row: 7 }, 'away')).toBeCloseTo(open, 10);
      }
    }
  });

  it('shrinks when the goalie comes out to challenge a straight-on shot', () => {
    const deep = openNetFraction(slot, { col: 38, row: 8 }, 'home');
    const challenging = openNetFraction(slot, { col: 37, row: 8 }, 'home');
    expect(challenging).toBeLessThan(deep);
  });

  it('opens up when the goalie is off the shooting angle', () => {
    const onAngle = openNetFraction(wideShot, { col: 37, row: 7 }, 'home');
    const caughtOut = openNetFraction(wideShot, { col: 37, row: 9 }, 'home');
    expect(onAngle).toBeLessThan(caughtOut);
    expect(caughtOut).toBe(1);
  });
});
