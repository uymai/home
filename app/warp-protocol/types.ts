export type CoreKind =
  | 'flux-coil'
  | 'spark-plug'
  | 'stabilizer'
  | 'volatile-lens'
  | 'warp-core'
  | 'surge-tap'
  | 'harmony-core'
  | 'redline-capacitor'
  | 'echo-module'
  | 'scanner'
  | 'phase-anchor'
  | 'overclock-array';

export type GameMode = 'random' | 'seeded' | 'daily';
export type GameStatus = 'playing' | 'won' | 'lost';
/**
 * drawing  — a round is in progress
 * salvage  — the round just busted; the player must choose what to salvage
 * shop     — between rounds: buy, scrap, upgrade, then start the next round
 */
export type RoundStatus = 'drawing' | 'salvage' | 'shop';
export type RoundOutcome = 'banked' | 'busted' | 'clean-sweep';
export type SalvageChoice = 'flux' | 'charge';

export type ResolvedEffect = {
  flux: number;
  charge: number;
  heat: number;
};

export type CoreModule = {
  id: string;
  name: string;
  kind: CoreKind;
  /** Short glyph shown on the module chip. */
  icon: string;
  cost: number;
  flux: number;
  charge: number;
  heat: number;
  /** Human-readable rule text for modules whose effect isn't just their base numbers. */
  effectText?: string;
};

export type DrawnModule = {
  module: CoreModule;
  effect: ResolvedEffect;
};

export type RoundBonus = { label: string; charge: number };

export type RoundSnapshot = {
  number: number;
  outcome: RoundOutcome;
  drawn: DrawnModule[];
  flux: number;
  charge: number;
  heat: number;
  bonuses: RoundBonus[];
  salvaged?: SalvageChoice;
};

export type GameState = {
  mode: GameMode;
  seed: string;
  dailyDate: string | null;
  shopKinds: CoreKind[];
  seedModifier: string;

  status: GameStatus;
  roundStatus: RoundStatus;
  /** Completed rounds. */
  rounds: number;
  maxRounds: number;

  flux: number;
  charge: number;
  chargeTarget: number;
  heatLimit: number;
  nextHeatLimitCost: number;
  scrapCost: number;

  /** All owned modules; the bag is refilled from this at the start of every round. */
  collection: CoreModule[];
  bag: CoreModule[];
  drawn: DrawnModule[];
  /** Module revealed by a Scanner; it will be the next draw. */
  peek: CoreModule | null;

  roundFlux: number;
  roundCharge: number;
  roundHeat: number;

  history: RoundSnapshot[];
  rngState: number;
  nextModuleId: number;
  log: string[];
};

export type GameAction =
  | { type: 'draw-module' }
  | { type: 'stop-and-bank' }
  | { type: 'salvage'; choice: SalvageChoice }
  | { type: 'buy-module'; kind: CoreKind }
  | { type: 'scrap-module'; id: string }
  | { type: 'buy-heat-limit' }
  | { type: 'start-next-round' }
  | { type: 'new-run'; seed: string; mode?: GameMode; dailyDate?: string | null };
