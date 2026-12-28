// The rules of Checks and Creases: whose turn it is, what they may do, and what happens.
//
// It is written as a "reducer": reduceGameState(state, action) returns the next state and
// never modifies the one it was given. An illegal action returns the *same* state object,
// so callers can test `next === state` to see that nothing happened. No React in here,
// which is what lets engine.test.ts play whole games without a browser.
//
// A turn goes: roll a d20 (a d10 after a faceoff) for movement points, spend them skating any
// of your players, and at some point use your one action: a shot, a check, protecting the puck,
// or a passing play. A passing play is as many passes as connect, and can end in a one-timer,
// which is a pass and a shot rolled into one. A check that works gives you the action back, so you
// can do something with the puck; one that misses gives the other team extra movement. Points you haven't spent yet are "fresh legs" and
// make an action more likely to work, so the whole game is a trade between getting closer and
// acting early.
import { contestChance, generateSeed, hashSeed, nextRandom, resolveContest, rollDie } from './dice';
import {
  CENTER_COL,
  CENTER_ROW,
  DIRECTIONS,
  GOALIE_HOME,
  RINK_COLS,
  RINK_ROWS,
  directionDelta,
  distanceInCells,
  distanceToGoalInCells,
  distanceToPathInCells,
  distanceToShotInCells,
  faceoffDotFor,
  goalSideness,
  isAdjacent,
  isAgainstBoards,
  isInAttackingHalf,
  isInAttackingZone,
  isInCrease,
  isInFrontOfGoalLine,
  isNetCell,
  isPlayableCell,
  openNetFraction,
  shotAngle,
} from './rink';
import {
  Contest,
  ContestReport,
  DieSides,
  Direction,
  GameAction,
  GameState,
  Modifier,
  Position,
  Profile,
  ProfileId,
  Puck,
  SkateRoute,
  Skater,
  Team,
} from './types';

// --- Balance knobs ---------------------------------------------------------------------
// Every number that decides how the game *feels* is here. Change these freely: the tests
// check the direction of each rule (e.g. "further is harder"), not the exact values.
export const GOALS_TO_WIN = 3;
// Winning the draw takes up part of your turn, so that turn's movement die is smaller. It also
// keeps the winner from skating in alone and scoring before the other team has done anything.
const MOVEMENT_DIE = 20;
const FACEOFF_MOVEMENT_DIE = 10;
export const FORWARD_FREE_STEPS = 2;
export const DEFENSE_FAR_STEP_COST = 2;
export const BRACE_BONUS = 5;
const POINTS_PER_LEGS_BONUS = 2;
const PASS_BASE_TARGET = 8;
const PASS_CELLS_PER_PENALTY = 2;
const PASS_LANE_PENALTY = 4;
// Distance has to cost more than the fresh legs spent closing it (1 per POINTS_PER_LEGS_BONUS
// steps), or the best shot would always be from as far out as possible.
const SHOT_CELLS_PER_PENALTY = 1;
// Any closer than this and distance no longer matters.
const SHOT_POINT_BLANK_CELLS = 4;
const SHOT_BLOCK_PENALTY = 3;
// On top of distance, for a shot from outside the attacking zone, so that carrying the puck in
// is worth the trouble. (One-timers can't be taken from out there at all.)
const LONG_SHOT_PENALTY = 2;
// Goalie position slides between these: net wide open, to net completely covered.
const GOALIE_OPEN_NET = -4;
const GOALIE_FULL_COVER = 5;
// Carriers start with a small edge, so an average check is roughly a coin flip.
const PUCK_CONTROL_BONUS = 5;
// Holding on: a player's first full turn with the puck is free, and each one after that makes
// them this much worse at everything they do with it. End this many full turns still holding
// it and the puck is frozen: whistle, faceoff.
const COLD_HANDS_PENALTY = 2;
export const FREEZE_AFTER_TURNS = 3;
// Goalies are the hardest player to check, so they get far less time.
export const GOALIE_FREEZE_AFTER_TURNS = 1;
// Shooters get one too, so a clean look from in close is better than even.
const SHOOTER_BONUS = 5;
// Shooting from level with the goal line, where there is almost no net to see.
const SHARP_ANGLE_PENALTY = 8;
// Per opponent right beside the shooter, the passer, or the player being passed to.
const PRESSURE_PENALTY = 2;
// Checking: from in front of the carrier, from behind them, per teammate also closing in,
// and with the carrier pinned against the boards.
const GOAL_SIDE_BONUS = 2;
const FROM_BEHIND_PENALTY = -3;
const SUPPORT_BONUS = 2;
const BOARDS_BONUS = 2;
// Extra help for a one-timer shot, on top of the goalie being set for the passer.
const ONE_TIMER_BONUS = 2;
// Extra help for a tap-in off a rebound, with the goalie still scrambling.
const REBOUND_BONUS = 2;
// Win a check by this much, or on a natural 20, and you come away with the puck. Win it by
// less and the puck is only knocked loose, up to this many cells away.
export const CLEAN_STEAL_MARGIN = 5;
export const KNOCKED_LOOSE_CELLS = 4;
// Miss a check and you have skated yourself out of the play, so the other team gets this much
// extra on their next movement roll. Without it a check costs nothing to try, and everyone
// throws one every turn.
export const MISSED_CHECK_MOVEMENT = 3;
// Whoever has just won the puck is this much harder to check until their team's next turn
// starts. Without it, the same few players keep stealing the puck straight back. It is worth the
// same as protecting the puck, and the two don't add up: see canBrace.
export const JUST_WON_BONUS = 5;
// How close to the puck's path (in cells) you must be to get a stick on it.
const LANE_WIDTH_CELLS = 0.8;
// A pass shorter than this doesn't warm the puck up. Otherwise a goalie and a teammate beside the
// net could swap it back and forth all night, and nobody could get to them.
export const SHORT_PASS_CELLS = 3;
// Beat the shot by this much and the goalie holds on instead of leaving a rebound.
const GOALIE_HOLD_MARGIN = 5;

