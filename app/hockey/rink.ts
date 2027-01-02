// Everything about the ice itself: sizes, markings, which cells you can stand on, and
// the distance and angle maths the rules need. Nothing in here knows about turns or dice.
import { Direction, Position, Team } from './types';

// --- Rink geometry -----------------------------------------------------------------
// Modeled on a real NHL rink (200ft x 85ft, 28ft corner radius) at 5ft per grid cell.
// FEET_PER_CELL controls movement granularity (how far one "step" carries the
// character); RINK_LENGTH_FT/RINK_WIDTH_FT are *derived* from RINK_COLS/RINK_ROWS
// rather than hardcoded separately, so the gameplay grid and the physical rink size
// can never drift apart.
export const FEET_PER_CELL = 5;
export const RINK_COLS = 41;
export const RINK_ROWS = 17;
export const RINK_LENGTH_FT = RINK_COLS * FEET_PER_CELL;
export const RINK_WIDTH_FT = RINK_ROWS * FEET_PER_CELL;
export const CORNER_RADIUS_FT = 28;

// Both RINK_COLS and RINK_ROWS are odd, so these land on a single unambiguous
// center cell rather than splitting the difference between two middle cells.
export const CENTER_COL = Math.floor(RINK_COLS / 2);
export const CENTER_ROW = Math.floor(RINK_ROWS / 2);

// All the standard rink markings, in feet from the top-left corner. These are the
// single source of truth for both the SVG drawing in HockeyClient.tsx and the rules
// that depend on them (the red line, goal lines and nets).
export const CENTER_LINE_X_FT = RINK_LENGTH_FT / 2;
export const BLUE_LINE_OFFSET_FT = 25;
export const BLUE_LINE_X_FT: [number, number] = [CENTER_LINE_X_FT - BLUE_LINE_OFFSET_FT, CENTER_LINE_X_FT + BLUE_LINE_OFFSET_FT];
export const GOAL_LINE_OFFSET_FT = 11;
export const GOAL_LINE_X_FT: [number, number] = [GOAL_LINE_OFFSET_FT, RINK_LENGTH_FT - GOAL_LINE_OFFSET_FT];
export const CREASE_RADIUS_FT = 6;
export const FACEOFF_CIRCLE_RADIUS_FT = 15;
export const FACEOFF_DOT_RADIUS_FT = 1;
export const ZONE_FACEOFF_OFFSET_X_FT = 20;
export const ZONE_FACEOFF_OFFSET_Y_FT = 22;

export const RINK_MID_WIDTH_FT = RINK_WIDTH_FT / 2;

export type FaceoffCircle = { x: number; y: number; color: 'blue' | 'red' };

// 5 faceoff circles total: 1 blue circle at center ice, plus 2 red circles per
// zone (one above and one below the rink's mid-width line). GOAL_LINE_X_FT has
// one entry per end of the rink, so flatMap turns each goal line into its pair
// of zone circles, offset inward from the goal line and out from center ice.
export const FACEOFF_CIRCLES: FaceoffCircle[] = [
  { x: CENTER_LINE_X_FT, y: RINK_MID_WIDTH_FT, color: 'blue' },
  ...GOAL_LINE_X_FT.flatMap((goalLineX): FaceoffCircle[] => {
    const zoneX = goalLineX < CENTER_LINE_X_FT ? goalLineX + ZONE_FACEOFF_OFFSET_X_FT : goalLineX - ZONE_FACEOFF_OFFSET_X_FT;
    return [
      { x: zoneX, y: RINK_MID_WIDTH_FT - ZONE_FACEOFF_OFFSET_Y_FT, color: 'red' },
      { x: zoneX, y: RINK_MID_WIDTH_FT + ZONE_FACEOFF_OFFSET_Y_FT, color: 'red' },
    ];
  }),
];

// Is this grid cell part of the playable ice? The rink isn't a plain rectangle —
// the 4 corners are rounded off (like real boards), so a plain bounds check isn't
// enough. This is the standard "distance to a rounded rectangle" test:
//   1. First reject anything outside the rink's outer bounding box entirely.
//   2. dx/dy measure how far this point has strayed into one of the 4 corner
//      "bands" (the CORNER_RADIUS_FT-wide strip along each edge near a corner).
//      Outside those bands, dx or dy is 0, so the point is automatically inside
//      (straight edges and the interior never get excluded).
//   3. Inside a corner band, treat it like a quarter-circle: only cells within
//      CORNER_RADIUS_FT of the arc's center count as playable.
// The same CORNER_RADIUS_FT drives the SVG's rounded-corner boards rect in
// HockeyClient.tsx, so the visual boundary and the movement boundary always match.
export function isPlayableCell(col: number, row: number): boolean {
  // Test from the middle of the cell, not its corner, so a cell only counts as
  // "in bounds" if its center is actually on the ice.
  const x = (col + 0.5) * FEET_PER_CELL;
  const y = (row + 0.5) * FEET_PER_CELL;
  if (x < 0 || x > RINK_LENGTH_FT || y < 0 || y > RINK_WIDTH_FT) {
    return false;
  }
  const dx = Math.max(CORNER_RADIUS_FT - x, x - (RINK_LENGTH_FT - CORNER_RADIUS_FT), 0);
  const dy = Math.max(CORNER_RADIUS_FT - y, y - (RINK_WIDTH_FT - CORNER_RADIUS_FT), 0);
  return dx * dx + dy * dy <= CORNER_RADIUS_FT * CORNER_RADIUS_FT;
}

