import {
  CoreKind,
  CoreModule,
  DrawnModule,
  GameAction,
  GameMode,
  GameState,
  ResolvedEffect,
  RoundBonus,
  RoundOutcome,
  RoundSnapshot,
  SalvageChoice,
} from './types';

export const GAME_VERSION = '2.0.0';
export const CHARGE_TARGET = 15;
export const MAX_ROUNDS = 10;
export const START_HEAT_LIMIT = 7;
export const START_HEAT_LIMIT_COST = 6;
export const HEAT_LIMIT_COST_STEP = 3;
export const SCRAP_COST = 2;
export const MIN_COLLECTION_SIZE = 5;
export const CLEAN_SWEEP_BONUS = 1;
const DEFAULT_SHOP_SIZE = 7;

const START_COLLECTION: CoreKind[] = [
  'flux-coil',
  'flux-coil',
  'flux-coil',
  'spark-plug',
  'spark-plug',
  'stabilizer',
  'warp-core',
];

/** Always in the shop. The rest of the shop is drawn from SHOP_POOL per seed. */
const SHOP_ALWAYS: CoreKind[] = ['warp-core', 'stabilizer'];
const SHOP_POOL: CoreKind[] = [
  'spark-plug',
  'volatile-lens',
  'surge-tap',
  'harmony-core',
  'redline-capacitor',
  'echo-module',
  'scanner',
  'phase-anchor',
  'overclock-array',
];

type DrawContext = {
  drawn: DrawnModule[];
  heat: number;
  heatLimit: number;
  collection: CoreModule[];
};

const BLUEPRINTS: Record<CoreKind, Omit<CoreModule, 'id'>> = {
  'flux-coil': { name: 'Flux Coil', kind: 'flux-coil', icon: '〰', cost: 2, flux: 1, charge: 0, heat: 1 },
  'spark-plug': { name: 'Spark Plug', kind: 'spark-plug', icon: '⚡', cost: 3, flux: 2, charge: 0, heat: 2 },
  stabilizer: { name: 'Stabilizer', kind: 'stabilizer', icon: '❄', cost: 4, flux: 0, charge: 0, heat: -1 },
  'volatile-lens': { name: 'Volatile Lens', kind: 'volatile-lens', icon: '◈', cost: 5, flux: 4, charge: 0, heat: 3 },
  'warp-core': { name: 'Warp Core', kind: 'warp-core', icon: '✦', cost: 7, flux: 0, charge: 1, heat: 3 },
  'surge-tap': {
    name: 'Surge Tap',
    kind: 'surge-tap',
    icon: '↯',
    cost: 5,
    flux: 0,
    charge: 0,
    heat: 1,
    effectText: '+1 flux per module already drawn this round',
  },
  'harmony-core': {
    name: 'Harmony Core',
    kind: 'harmony-core',
    icon: '☯',
    cost: 5,
    flux: 0,
    charge: 0,
    heat: 0,
    effectText: '+2 flux per Stabilizer or Phase Anchor you own',
  },
  'redline-capacitor': {
    name: 'Redline Capacitor',
    kind: 'redline-capacitor',
    icon: '⚠',
    cost: 6,
    flux: 1,
    charge: 0,
    heat: 1,
    effectText: '+1 flux; also +1 charge if heat is within 2 of the limit when drawn',
  },
  'echo-module': {
    name: 'Echo Module',
    kind: 'echo-module',
    icon: '♺',
    cost: 7,
    flux: 0,
    charge: 0,
    heat: 1,
    effectText: 'Repeats the previous module (its heat +1)',
  },
  scanner: {
    name: 'Scanner',
    kind: 'scanner',
    icon: '◎',
    cost: 4,
    flux: 1,
    charge: 0,
    heat: 0,
    effectText: '+1 flux; reveals the next module before you draw it',
  },
  'phase-anchor': { name: 'Phase Anchor', kind: 'phase-anchor', icon: '⚓', cost: 7, flux: 1, charge: 0, heat: -2 },
  'overclock-array': {
    name: 'Overclock Array',
    kind: 'overclock-array',
    icon: '✸',
    cost: 10,
    flux: 3,
    charge: 1,
    heat: 4,
  },
};

const EFFECT_RESOLVERS: Partial<Record<CoreKind, (ctx: DrawContext) => ResolvedEffect>> = {
  'surge-tap': (ctx) => ({ flux: ctx.drawn.length, charge: 0, heat: 1 }),
  'harmony-core': (ctx) => ({
    flux: ctx.collection.filter((m) => m.kind === 'stabilizer' || m.kind === 'phase-anchor').length * 2,
    charge: 0,
    heat: 0,
  }),
  'redline-capacitor': (ctx) => ({
    flux: 1,
    charge: ctx.heat >= ctx.heatLimit - 2 ? 1 : 0,
    heat: 1,
  }),
  'echo-module': (ctx) => {
    const previous = ctx.drawn[ctx.drawn.length - 1]?.effect;
    return previous
      ? { flux: previous.flux, charge: previous.charge, heat: previous.heat + 1 }
      : { flux: 0, charge: 0, heat: 1 };
  },
};

