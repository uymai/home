// Shared types for the rules (rink.ts, dice.ts, engine.ts) and the UI (HockeyClient.tsx).
// Plain data shapes only: no React, no logic.

export type DieSides = 4 | 6 | 8 | 10 | 12 | 20;

export type Direction = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW';

// A cell on the movement grid, zero-indexed from the top-left. See rink.ts's
// FEET_PER_CELL for how this maps onto real-world feet.
export type Position = { col: number; row: number };

// Home defends the left net and attacks right; away is the mirror image.
export type Team = 'home' | 'away';

export type ProfileId = 'center' | 'wing' | 'defense' | 'goalie';

// What a character is good at. Every contest is a d20 plus one of these, so a bigger
// die means better on average, but never a guarantee.
export type SkillDice = {
  pass: DieSides;
  shoot: DieSides;
  check: DieSides;
  // Protecting the puck while someone checks you.
  handle: DieSides;
  // Stopping shots. Only the goalie ever rolls this.
  save: DieSides;
};

export type Profile = { id: ProfileId; name: string; role: string; perk: string; dice: SkillDice };

// One player on the ice. `profileId` points at the shared character sheet (PROFILES in
// engine.ts); everything else here changes as the game is played.
export type Skater = {
  id: string;
  team: Team;
  profileId: ProfileId;
  label: string;
  position: Position;
  // Steps this skater can still take this turn without spending the team's points.
  freeSteps: number;
  // Set by the `brace` action, "Protect puck" on screen; makes the puck harder to steal.
  braced: boolean;
  // Got into the attacking zone before the puck, and hasn't been back out since.
  offside: boolean;
};

// When carried, `position` always equals the carrier's position.
export type Puck = {
  carrierId: string | null;
  position: Position;
  // How many of their team's turns the carrier has started with the puck already theirs. So 0
  // for the rest of the turn they got it in, and back to 0 whenever it changes hands.
  turnsHeld: number;
  // Taken from the other team, on the ice or off a stick, since this team's last turn began.
  justWon: boolean;
  // While the puck is loose: the team that had it last. Null when carried or at a faceoff.
  lostBy: Team | null;
};

// --- Contests: any dice roll that decides a pass, shot or check -----------------------
export type Modifier = { label: string; value: number };
export type ContestSide = { dice: DieSides[]; modifiers: Modifier[] };
export type Contest = { attack: ContestSide; defend: ContestSide };

export type DieRoll = { sides: DieSides; value: number };
export type ContestResult = {
  success: boolean;
  attackRolls: DieRoll[];
  defendRolls: DieRoll[];
  attackTotal: number;
  defendTotal: number;
  nextState: number;
};

// The most recent contest, kept so the UI can show both players the dice.
export type ContestReport = {
  kind: 'pass' | 'shot' | 'check';
  headline: string;
  success: boolean;
  contest: Contest;
  result: ContestResult;
  // For a one-timer's shot: the pass that set it up.
  setup?: ContestReport;
};

// faceoff -> roll -> skate -> (end turn) -> roll -> skate -> ...
//    ^                  |
//    +-- goal/whistle --+----> game-over
export type Phase = 'faceoff' | 'roll' | 'skate' | 'game-over';

// One spot a skater could get to right now, by the cheapest way there.
export type SkateRoute = {
  to: Position;
  cost: number;
  // How far that is on the ice, in cells.
  length: number;
  // Labels of teammates who would end up offside because of it, the skater included.
  offside: string[];
  // The game as it would be on arrival.
  arrival: GameState;
};

export type GameState = {
  seed: string;
  rngState: number;
  phase: Phase;
  turn: Team;
  skaters: Skater[];
  puck: Puck;
  // This turn's movement: what was rolled, and what is left to spend.
  roll: number | null;
  points: number;
  // Added to the next movement roll, because the other team's check has just missed.
  bonusMovement: number;
  // Each turn allows one action: a shot, a check, protecting the puck, or a passing play.
  // Winning a check hands it straight back, to use on something else.
  actionUsed: boolean;
  // A passing play is under way: every pass this turn has connected, so another is allowed.
  passingOpen: boolean;
  // The goalie has kicked out a rebound this turn and nobody has tapped it back in yet.
  reboundLive: boolean;
  score: Record<Team, number>;
  winner: Team | null;
  faceoffRolls: Record<Team, number> | null;
  lastContest: ContestReport | null;
  // The game as it was before the last bit of skating, or null if there is nothing to take back.
  undo: GameState | null;
  log: string[];
};

export type GameAction =
  | { type: 'drop-puck' }
  | { type: 'roll' }
  | { type: 'step'; skaterId: string; direction: Direction }
  | { type: 'skate'; skaterId: string; to: Position }
  | { type: 'undo' }
  | { type: 'pass'; targetId: string }
  | { type: 'shoot' }
  | { type: 'one-timer'; targetId: string }
  | { type: 'check'; skaterId: string }
  | { type: 'brace' }
  | { type: 'end-turn' }
  | { type: 'new-game'; seed?: string };