// --- Movement directions -------------------------------------------------------------
export const DIRECTIONS: Direction[] = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

const DIRECTION_DELTAS: Record<Direction, { dc: number; dr: number }> = {
  N: { dc: 0, dr: -1 },
  NE: { dc: 1, dr: -1 },
  E: { dc: 1, dr: 0 },
  SE: { dc: 1, dr: 1 },
  S: { dc: 0, dr: 1 },
  SW: { dc: -1, dr: 1 },
  W: { dc: -1, dr: 0 },
  NW: { dc: -1, dr: -1 },
};

export function directionDelta(direction: Direction): { dc: number; dr: number } {
  return DIRECTION_DELTAS[direction];
}

// The dot to restart from when play is stopped at `position`: the nearer of the two in that
// end of the ice, or center ice if it was between the blue lines.
export function faceoffDotFor(position: Position): Position {
  const { x, y } = cellCenterFt(position);
  const [leftBlueLine, rightBlueLine] = BLUE_LINE_X_FT;
  if (x >= leftBlueLine && x <= rightBlueLine) {
    return { col: CENTER_COL, row: CENTER_ROW };
  }
  const distanceTo = (circle: FaceoffCircle) => Math.hypot(circle.x - x, circle.y - y);
  const nearest = FACEOFF_CIRCLES.filter((circle) => circle.x < leftBlueLine === x < leftBlueLine && circle.color === 'red').reduce(
    (best, circle) => (distanceTo(circle) < distanceTo(best) ? circle : best),
  );
  return { col: Math.floor(nearest.x / FEET_PER_CELL), row: Math.floor(nearest.y / FEET_PER_CELL) };
}

// --- Nets and creases ------------------------------------------------------------------
export const NET_WIDTH_FT = 6;

// The net fills the cell directly behind each goal line, so nobody can skate through it.
const NET_CELL: Record<Team, Position> = {
  home: { col: 1, row: CENTER_ROW },
  away: { col: RINK_COLS - 2, row: CENTER_ROW },
};

// Where each goalie lines up: just in front of their own net.
export const GOALIE_HOME: Record<Team, Position> = {
  home: { col: 2, row: CENTER_ROW },
  away: { col: RINK_COLS - 3, row: CENTER_ROW },
};

export function isNetCell({ col, row }: Position): boolean {
  return Object.values(NET_CELL).some((net) => net.col === col && net.row === row);
}

// The 2x3 block of cells in front of a team's own net. The goalie may not leave it and
// nobody else may enter it.
export function isInCrease({ col, row }: Position, team: Team): boolean {
  const goalie = GOALIE_HOME[team];
  const towardCenter = team === 'home' ? 1 : -1;
  const depth = (col - goalie.col) * towardCenter;
  return (depth === 0 || depth === 1) && Math.abs(row - goalie.row) <= 1;
}

// Strictly past the red line, from the point of view of the attacking team.
export function isInAttackingHalf({ col }: Position, team: Team): boolean {
  return team === 'home' ? col > CENTER_COL : col < CENTER_COL;
}

// Past the blue line at the end this team is shooting at. A player on the line is still out.
export function isInAttackingZone(position: Position, team: Team): boolean {
  const { x } = cellCenterFt(position);
  return team === 'home' ? x > BLUE_LINE_X_FT[1] : x < BLUE_LINE_X_FT[0];
}

// --- Distances and angles --------------------------------------------------------------
export type PointFt = { x: number; y: number };

export function cellCenterFt({ col, row }: Position): PointFt {
  return { x: (col + 0.5) * FEET_PER_CELL, y: (row + 0.5) * FEET_PER_CELL };
}

// The middle of the goal mouth that `team` is shooting at.
export function targetGoalFt(team: Team): PointFt {
  return { x: GOAL_LINE_X_FT[team === 'home' ? 1 : 0], y: RINK_MID_WIDTH_FT };
}

export function isInFrontOfGoalLine(position: Position, team: Team): boolean {
  const { x } = cellCenterFt(position);
  const goal = targetGoalFt(team);
  return team === 'home' ? x < goal.x : x > goal.x;
}