// ---------------------------------------------------------------------------
// Seeds and randomness

function hashSeed(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function nextRandom(state: number): { value: number; nextState: number } {
  const nextState = (state + 0x6d2b79f5) >>> 0;
  let t = nextState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, nextState };
}

type ParsedSeed = { seed: string; payload: string; shopSize: number; dailyDate: string | null };

function parseSeed(rawSeed: string): ParsedSeed {
  const seed = rawSeed.trim();
  const versioned = /^game-[0-9.]+:mods-([0-9]+):(.+)$/.exec(seed);
  const legacy = /^v\d+:[a-z0-9-]+:(.+)$/.exec(seed);
  const payload = versioned ? versioned[2] : legacy ? legacy[1] : seed;
  const requested = versioned ? Number.parseInt(versioned[1], 10) : DEFAULT_SHOP_SIZE;
  const maxShop = SHOP_ALWAYS.length + SHOP_POOL.length;
  const shopSize = Math.max(SHOP_ALWAYS.length, Math.min(Number.isFinite(requested) ? requested : DEFAULT_SHOP_SIZE, maxShop));
  const dailyDate = payload.startsWith('daily-') ? payload.slice('daily-'.length) : null;
  return { seed, payload, shopSize, dailyDate };
}

export function formatSeed(payload: string, options?: { shopSize?: number }): string {
  return `game-${GAME_VERSION}:mods-${options?.shopSize ?? DEFAULT_SHOP_SIZE}:${payload}`;
}

export function generateSeed(): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return formatSeed(Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join(''));
}

export function generateDailySeed(dailyDate: string): string {
  return formatSeed(`daily-${dailyDate}`);
}

function selectShop(seed: string, shopSize: number): CoreKind[] {
  const pool = [...SHOP_POOL];
  const picked: CoreKind[] = [];
  let rng = hashSeed(`${seed}:shop`);
  while (picked.length < shopSize - SHOP_ALWAYS.length && pool.length > 0) {
    const roll = nextRandom(rng);
    rng = roll.nextState;
    picked.push(...pool.splice(Math.floor(roll.value * pool.length), 1));
  }
  return [...SHOP_ALWAYS, ...picked].sort((a, b) => BLUEPRINTS[a].cost - BLUEPRINTS[b].cost || a.localeCompare(b));
}

function seedModifier(seedHash: number): { heatDelta: number; flux: number; label: string } {
  switch (seedHash % 4) {
    case 0:
      return { heatDelta: -1, flux: 3, label: 'Volatile reactor: heat limit −1, but you start with 3 flux.' };
    case 1:
      return { heatDelta: 1, flux: 0, label: 'Reinforced reactor: heat limit +1.' };
    case 2:
      return { heatDelta: 0, flux: 5, label: 'Salvage cache: start with 5 flux.' };
    default:
      return { heatDelta: 0, flux: 0, label: 'Standard reactor.' };
  }
}

// ---------------------------------------------------------------------------
// Module helpers

function createModule(kind: CoreKind, id: number): CoreModule {
  return { id: `module-${id}`, ...BLUEPRINTS[kind] };
}

export function getModuleTemplate(kind: CoreKind): Omit<CoreModule, 'id'> {
  return BLUEPRINTS[kind];
}

function contextFor(state: GameState): DrawContext {
  return { drawn: state.drawn, heat: state.roundHeat, heatLimit: state.heatLimit, collection: state.collection };
}

function resolveEffect(core: CoreModule, ctx: DrawContext): ResolvedEffect {
  const resolver = EFFECT_RESOLVERS[core.kind];
  return resolver ? resolver(ctx) : { flux: core.flux, charge: core.charge, heat: core.heat };
}

/** What a module would do if drawn right now. */
export function previewEffect(state: GameState, core: CoreModule): ResolvedEffect {
  return resolveEffect(core, contextFor(state));
}

/** True when drawing this module right now would push heat over the limit. */
export function wouldBust(state: GameState, core: CoreModule): boolean {
  return state.roundHeat + previewEffect(state, core).heat > state.heatLimit;
}

/** Probability (0..1) that the next draw busts the round. */
export function bustChance(state: GameState): number {
  if (state.roundStatus !== 'drawing') return 0;
  if (state.peek) return wouldBust(state, state.peek) ? 1 : 0;
  if (state.bag.length === 0) return 0;
  return state.bag.filter((core) => wouldBust(state, core)).length / state.bag.length;
}