// --- Characters ------------------------------------------------------------------------
export const PROFILES: Record<ProfileId, Profile> = {
  center: {
    id: 'center',
    name: 'The Pivot',
    role: 'Center',
    perk: `First ${FORWARD_FREE_STEPS} steps each turn are free. Takes faceoffs.`,
    dice: { pass: 10, shoot: 8, check: 6, handle: 10, save: 4 },
  },
  wing: {
    id: 'wing',
    name: 'The Winger',
    role: 'Wing',
    perk: `First ${FORWARD_FREE_STEPS} steps each turn are free.`,
    dice: { pass: 6, shoot: 12, check: 6, handle: 8, save: 4 },
  },
  defense: {
    id: 'defense',
    name: 'The Blueliner',
    role: 'Defense',
    perk: `Steps past the red line cost ${DEFENSE_FAR_STEP_COST} points.`,
    dice: { pass: 8, shoot: 6, check: 12, handle: 6, save: 4 },
  },
  goalie: {
    id: 'goalie',
    name: 'The Netminder',
    role: 'Goalie',
    perk: 'Stays in the crease. Gets one turn to pass the puck before it is frozen.',
    dice: { pass: 8, shoot: 4, check: 4, handle: 6, save: 12 },
  },
};

export const TEAM_NAMES: Record<Team, string> = { home: 'Home', away: 'Away' };

// Faceoff positions for the home side. Away uses the same list flipped left-to-right.
const LINEUP: Array<{ key: string; label: string; profileId: ProfileId; position: Position }> = [
  { key: 'c', label: 'C', profileId: 'center', position: { col: CENTER_COL - 1, row: CENTER_ROW } },
  { key: 'lw', label: 'LW', profileId: 'wing', position: { col: CENTER_COL - 2, row: CENTER_ROW - 5 } },
  { key: 'rw', label: 'RW', profileId: 'wing', position: { col: CENTER_COL - 2, row: CENTER_ROW + 5 } },
  { key: 'ld', label: 'LD', profileId: 'defense', position: { col: CENTER_COL - 8, row: CENTER_ROW - 3 } },
  { key: 'rd', label: 'RD', profileId: 'defense', position: { col: CENTER_COL - 8, row: CENTER_ROW + 3 } },
  { key: 'g', label: 'G', profileId: 'goalie', position: GOALIE_HOME.home },
];

function freeStepsFor(profileId: ProfileId): number {
  return profileId === 'center' || profileId === 'wing' ? FORWARD_FREE_STEPS : 0;
}

// Columns a lined-up skater can stand in without being in a crease or behind a net.
const LINEUP_MIN_COL = 4;
const LINEUP_MAX_COL = RINK_COLS - 1 - LINEUP_MIN_COL;

// The centers face each other over the dot and the goalies stay home. Everyone else keeps the
// center-ice formation, slid along the rink with the dot and stopped short of the ends.
function lineupPosition(team: Team, profileId: ProfileId, position: Position, dot: Position): Position {
  const base = team === 'home' ? position : { col: RINK_COLS - 1 - position.col, row: position.row };
  if (profileId === 'goalie') {
    return base;
  }
  const col = Math.min(LINEUP_MAX_COL, Math.max(LINEUP_MIN_COL, base.col + dot.col - CENTER_COL));
  return { col, row: profileId === 'center' ? dot.row : base.row };
}

const CENTER_ICE: Position = { col: CENTER_COL, row: CENTER_ROW };

function lineUpForFaceoff(dot: Position): Skater[] {
  return (['home', 'away'] as const).flatMap((team) =>
    LINEUP.map(({ key, label, profileId, position }) => ({
      id: `${team}-${key}`,
      team,
      profileId,
      label,
      position: lineupPosition(team, profileId, position, dot),
      freeSteps: freeStepsFor(profileId),
      braced: false,
      offside: false,
    })),
  );
}

export function createInitialState(seed: string = generateSeed()): GameState {
  return {
    seed,
    rngState: hashSeed(seed),
    phase: 'faceoff',
    // Placeholder until the faceoff decides who really goes first.
    turn: 'home',
    skaters: lineUpForFaceoff(CENTER_ICE),
    puck: loosePuckAt(CENTER_ICE),
    roll: null,
    points: 0,
    bonusMovement: 0,
    actionUsed: false,
    passingOpen: false,
    reboundLive: false,
    score: { home: 0, away: 0 },
    winner: null,
    faceoffRolls: null,
    lastContest: null,
    undo: null,
    log: [`New game. First to ${GOALS_TO_WIN} goals wins.`],
  };
}