export function distanceInCells(a: Position, b: Position): number {
  return Math.hypot(a.col - b.col, a.row - b.row);
}

export function distanceToGoalInCells(from: Position, team: Team): number {
  const point = cellCenterFt(from);
  const goal = targetGoalFt(team);
  return Math.hypot(goal.x - point.x, goal.y - point.y) / FEET_PER_CELL;
}

export function isAdjacent(a: Position, b: Position): boolean {
  return Math.max(Math.abs(a.col - b.col), Math.abs(a.row - b.row)) === 1;
}

// How far `point` is from the straight line segment between `from` and `to`. Used to
// decide whether a player is standing in a passing or shooting lane.
function distanceToSegmentFt(point: PointFt, from: PointFt, to: PointFt): number {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const lengthSquared = dx * dx + dy * dy;
  // `along` is how far down the segment the closest spot is: 0 = from, 1 = to. Clamping
  // it stops players *behind* the passer or receiver counting as "in the lane".
  const raw = lengthSquared === 0 ? 0 : ((point.x - from.x) * dx + (point.y - from.y) * dy) / lengthSquared;
  const along = Math.min(1, Math.max(0, raw));
  return Math.hypot(point.x - (from.x + along * dx), point.y - (from.y + along * dy));
}

export function distanceToPathInCells(point: Position, from: Position, to: Position): number {
  return distanceToSegmentFt(cellCenterFt(point), cellCenterFt(from), cellCenterFt(to)) / FEET_PER_CELL;
}

export function distanceToShotInCells(point: Position, from: Position, team: Team): number {
  return distanceToSegmentFt(cellCenterFt(point), cellCenterFt(from), targetGoalFt(team)) / FEET_PER_CELL;
}

// How far off to the side of the net a shooter is, in radians: 0 is straight out in front,
// a quarter turn is level with the goal line.
export function shotAngle(from: Position, team: Team): number {
  const point = cellCenterFt(from);
  const goal = targetGoalFt(team);
  return Math.atan2(Math.abs(goal.y - point.y), Math.abs(goal.x - point.x));
}

// Where `other` stands around `carrier`, compared with the net the carrier is attacking:
// 1 = directly between them and the net, 0 = level with them, -1 = directly behind.
export function goalSideness(other: Position, carrier: Position, carrierTeam: Team): number {
  const from = cellCenterFt(carrier);
  const goal = targetGoalFt(carrierTeam);
  const toGoal = { x: goal.x - from.x, y: goal.y - from.y };
  const toOther = { x: (other.col - carrier.col) * FEET_PER_CELL, y: (other.row - carrier.row) * FEET_PER_CELL };
  // The dot product of two directions is the cosine of the angle between them.
  return (toGoal.x * toOther.x + toGoal.y * toOther.y) / (Math.hypot(toGoal.x, toGoal.y) * Math.hypot(toOther.x, toOther.y));
}

export function isAgainstBoards({ col, row }: Position): boolean {
  return !isPlayableCell(col - 1, row) || !isPlayableCell(col + 1, row) || !isPlayableCell(col, row - 1) || !isPlayableCell(col, row + 1);
}

// How much room a goalie takes up, as a radius seen from above.
const GOALIE_RADIUS_FT = 2.2;

// How much of the net can the shooter actually see past the goalie? 1 = wide open,
// 0 = completely covered.
//
// Stand where the shooter is and look at the net: it spans some range of angles, from
// one post to the other. The goalie blocks a range of angles too, wider the closer they
// are to the shooter. Whatever part of the net's range the goalie doesn't overlap is
// open. Real goaltending falls out of this for free:
//   - coming out to challenge covers more net on a straight-on shot, but
//   - a goalie who is off the shooter's line covers little or nothing.
export function openNetFraction(shooter: Position, goalie: Position, team: Team): number {
  const from = cellCenterFt(shooter);
  const goal = targetGoalFt(team);
  const body = cellCenterFt(goalie);
  // Flip away's shots so both ends use the same "shooting to the right" maths.
  const facing = team === 'home' ? 1 : -1;
  const angleTo = (x: number, y: number) => Math.atan2(y - from.y, (x - from.x) * facing);

  const netLow = angleTo(goal.x, goal.y - NET_WIDTH_FT / 2);
  const netHigh = angleTo(goal.x, goal.y + NET_WIDTH_FT / 2);

  const goalieAngle = angleTo(body.x, body.y);
  const goalieDistance = Math.hypot(body.x - from.x, body.y - from.y);
  const goalieHalfWidth = Math.asin(Math.min(1, GOALIE_RADIUS_FT / goalieDistance));

  const covered = Math.min(netHigh, goalieAngle + goalieHalfWidth) - Math.max(netLow, goalieAngle - goalieHalfWidth);
  return 1 - Math.max(0, covered) / (netHigh - netLow);
}