function shuffleIndex(length: number, rngState: number): { index: number; rngState: number } {
  const roll = nextRandom(rngState);
  return { index: Math.floor(roll.value * length), rngState: roll.nextState };
}

// ---------------------------------------------------------------------------
// Round flow

function roundBonuses(state: GameState, outcome: RoundOutcome): RoundBonus[] {
  const bonuses: RoundBonus[] = [];
  if (state.roundHeat === state.heatLimit && state.roundCharge > 0) {
    bonuses.push({ label: 'Redline bank (charge doubled)', charge: state.roundCharge });
  }
  if (outcome === 'clean-sweep') bonuses.push({ label: 'Clean sweep', charge: CLEAN_SWEEP_BONUS });
  return bonuses;
}

function finishRound(state: GameState, outcome: RoundOutcome, salvaged?: SalvageChoice): GameState {
  const number = state.rounds + 1;
  const bonuses = outcome === 'busted' ? [] : roundBonuses(state, outcome);
  const bonusCharge = bonuses.reduce((sum, bonus) => sum + bonus.charge, 0);
  const gainedFlux = outcome === 'busted' ? (salvaged === 'flux' ? state.roundFlux : 0) : state.roundFlux;
  const gainedCharge =
    outcome === 'busted' ? (salvaged === 'charge' ? state.roundCharge : 0) : state.roundCharge + bonusCharge;

  const snapshot: RoundSnapshot = {
    number,
    outcome,
    drawn: state.drawn,
    flux: gainedFlux,
    charge: gainedCharge,
    heat: state.roundHeat,
    bonuses,
    salvaged,
  };

  const flux = state.flux + gainedFlux;
  const charge = state.charge + gainedCharge;
  const won = charge >= state.chargeTarget;
  const lost = !won && number >= state.maxRounds;

  const bonusText = bonuses.map((bonus) => ` ${bonus.label} +${bonus.charge}.`).join('');
  const summary =
    outcome === 'busted'
      ? `Round ${number} overheated. Salvaged ${salvaged === 'flux' ? `${gainedFlux} flux` : `${gainedCharge} charge`}.`
      : `Round ${number} ${outcome === 'clean-sweep' ? 'swept clean' : 'banked'}: +${gainedFlux} flux, +${gainedCharge} charge.${bonusText}`;

  const log = [...state.log, summary];
  if (won) log.push(`Jump drive charged (${charge}/${state.chargeTarget}). Warp in round ${number}!`);
  if (lost) log.push(`Out of time. The drive reached ${charge}/${state.chargeTarget} charge.`);

  return {
    ...state,
    status: won ? 'won' : lost ? 'lost' : 'playing',
    roundStatus: 'shop',
    rounds: number,
    flux,
    charge,
    bag: [],
    drawn: [],
    peek: null,
    roundFlux: 0,
    roundCharge: 0,
    roundHeat: 0,
    history: [...state.history, snapshot],
    log,
  };
}

function drawModule(state: GameState): GameState {
  if (state.status !== 'playing' || state.roundStatus !== 'drawing' || state.bag.length === 0) {
    return state;
  }

  let rngState = state.rngState;
  let index: number;
  if (state.peek) {
    index = state.bag.findIndex((core) => core.id === state.peek?.id);
  } else {
    const roll = shuffleIndex(state.bag.length, rngState);
    index = roll.index;
    rngState = roll.rngState;
  }
  const core = state.bag[index];
  const bag = [...state.bag.slice(0, index), ...state.bag.slice(index + 1)];
  const effect = resolveEffect(core, contextFor(state));

  let peek: CoreModule | null = null;
  if (core.kind === 'scanner' && bag.length > 0) {
    const roll = shuffleIndex(bag.length, rngState);
    rngState = roll.rngState;
    peek = bag[roll.index];
  }

  const next: GameState = {
    ...state,
    bag,
    peek,
    rngState,
    drawn: [...state.drawn, { module: core, effect }],
    roundFlux: state.roundFlux + effect.flux,
    roundCharge: state.roundCharge + effect.charge,
    roundHeat: state.roundHeat + effect.heat,
    log: [...state.log, `Drew ${core.name}.${peek ? ` Scanner shows ${peek.name} is next.` : ''}`],
  };

  if (next.roundHeat > next.heatLimit) {
    return {
      ...next,
      roundStatus: 'salvage',
      log: [...next.log, `Overheat! ${next.roundHeat}/${next.heatLimit}. Choose what to salvage.`],
    };
  }
  if (bag.length === 0) {
    return finishRound(next, 'clean-sweep');
  }
  return next;
}