// --- Questions about the board -----------------------------------------------------------
export function opponentOf(team: Team): Team {
  return team === 'home' ? 'away' : 'home';
}

export function profileOf(skater: Skater): Profile {
  return PROFILES[skater.profileId];
}

export function nameOf(skater: Skater): string {
  return `${TEAM_NAMES[skater.team]} ${skater.label}`;
}

export function carrierOf(state: GameState): Skater | null {
  return state.skaters.find((skater) => skater.id === state.puck.carrierId) ?? null;
}

function skaterById(state: GameState, id: string): Skater | null {
  return state.skaters.find((skater) => skater.id === id) ?? null;
}

function skaterAt(state: GameState, { col, row }: Position): Skater | null {
  return state.skaters.find(({ position }) => position.col === col && position.row === row) ?? null;
}

function goalieOf(state: GameState, team: Team): Skater {
  const goalie = state.skaters.find((skater) => skater.team === team && skater.profileId === 'goalie');
  if (!goalie) {
    throw new Error(`The ${team} team has no goalie`);
  }
  return goalie;
}

function isSameCell(a: Position, b: Position): boolean {
  return a.col === b.col && a.row === b.row;
}

function isOpenIce(state: GameState, cell: Position): boolean {
  return isPlayableCell(cell.col, cell.row) && !isNetCell(cell) && !skaterAt(state, cell);
}

// --- Offside -----------------------------------------------------------------------------
// The puck has to cross the blue line before the attackers do. Anyone who got there first can't
// take a pass or pick up a loose puck until they have skated back out, even if the puck has
// caught up with them in the meantime. That is what stops a winger waiting by the net all game.
// They can still throw a check or pick off the other team's pass, because chasing the puck out of
// the zone is good defense. Winning it that way makes them the carrier, who is never offside.
export function isOffside(state: GameState, skater: Skater): boolean {
  if (skater.id === state.puck.carrierId || !isInAttackingZone(skater.position, skater.team)) {
    return false;
  }
  return skater.offside || !isInAttackingZone(state.puck.position, skater.team);
}

// Keeps each skater's status true to where the puck is now. Runs after every action, because a
// step, a pass or a steal can all move it over a blue line, which decides who is offside, or away
// from someone who was protecting it.
function updateSkaters(state: GameState): GameState {
  return {
    ...state,
    skaters: state.skaters.map((skater) => ({
      ...skater,
      offside: isOffside(state, skater),
      braced: skater.braced && skater.id === state.puck.carrierId,
    })),
  };
}

// --- Skating -----------------------------------------------------------------------------
// What one step onto `to` costs from the team's shared points.
export function stepCost(skater: Skater, to: Position): number {
  if (skater.freeSteps > 0) {
    return 0;
  }
  if (skater.profileId === 'defense' && isInAttackingHalf(to, skater.team)) {
    return DEFENSE_FAR_STEP_COST;
  }
  return 1;
}

export function stepTarget(skater: Skater, direction: Direction): Position {
  const { dc, dr } = directionDelta(direction);
  return { col: skater.position.col + dc, row: skater.position.row + dr };
}

function canStep(state: GameState, skater: Skater, direction: Direction): boolean {
  const to = stepTarget(skater, direction);
  if (state.phase !== 'skate' || skater.team !== state.turn || !isOpenIce(state, to)) {
    return false;
  }
  const creaseRuleOk =
    skater.profileId === 'goalie' ? isInCrease(to, skater.team) : !isInCrease(to, 'home') && !isInCrease(to, 'away');
  const touchesPuck = state.puck.carrierId === null && isSameCell(state.puck.position, to);
  const offsideRuleOk = !touchesPuck || !isOffside(state, { ...skater, position: to });
  return creaseRuleOk && offsideRuleOk && stepCost(skater, to) <= state.points;
}

// Every direction this skater could move right now. The UI highlights exactly these.
export function legalSteps(state: GameState, skaterId: string): Direction[] {
  const skater = skaterById(state, skaterId);
  return skater ? DIRECTIONS.filter((direction) => canStep(state, skater, direction)) : [];
}

function applyStep(state: GameState, skaterId: string, direction: Direction): GameState {
  const skater = skaterById(state, skaterId);
  if (!skater || !canStep(state, skater, direction)) {
    return state;
  }
  const to = stepTarget(skater, direction);
  const isCarrier = state.puck.carrierId === skater.id;
  const scoops = state.puck.carrierId === null && isSameCell(state.puck.position, to);
  return {
    ...state,
    points: state.points - stepCost(skater, to),
    skaters: state.skaters.map((entry) =>
      entry.id === skater.id ? { ...entry, position: to, freeSteps: Math.max(0, entry.freeSteps - 1) } : entry,
    ),
    puck: isCarrier ? { ...state.puck, position: to } : scoops ? givePuckTo({ ...skater, position: to }, state.puck.lostBy !== skater.team) : state.puck,
    log: scoops ? [...state.log, `${nameOf(skater)} picks up the loose puck.`] : state.log,
  };
}

// Everywhere this skater could get to this turn, each by its cheapest route, for tapping a far
// spot instead of every square on the way. This is Dijkstra's shortest path search: always take
// the cheapest spot found so far, call it settled, then see where one more step leads. The steps
// are real ones, so a route can never do anything that stepping by hand could not.
export function skateRoutes(state: GameState, skaterId: string): SkateRoute[] {
  const start = skaterById(state, skaterId);
  if (!start) {
    return [];
  }
  const wasOffside = state.skaters.filter((skater) => isOffside(state, skater)).map(({ id }) => id);
  const newlyOffside = (game: GameState) =>
    game.skaters.filter(({ id, team, offside }) => offside && team === start.team && !wasOffside.includes(id)).map(({ label }) => label);

  // Points come first. Between equally cheap routes, leave the fewest teammates offside, and then
  // take the shorter line so nobody zigzags.
  const price = (cost: number, stranded: number, length: number) => cost * 1e6 + stranded * 1e3 + length;
  const priceOf = ({ cost, offside, length }: SkateRoute) => price(cost, offside.length, length);
  // Being onside is part of where you are: an offside skater may have to go out past the blue
  // line and come back to a square they have already been on before they can touch the puck.
  const stopKey = ({ col, row }: Position, offside: boolean) => (row * RINK_COLS + col) * 2 + (offside ? 1 : 0);

  const first: SkateRoute = { to: start.position, cost: 0, length: 0, offside: [], arrival: updateSkaters(state) };
  const open = new Map<number, SkateRoute>([[stopKey(start.position, isOffside(state, start)), first]]);
  const settled = new Map<number, SkateRoute>();
  while (open.size > 0) {
    const [key, stop] = [...open].reduce((best, entry) => (priceOf(entry[1]) < priceOf(best[1]) ? entry : best));
    open.delete(key);
    settled.set(key, stop);
    for (const direction of DIRECTIONS) {
      const stepped = applyStep(stop.arrival, skaterId, direction);
      if (stepped === stop.arrival) {
        continue;
      }
      const arrival = updateSkaters(stepped);
      const skater = skaterById(arrival, skaterId)!;
      const route: SkateRoute = {
        to: skater.position,
        cost: state.points - arrival.points,
        length: stop.length + distanceInCells(stop.to, skater.position),
        offside: newlyOffside(arrival),
        arrival,
      };
      const routeKey = stopKey(route.to, skater.offside);
      const known = open.get(routeKey);
      if (!settled.has(routeKey) && (!known || priceOf(route) < priceOf(known))) {
        open.set(routeKey, route);
      }
    }
  }

  // Cheapest first, so where a square was reached both ways this keeps the cheaper one.
  const reached = new Set([stopKey(start.position, false)]);
  return [...settled.values()].filter(({ to }) => {
    const square = stopKey(to, false);
    const isNew = !reached.has(square);
    reached.add(square);
    return isNew;
  });
}

function applySkate(state: GameState, skaterId: string, to: Position): GameState {
  return skateRoutes(state, skaterId).find((route) => isSameCell(route.to, to))?.arrival ?? state;
}

// --- Actions: pass, shoot, check, protect the puck -----------------------------------------
// The passContest / shotContest / checkContest functions answer two questions at once: "is this
// allowed?" (null if not) and "what would be rolled?". The UI uses them to show odds and the
// reducer uses the same ones to roll, so the odds on a button can never be out of date.

export function legsBonus(points: number): number {
  return Math.floor(points / POINTS_PER_LEGS_BONUS);
}

function canAct(state: GameState): boolean {
  return state.phase === 'skate' && !state.actionUsed && state.points > 0;
}

// A passing play counts as one action however many passes it takes, so completing one leaves
// the door open for the next. Each pass costs a point and has to connect, which is the limit.
function canPass(state: GameState): boolean {
  return canAct(state) || (state.phase === 'skate' && state.passingOpen && state.points > 0);
}

// A tap-in is the one exception to one action a turn: shoot, get to your own rebound, and
// shoot again. The action must already be used, or it would just be an ordinary shot. Only
// this turn's team can have picked the puck up since, so whoever has it earned it.
function isTapIn(state: GameState): boolean {
  return state.phase === 'skate' && state.actionUsed && state.reboundLive && state.points > 0;
}

function freshLegs(state: GameState) {
  return { label: 'Fresh legs', value: legsBonus(state.points) };
}

// What holding the puck has cost the carrier so far. It follows the puck, not the player, so
// a teammate you pass to starts fresh. That is the reason to pass.
export function coldHands(state: GameState): Modifier {
  return { label: 'Cold hands', value: 0 - Math.max(0, state.puck.turnsHeld - 1) * COLD_HANDS_PENALTY };
}

// How many more turns the carrier can end, this one included, before the whistle: 1 means
// "get rid of it now". Null when the team whose turn it is doesn't have the puck.
export function turnsUntilFrozen(state: GameState): number | null {
  const carrier = carrierOf(state);
  if (carrier?.team !== state.turn) {
    return null;
  }
  const limit = carrier.profileId === 'goalie' ? GOALIE_FREEZE_AFTER_TURNS : FREEZE_AFTER_TURNS;
  // turnsHeld is 0 in the turn they got it, which is why that turn doesn't use any up. A goalie
  // handed a cold puck by the player beside them can already be past the limit.
  return Math.max(1, limit - state.puck.turnsHeld + 1);
}