function stopAndBank(state: GameState): GameState {
  if (state.status !== 'playing' || state.roundStatus !== 'drawing' || state.drawn.length === 0) {
    return state;
  }
  return finishRound(state, 'banked');
}

function salvage(state: GameState, choice: SalvageChoice): GameState {
  if (state.status !== 'playing' || state.roundStatus !== 'salvage') {
    return state;
  }
  return finishRound(state, 'busted', choice);
}

function canShop(state: GameState): boolean {
  return state.status === 'playing' && state.roundStatus === 'shop';
}

function buyModule(state: GameState, kind: CoreKind): GameState {
  if (!canShop(state) || !state.shopKinds.includes(kind)) return state;
  const core = createModule(kind, state.nextModuleId);
  if (state.flux < core.cost) {
    return { ...state, log: [...state.log, `Not enough flux for ${core.name}.`] };
  }
  return {
    ...state,
    flux: state.flux - core.cost,
    collection: [...state.collection, core],
    nextModuleId: state.nextModuleId + 1,
    log: [...state.log, `Bought ${core.name} for ${core.cost} flux.`],
  };
}

function scrapModule(state: GameState, id: string): GameState {
  if (!canShop(state)) return state;
  const core = state.collection.find((m) => m.id === id);
  if (!core || state.collection.length <= MIN_COLLECTION_SIZE || state.flux < state.scrapCost) return state;
  return {
    ...state,
    flux: state.flux - state.scrapCost,
    collection: state.collection.filter((m) => m.id !== id),
    log: [...state.log, `Scrapped ${core.name}.`],
  };
}

function buyHeatLimit(state: GameState): GameState {
  if (!canShop(state) || state.flux < state.nextHeatLimitCost) return state;
  return {
    ...state,
    flux: state.flux - state.nextHeatLimitCost,
    heatLimit: state.heatLimit + 1,
    nextHeatLimitCost: state.nextHeatLimitCost + HEAT_LIMIT_COST_STEP,
    log: [...state.log, `Reinforced the reactor: heat limit ${state.heatLimit + 1}.`],
  };
}

function startRound(state: GameState): GameState {
  return {
    ...state,
    roundStatus: 'drawing',
    bag: [...state.collection],
    drawn: [],
    peek: null,
    roundFlux: 0,
    roundCharge: 0,
    roundHeat: 0,
  };
}

function startNextRound(state: GameState): GameState {
  if (!canShop(state)) return state;
  const next = startRound(state);
  return { ...next, log: [...next.log, `Round ${state.rounds + 1} of ${state.maxRounds}.`] };
}

export function createInitialState(seed: string, options?: { mode?: GameMode; dailyDate?: string | null }): GameState {
  const parsed = parseSeed(seed);
  const seedHash = hashSeed(parsed.seed);
  const modifier = seedModifier(seedHash);
  const collection = START_COLLECTION.map((kind, index) => createModule(kind, index + 1));
  const mode = options?.mode ?? 'random';

  const base: GameState = {
    mode,
    seed: parsed.seed,
    dailyDate: mode === 'daily' ? options?.dailyDate ?? parsed.dailyDate : null,
    shopKinds: selectShop(parsed.seed, parsed.shopSize),
    seedModifier: modifier.label,
    status: 'playing',
    roundStatus: 'shop',
    rounds: 0,
    maxRounds: MAX_ROUNDS,
    flux: modifier.flux,
    charge: 0,
    chargeTarget: CHARGE_TARGET,
    heatLimit: START_HEAT_LIMIT + modifier.heatDelta,
    nextHeatLimitCost: START_HEAT_LIMIT_COST,
    scrapCost: SCRAP_COST,
    collection,
    bag: [],
    drawn: [],
    peek: null,
    roundFlux: 0,
    roundCharge: 0,
    roundHeat: 0,
    history: [],
    rngState: seedHash,
    nextModuleId: collection.length + 1,
    log: [`New run: ${parsed.seed}`, modifier.label, `Round 1 of ${MAX_ROUNDS}.`],
  };

  return startRound(base);
}

export function reduceGameState(state: GameState, action: GameAction): GameState {
  switch (action.type) {
    case 'draw-module':
      return drawModule(state);
    case 'stop-and-bank':
      return stopAndBank(state);
    case 'salvage':
      return salvage(state, action.choice);
    case 'buy-module':
      return buyModule(state, action.kind);
    case 'scrap-module':
      return scrapModule(state, action.id);
    case 'buy-heat-limit':
      return buyHeatLimit(state);
    case 'start-next-round':
      return startNextRound(state);
    case 'new-run':
      return createInitialState(action.seed, { mode: action.mode, dailyDate: action.dailyDate });
    default:
      return state;
  }
}