// Opponents close enough to the line from `from` to `to` to pick off a pass, nearest first.
function interceptors(state: GameState, from: Skater, to: Skater): Skater[] {
  return state.skaters
    .filter((skater) => skater.team !== from.team && distanceToPathInCells(skater.position, from.position, to.position) <= LANE_WIDTH_CELLS)
    .sort((a, b) => distanceInCells(a.position, from.position) - distanceInCells(b.position, from.position));
}

// Opponents right beside a player. Goalies don't count (they are busy), and neither does
// anyone in `alreadyCounted`, so one defender is never charged for twice.
function pressureOn(state: GameState, skater: Skater, alreadyCounted: Skater[]): Skater[] {
  return state.skaters.filter(
    (other) =>
      other.team !== skater.team &&
      other.profileId !== 'goalie' &&
      !alreadyCounted.includes(other) &&
      isAdjacent(other.position, skater.position),
  );
}

export function passContest(state: GameState, targetId: string): Contest | null {
  const passer = carrierOf(state);
  const target = skaterById(state, targetId);
  if (!canPass(state) || !passer || !target || passer.team !== state.turn || target.team !== passer.team || target.id === passer.id || isOffside(state, target)) {
    return null;
  }
  const inLane = interceptors(state, passer, target);
  const onPasser = pressureOn(state, passer, inLane);
  const onTarget = pressureOn(state, target, [...inLane, ...onPasser]);
  return {
    attack: { dice: [20, profileOf(passer).dice.pass], modifiers: [freshLegs(state), coldHands(state)] },
    // Nobody rolls against a pass; it just has to beat a difficulty number.
    defend: {
      dice: [],
      modifiers: [
        { label: 'Base', value: PASS_BASE_TARGET },
        { label: 'Distance', value: Math.floor(distanceInCells(passer.position, target.position) / PASS_CELLS_PER_PENALTY) },
        { label: 'Players in lane', value: inLane.length * PASS_LANE_PENALTY },
        { label: 'Pressure', value: onPasser.length * PRESSURE_PENALTY },
        { label: 'Receiver covered', value: onTarget.length * PRESSURE_PENALTY },
      ],
    },
  };
}

export function shotContest(state: GameState, isOneTimer = false): Contest | null {
  const shooter = carrierOf(state);
  if (
    (!canAct(state) && !isTapIn(state)) ||
    !shooter ||
    shooter.team !== state.turn ||
    shooter.profileId === 'goalie' ||
    !isInAttackingHalf(shooter.position, shooter.team) ||
    !isInFrontOfGoalLine(shooter.position, shooter.team)
  ) {
    return null;
  }
  const goalie = goalieOf(state, opponentOf(shooter.team));
  const covered = 1 - openNetFraction(shooter.position, goalie.position, shooter.team);
  const cellsOut = distanceToGoalInCells(shooter.position, shooter.team) - SHOT_POINT_BLANK_CELLS;
  const distancePenalty = Math.floor(Math.max(0, cellsOut) / SHOT_CELLS_PER_PENALTY);
  // The goalie is left out because their positioning is already scored by `covered`.
  const blockers = state.skaters.filter(
    (skater) =>
      skater.team === goalie.team &&
      skater.id !== goalie.id &&
      distanceToShotInCells(skater.position, shooter.position, shooter.team) <= LANE_WIDTH_CELLS,
  );
  return {
    attack: {
      dice: [20, profileOf(shooter).dice.shoot],
      modifiers: [
        freshLegs(state),
        { label: 'Shooter', value: SHOOTER_BONUS },
        coldHands(state),
        ...(isOneTimer ? [{ label: 'One-timer', value: ONE_TIMER_BONUS }] : []),
        ...(isTapIn(state) ? [{ label: 'Rebound', value: REBOUND_BONUS }] : []),
      ],
    },
    defend: {
      dice: [20, profileOf(goalie).dice.save],
      modifiers: [
        { label: 'Goalie position', value: Math.round(GOALIE_OPEN_NET + covered * (GOALIE_FULL_COVER - GOALIE_OPEN_NET)) },
        { label: 'Distance', value: distancePenalty },
        { label: 'Long shot', value: isInAttackingZone(shooter.position, shooter.team) ? 0 : LONG_SHOT_PENALTY },
        // 1 - cosine is how much the net appears to shrink from the side: hardly at all at
        // first, then very quickly as you approach the goal line.
        { label: 'Sharp angle', value: Math.round((1 - Math.cos(shotAngle(shooter.position, shooter.team))) * SHARP_ANGLE_PENALTY) },
        { label: 'Bodies in lane', value: blockers.length * SHOT_BLOCK_PENALTY },
        { label: 'Pressure', value: pressureOn(state, shooter, blockers).length * PRESSURE_PENALTY },
      ],
    },
  };
}

// A one-timer is a pass that the receiver shoots without stopping the puck: two rolls, one
// action. The shot is worked out as if the pass had already arrived, so the goalie is
// judged against the receiver's angle while still standing where the passer drew them.
export type OneTimerContests = { pass: Contest; shot: Contest };

export function oneTimerContests(state: GameState, targetId: string): OneTimerContests | null {
  const pass = passContest(state, targetId);
  const target = skaterById(state, targetId);
  // Only from scoring position. That also keeps the passer honest: with the puck still outside,
  // anyone in the zone is offside, so there are no long bombs from your own goalie.
  if (!pass || !target || !isInAttackingZone(target.position, target.team)) {
    return null;
  }
  // The pass costs a point, so the shot gets slightly less from fresh legs. If that was the
  // last point there is nothing left to shoot with and shotContest says no.
  // Clearing `actionUsed` is for a one-timer that finishes a longer passing play.
  const shot = shotContest({ ...state, actionUsed: false, points: state.points - 1, puck: passedTo(target, state.puck) }, true);
  return shot && { pass, shot };
}

export function oneTimerChance({ pass, shot }: OneTimerContests): number {
  return contestChance(pass) * contestChance(shot);
}

// Where the checker is coming from matters as much as how fresh they are.
function checkPosition(state: GameState, checker: Skater, carrier: Skater): Modifier[] {
  const sideness = goalSideness(checker.position, carrier.position, carrier.team);
  // 0.5 is 60 degrees either side of the direct line to the net, or of directly behind.
  const goalSide = sideness >= 0.5;
  const behind = sideness <= -0.5;
  const support = state.skaters.filter(
    (skater) => skater.team === checker.team && skater.id !== checker.id && isAdjacent(skater.position, carrier.position),
  ).length;
  return [
    ...(goalSide ? [{ label: 'Goal side', value: GOAL_SIDE_BONUS }] : []),
    ...(behind ? [{ label: 'From behind', value: FROM_BEHIND_PENALTY }] : []),
    { label: 'Support', value: support * SUPPORT_BONUS },
    ...(isAgainstBoards(carrier.position) ? [{ label: 'Against the boards', value: BOARDS_BONUS }] : []),
  ];
}

export function checkContest(state: GameState, skaterId: string): Contest | null {
  const checker = skaterById(state, skaterId);
  const carrier = carrierOf(state);
  if (
    !canAct(state) ||
    !checker ||
    !carrier ||
    checker.team !== state.turn ||
    carrier.team === checker.team ||
    checker.profileId === 'goalie' ||
    !isAdjacent(checker.position, carrier.position)
  ) {
    return null;
  }
  return {
    attack: { dice: [20, profileOf(checker).dice.check], modifiers: [freshLegs(state), ...checkPosition(state, checker, carrier)] },
    defend: {
      dice: [20, profileOf(carrier).dice.handle],
      modifiers: [
        { label: 'Puck control', value: PUCK_CONTROL_BONUS },
        coldHands(state),
        ...(state.puck.justWon ? [{ label: 'Just won it', value: JUST_WON_BONUS }] : []),
        ...(carrier.braced ? [{ label: 'Protecting', value: BRACE_BONUS }] : []),
      ],
    },
  };
}

// Not for a player who has just won the puck, who is already as hard to check as this makes you.
export function canBrace(state: GameState): boolean {
  return canAct(state) && carrierOf(state)?.team === state.turn && !state.puck.justWon;
}

// Bookkeeping shared by every rolled action: roll it, charge a point, use up the action.
function rollAction(state: GameState, contest: Contest) {
  const result = resolveContest(contest, state.rngState);
  const rolled: GameState = { ...state, rngState: result.nextState, points: state.points - 1, actionUsed: true, passingOpen: false };
  const report = (kind: ContestReport['kind'], headline: string) => ({
    lastContest: { kind, headline, success: result.success, contest, result },
    log: [...state.log, `${headline} (${result.attackTotal} vs ${result.defendTotal})`],
  });
  return { result, rolled, report };
}

// `justWon` is for taking it from the other team, not for getting it from a teammate.
function givePuckTo(skater: Skater, justWon = false): Puck {
  return { carrierId: skater.id, position: skater.position, turnsHeld: 0, justWon, lostBy: null };
}

// The puck once a pass has arrived: warm again, unless it hardly went anywhere.
function passedTo(target: Skater, puck: Puck): Puck {
  const isShort = distanceInCells(puck.position, target.position) < SHORT_PASS_CELLS;
  return { ...givePuckTo(target), turnsHeld: isShort ? puck.turnsHeld : 0 };
}

// Drops the puck on a random empty cell close to `near`, widening the search in the
// unlikely case that everything nearby is occupied. Never in a crease: only one player in
// the game can go there, so the puck could sit out of everyone else's reach forever.
function knockLoose(state: GameState, near: Position, radius: number): GameState {
  const cells: Position[] = [];
  for (let col = 0; col < RINK_COLS; col += 1) {
    for (let row = 0; row < RINK_ROWS; row += 1) {
      const cell = { col, row };
      const inCrease = isInCrease(cell, 'home') || isInCrease(cell, 'away');
      if (distanceInCells(cell, near) <= radius && isOpenIce(state, cell) && !inCrease) {
        cells.push(cell);
      }
    }
  }
  if (cells.length === 0) {
    return knockLoose(state, near, radius + 1);
  }
  const random = nextRandom(state.rngState);
  return {
    ...state,
    rngState: random.nextState,
    puck: loosePuckAt(cells[Math.floor(random.value * cells.length)], carrierOf(state)?.team),
  };
}

function applyPass(state: GameState, targetId: string): GameState {
  const contest = passContest(state, targetId);
  const passer = carrierOf(state);
  const target = skaterById(state, targetId);
  if (!contest || !passer || !target) {
    return state;
  }
  const { result, rolled, report } = rollAction(state, contest);
  if (result.success) {
    return { ...rolled, passingOpen: true, puck: passedTo(target, state.puck), ...report('pass', `${nameOf(passer)} finds ${nameOf(target)}.`) };
  }
  const [thief] = interceptors(state, passer, target);
  if (thief) {
    return { ...rolled, puck: givePuckTo(thief, true), ...report('pass', `${nameOf(thief)} picks off the pass!`) };
  }
  return { ...knockLoose(rolled, target.position, 2), ...report('pass', `${nameOf(passer)}'s pass misses. Loose puck!`) };
}

// `passer` is whoever set it up, for a one-timer.
function applyShot(state: GameState, passer: Skater | null = null): GameState {
  const contest = shotContest(state, passer !== null);
  const shooter = carrierOf(state);
  if (!contest || !shooter) {
    return state;
  }
  const tapIn = isTapIn(state);
  const action = rollAction(state, contest);
  const { result, report } = action;
  // One tap-in a turn: spending it here is what stops an endless scramble.
  const rolled = { ...action.rolled, reboundLive: false };
  if (result.success) {
    const how = passer ? ` on the one-timer, from ${nameOf(passer)}` : tapIn ? ' on the rebound' : '';
    const score = { ...state.score, [shooter.team]: state.score[shooter.team] + 1 };
    const won = score[shooter.team] >= GOALS_TO_WIN;
    return {
      ...rolled,
      ...report('shot', `${nameOf(shooter)} scores${how}!`),
      score,
      ...faceoffAt(CENTER_ICE),
      ...(won ? { phase: 'game-over', winner: shooter.team } : {}),
    };
  }
  const goalie = goalieOf(state, opponentOf(shooter.team));
  if (result.defendTotal - result.attackTotal >= GOALIE_HOLD_MARGIN) {
    return { ...rolled, puck: givePuckTo(goalie), ...report('shot', `${nameOf(goalie)} saves it and holds on.`) };
  }
  // The turn carries on, so an attacker with movement left can chase the rebound.
  return { ...knockLoose({ ...rolled, reboundLive: !tapIn }, goalie.position, 3), ...report('shot', `${nameOf(goalie)} makes the save. Rebound!`) };
}

function applyOneTimer(state: GameState, targetId: string): GameState {
  const passer = carrierOf(state);
  if (!passer || !oneTimerContests(state, targetId)) {
    return state;
  }
  const passed = applyPass(state, targetId);
  if (!passed.lastContest?.success) {
    return passed;
  }
  // The pass used up the turn's action; hand it back just long enough to take the shot.
  const shot = applyShot({ ...passed, actionUsed: false }, passer);
  return { ...shot, lastContest: shot.lastContest && { ...shot.lastContest, setup: passed.lastContest } };
}

function applyCheck(state: GameState, skaterId: string): GameState {
  const contest = checkContest(state, skaterId);
  const checker = skaterById(state, skaterId);
  const carrier = carrierOf(state);
  if (!contest || !checker || !carrier) {
    return state;
  }
  const { result, rolled, report } = rollAction(state, contest);
  if (!result.success) {
    return { ...rolled, bonusMovement: MISSED_CHECK_MOVEMENT, ...report('check', `${nameOf(carrier)} shrugs off the check from ${nameOf(checker)}.`) };
  }
  // It worked, so they get their action back. They can't check again with it: the other team
  // no longer has the puck, and can't get it back this turn without a failed pass or shot.
  const won = { ...rolled, actionUsed: false };
  if (result.attackRolls[0].value === 20 || result.attackTotal - result.defendTotal >= CLEAN_STEAL_MARGIN) {
    return { ...won, puck: givePuckTo(checker, true), ...report('check', `${nameOf(checker)} takes the puck off ${nameOf(carrier)}!`) };
  }
  // It is still the checker's turn, so having movement left decides who gets to it first.
  return {
    ...knockLoose(won, carrier.position, KNOCKED_LOOSE_CELLS),
    ...report('check', `${nameOf(checker)} knocks the puck loose from ${nameOf(carrier)}!`),
  };
}

function applyBrace(state: GameState): GameState {
  const carrier = carrierOf(state);
  if (!canBrace(state) || !carrier) {
    return state;
  }
  return {
    ...state,
    points: state.points - 1,
    actionUsed: true,
    skaters: state.skaters.map((skater) => (skater.id === carrier.id ? { ...skater, braced: true } : skater)),
    log: [...state.log, `${nameOf(carrier)} protects the puck (+${BRACE_BONUS}).`],
  };
}

// --- Turn flow -----------------------------------------------------------------------------
function loosePuckAt(position: Position, lostBy: Team | null = null): Puck {
  return { carrierId: null, position, turnsHeld: 0, justWon: false, lostBy };
}

// Everything that resets when play stops and both teams line up again.
function faceoffAt(dot: Position) {
  return {
    phase: 'faceoff' as const,
    skaters: lineUpForFaceoff(dot),
    puck: loosePuckAt(dot),
    roll: null,
    points: 0,
    actionUsed: false,
    passingOpen: false,
    reboundLive: false,
    faceoffRolls: null,
  };
}

function endTurn(state: GameState): GameState {
  if (state.phase !== 'skate') {
    return state;
  }
  const carrier = carrierOf(state);
  if (!carrier || turnsUntilFrozen(state) !== 1) {
    return startTurn(state, opponentOf(state.turn));
  }
  // Frozen. Restarting in the same end is what makes this a punishment: freeze it by your own
  // net and the other team is one won faceoff from a shot.
  return {
    ...state,
    ...faceoffAt(faceoffDotFor(carrier.position)),
    lastContest: null,
    log: [...state.log, `Whistle! ${nameOf(carrier)} held on too long and froze the puck.`],
  };
}

function startTurn(state: GameState, turn: Team): GameState {
  return {
    ...state,
    phase: 'roll',
    turn,
    puck: carrierOf(state)?.team === turn ? { ...state.puck, turnsHeld: state.puck.turnsHeld + 1, justWon: false } : state.puck,
    roll: null,
    points: 0,
    actionUsed: false,
    passingOpen: false,
    reboundLive: false,
    // Only the incoming team is refreshed, so a brace survives the opponent's turn, which
    // is the whole point of bracing.
    skaters: state.skaters.map((skater) => {
      const freeSteps = freeStepsFor(skater.profileId);
      return skater.team === turn ? { ...skater, freeSteps, braced: false } : { ...skater, freeSteps };
    }),
  };
}

function dropPuck(state: GameState): GameState {
  if (state.phase !== 'faceoff') {
    return state;
  }
  let { rngState } = state;
  let home = 0;
  let away = 0;
  // Ties are re-rolled; both start at 0 so this always rolls at least once.
  while (home === away) {
    const homeRoll = rollDie(20, rngState);
    const awayRoll = rollDie(20, homeRoll.nextState);
    home = homeRoll.value;
    away = awayRoll.value;
    rngState = awayRoll.nextState;
  }
  const winner: Team = home > away ? 'home' : 'away';
  const center = skaterById(state, `${winner}-c`);
  if (!center) {
    throw new Error(`The ${winner} team has no center`);
  }
  return startTurn(
    {
      ...state,
      rngState,
      puck: givePuckTo(center),
      faceoffRolls: { home, away },
      lastContest: null,
      log: [...state.log, `${TEAM_NAMES[winner]} wins the faceoff (home ${home}, away ${away}).`],
    },
    winner,
  );
}

// The die the current turn rolls for movement. `faceoffRolls` is only set between a faceoff and
// the roll that follows it, so it tells us which kind of turn this is.
export function movementDie(state: GameState): DieSides {
  return state.faceoffRolls ? FACEOFF_MOVEMENT_DIE : MOVEMENT_DIE;
}

function rollForPoints(state: GameState): GameState {
  if (state.phase !== 'roll') {
    return state;
  }
  const die = movementDie(state);
  const roll = rollDie(die, state.rngState);
  return {
    ...state,
    rngState: roll.nextState,
    phase: 'skate',
    roll: roll.value,
    points: roll.value + state.bonusMovement,
    bonusMovement: 0,
    // Cleared here rather than when the turn changes hands, so the incoming player gets to
    // see what just happened before rolling.
    lastContest: null,
    faceoffRolls: null,
    log: [...state.log, `${TEAM_NAMES[state.turn]} rolls a ${roll.value} on the d${die} for movement${state.bonusMovement > 0 ? `, +${state.bonusMovement} for the missed check` : ''}.`],
  };
}

// The single entry point HockeyClient.tsx sends every action through.
export function reduceGameState(state: GameState, action: GameAction): GameState {
  if (action.type === 'undo') {
    return state.undo ?? state;
  }
  const next = applyAction(state, action);
  // An illegal action has to hand back the very same object, so leave that one alone.
  if (next === state) {
    return state;
  }
  // Skating can be taken back, because it rolls no dice and so gives nothing away. Everything
  // else is final.
  const isSkating = action.type === 'step' || action.type === 'skate';
  return { ...updateSkaters(next), undo: isSkating ? state : null };
}

function applyAction(state: GameState, action: Exclude<GameAction, { type: 'undo' }>): GameState {
  switch (action.type) {
    case 'drop-puck':
      return dropPuck(state);
    case 'roll':
      return rollForPoints(state);
    case 'step':
      return applyStep(state, action.skaterId, action.direction);
    case 'skate':
      return applySkate(state, action.skaterId, action.to);
    case 'pass':
      return applyPass(state, action.targetId);
    case 'shoot':
      return applyShot(state);
    case 'one-timer':
      return applyOneTimer(state, action.targetId);
    case 'check':
      return applyCheck(state, action.skaterId);
    case 'brace':
      return applyBrace(state);
    case 'end-turn':
      return endTurn(state);
    case 'new-game':
      return createInitialState(action.seed);
  }
}
