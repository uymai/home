import { describe, expect, it } from 'vitest';
import {
  CHARGE_TARGET,
  CLEAN_SWEEP_BONUS,
  MAX_ROUNDS,
  MIN_COLLECTION_SIZE,
  bustChance,
  createInitialState,
  formatSeed,
  generateDailySeed,
  getModuleTemplate,
  reduceGameState,
} from './engine';
import { CoreKind, CoreModule, GameAction, GameState } from './types';

let nextId = 1000;
function mod(kind: CoreKind): CoreModule {
  nextId += 1;
  return { id: `test-${nextId}`, ...getModuleTemplate(kind) };
}

/** A drawing-phase state whose bag (and collection) is exactly `bag`, drawn in order. */
function stateWithBag(bag: CoreModule[], overrides: Partial<GameState> = {}): GameState {
  const base = createInitialState(formatSeed('test-seed'));
  return { ...base, heatLimit: 7, collection: [...bag], bag: [...bag], ...overrides };
}

/** Draw every module in `order`, forcing each to be next via the Scanner peek mechanism. */
function drawInOrder(state: GameState, order: CoreModule[]): GameState {
  return order.reduce((current, module) => reduceGameState({ ...current, peek: module }, { type: 'draw-module' }), state);
}

function apply(state: GameState, actions: GameAction[]): GameState {
  return actions.reduce(reduceGameState, state);
}

describe('Warp Protocol engine', () => {
  describe('setup', () => {
    it('starts round 1 with the full starting collection in the bag', () => {
      const state = createInitialState(formatSeed('setup'));
      expect(state.status).toBe('playing');
      expect(state.roundStatus).toBe('drawing');
      expect(state.rounds).toBe(0);
      expect(state.charge).toBe(0);
      expect(state.chargeTarget).toBe(CHARGE_TARGET);
      expect(state.maxRounds).toBe(MAX_ROUNDS);
      expect(state.collection).toHaveLength(7);
      expect(state.bag.map((m) => m.id)).toEqual(state.collection.map((m) => m.id));
      expect(state.collection.filter((m) => m.kind === 'warp-core')).toHaveLength(1);
    });

    it('always offers Warp Cores and Stabilizers and picks the rest of the shop from the seed', () => {
      const a = createInitialState(formatSeed('shop-a'));
      const b = createInitialState(formatSeed('shop-a'));
      expect(a.shopKinds).toHaveLength(7);
      expect(a.shopKinds).toContain('warp-core');
      expect(a.shopKinds).toContain('stabilizer');
      expect(a.shopKinds).toEqual(b.shopKinds);

      const lineups = new Set(Array.from({ length: 20 }, (_, i) => createInitialState(formatSeed(`shop-${i}`)).shopKinds.join()));
      expect(lineups.size).toBeGreaterThan(1);
    });

    it('applies a seed modifier to the heat limit or starting flux', () => {
      const limits = new Set<number>();
      const fluxes = new Set<number>();
      for (let i = 0; i < 40; i += 1) {
        const state = createInitialState(formatSeed(`modifier-${i}`));
        limits.add(state.heatLimit);
        fluxes.add(state.flux);
      }
      expect([...limits].sort()).toEqual([6, 7, 8]);
      expect(fluxes.size).toBeGreaterThan(1);
    });

    it('builds daily seeds and accepts legacy seed formats', () => {
      const daily = createInitialState(generateDailySeed('2026-03-01'), { mode: 'daily' });
      expect(daily.seed).toBe('game-2.0.0:mods-7:daily-2026-03-01');
      expect(daily.dailyDate).toBe('2026-03-01');

      expect(createInitialState('game-1.2.0:mods-9:abc').shopKinds).toHaveLength(9);
      expect(createInitialState('v1:core:legacy-seed').roundStatus).toBe('drawing');
      expect(createInitialState('plain-seed').shopKinds).toHaveLength(7);
    });

    it('produces identical runs for identical seeds', () => {
      const actions: GameAction[] = [{ type: 'draw-module' }, { type: 'draw-module' }, { type: 'draw-module' }];
      const seed = formatSeed('deterministic');
      expect(apply(createInitialState(seed), actions)).toEqual(apply(createInitialState(seed), actions));
    });
  });

  describe('drawing', () => {
    it('moves a module from the bag into the drawn row and applies its effect', () => {
      const lens = mod('volatile-lens');
      const coil = mod('flux-coil');
      const next = drawInOrder(stateWithBag([lens, coil]), [lens]);
      expect(next.bag).toEqual([coil]);
      expect(next.drawn).toEqual([{ module: lens, effect: { flux: 4, charge: 0, heat: 3 } }]);
      expect(next.roundFlux).toBe(4);
      expect(next.roundHeat).toBe(3);
    });

    it('overheats when heat goes over the limit (not when it equals it) and asks for salvage', () => {
      const [a, b, c] = [mod('volatile-lens'), mod('volatile-lens'), mod('flux-coil')];
      const extra = mod('flux-coil');
      const atLimit = drawInOrder(stateWithBag([a, b, c, extra]), [a, b, c]);
      expect(atLimit.roundHeat).toBe(7);
      expect(atLimit.roundStatus).toBe('drawing');

      const over = drawInOrder(atLimit, [extra]);
      expect(over.roundHeat).toBe(8);
      expect(over.roundStatus).toBe('salvage');
      expect(reduceGameState(over, { type: 'draw-module' })).toBe(over);
      expect(reduceGameState(over, { type: 'stop-and-bank' })).toBe(over);
    });

    it('lets the player salvage either flux or charge after overheating', () => {
      const [core, lens, plug] = [mod('warp-core'), mod('volatile-lens'), mod('spark-plug')];
      const busted = drawInOrder(stateWithBag([core, lens, plug, mod('flux-coil')], { flux: 1 }), [core, lens, plug]);
      expect(busted.roundStatus).toBe('salvage');

      const keptFlux = reduceGameState(busted, { type: 'salvage', choice: 'flux' });
      expect(keptFlux.flux).toBe(1 + 6);
      expect(keptFlux.charge).toBe(0);
      expect(keptFlux.rounds).toBe(1);
      expect(keptFlux.roundStatus).toBe('shop');
      expect(keptFlux.history[0]).toMatchObject({ outcome: 'busted', salvaged: 'flux', flux: 6, charge: 0 });

      const keptCharge = reduceGameState(busted, { type: 'salvage', choice: 'charge' });
      expect(keptCharge.flux).toBe(1);
      expect(keptCharge.charge).toBe(1);
    });

    it('banks round resources and moves to the shop', () => {
      const [core, plug] = [mod('warp-core'), mod('spark-plug')];
      const drawn = drawInOrder(stateWithBag([core, plug, mod('flux-coil')]), [core, plug]);
      const banked = reduceGameState(drawn, { type: 'stop-and-bank' });
      expect(banked.roundStatus).toBe('shop');
      expect(banked.rounds).toBe(1);
      expect(banked.flux).toBe(drawn.flux + 2);
      expect(banked.charge).toBe(1);
      expect(banked.drawn).toEqual([]);
      expect(banked.history[0]).toMatchObject({ outcome: 'banked', bonuses: [] });
    });

    it('does not bank before anything is drawn', () => {
      const state = stateWithBag([mod('flux-coil')]);
      expect(reduceGameState(state, { type: 'stop-and-bank' })).toBe(state);
    });

    it('doubles round charge on a redline bank (heat exactly at the limit)', () => {
      const [core, lens, coil] = [mod('warp-core'), mod('volatile-lens'), mod('flux-coil')];
      const drawn = drawInOrder(stateWithBag([core, lens, coil, mod('flux-coil')]), [core, lens, coil]);
      expect(drawn.roundHeat).toBe(7);
      const banked = reduceGameState(drawn, { type: 'stop-and-bank' });
      expect(banked.charge).toBe(2);
      expect(banked.history[0].bonuses.map((b) => b.charge)).toEqual([1]);
    });

    it('auto-banks with a clean sweep bonus when the bag is emptied', () => {
      const [core, coil] = [mod('warp-core'), mod('flux-coil')];
      const swept = drawInOrder(stateWithBag([core, coil]), [core, coil]);
      expect(swept.roundStatus).toBe('shop');
      expect(swept.charge).toBe(1 + CLEAN_SWEEP_BONUS);
      expect(swept.history[0].outcome).toBe('clean-sweep');
    });

    it('starts the next round with the whole collection back in the bag', () => {
      const [core, coil, plug] = [mod('warp-core'), mod('flux-coil'), mod('spark-plug')];
      const banked = reduceGameState(drawInOrder(stateWithBag([core, coil, plug]), [core]), { type: 'stop-and-bank' });
      expect(reduceGameState(banked, { type: 'draw-module' })).toBe(banked);

      const next = reduceGameState(banked, { type: 'start-next-round' });
      expect(next.roundStatus).toBe('drawing');
      expect(next.bag).toHaveLength(3);
      expect(next.roundHeat).toBe(0);
    });
  });

  describe('win and loss', () => {
    it('wins when banked charge reaches the target and scores the round number', () => {
      const core = mod('warp-core');
      const state = stateWithBag([core, mod('flux-coil')], { charge: CHARGE_TARGET - 1, rounds: 4 });
      const won = reduceGameState(drawInOrder(state, [core]), { type: 'stop-and-bank' });
      expect(won.status).toBe('won');
      expect(won.rounds).toBe(5);
      expect(reduceGameState(won, { type: 'start-next-round' })).toBe(won);
    });

    it('loses when the last round ends short of the target', () => {
      const coil = mod('flux-coil');
      const state = stateWithBag([coil, mod('flux-coil')], { rounds: MAX_ROUNDS - 1 });
      const lost = reduceGameState(drawInOrder(state, [coil]), { type: 'stop-and-bank' });
      expect(lost.status).toBe('lost');
    });
  });

  describe('shop', () => {
    function shopState(overrides: Partial<GameState> = {}): GameState {
      return { ...createInitialState(formatSeed('shop')), roundStatus: 'shop', bag: [], ...overrides };
    }

    it('buys modules into the collection', () => {
      const state = shopState({ flux: 10 });
      const next = reduceGameState(state, { type: 'buy-module', kind: 'warp-core' });
      expect(next.flux).toBe(10 - getModuleTemplate('warp-core').cost);
      expect(next.collection).toHaveLength(state.collection.length + 1);
      expect(next.collection.at(-1)?.kind).toBe('warp-core');
    });

    it('refuses purchases that are unaffordable, unavailable, or mid-round', () => {
      const poor = shopState({ flux: 1 });
      expect(reduceGameState(poor, { type: 'buy-module', kind: 'warp-core' }).collection).toEqual(poor.collection);

      const missing = shopState({ flux: 50, shopKinds: ['warp-core', 'stabilizer'] });
      expect(reduceGameState(missing, { type: 'buy-module', kind: 'scanner' })).toBe(missing);

      const drawing = { ...shopState({ flux: 50 }), roundStatus: 'drawing' as const };
      expect(reduceGameState(drawing, { type: 'buy-module', kind: 'warp-core' })).toBe(drawing);
    });

    it('raises the heat limit at an increasing cost', () => {
      const state = shopState({ flux: 100 });
      const once = reduceGameState(state, { type: 'buy-heat-limit' });
      const twice = reduceGameState(once, { type: 'buy-heat-limit' });
      expect(once.heatLimit).toBe(state.heatLimit + 1);
      expect(once.flux).toBe(100 - state.nextHeatLimitCost);
      expect(twice.flux).toBe(once.flux - once.nextHeatLimitCost);
      expect(twice.nextHeatLimitCost).toBeGreaterThan(once.nextHeatLimitCost);
    });

    it('scraps modules for flux but never below the minimum collection size', () => {
      const state = shopState({ flux: 20 });
      const coil = state.collection.find((m) => m.kind === 'flux-coil')!;
      const scrapped = reduceGameState(state, { type: 'scrap-module', id: coil.id });
      expect(scrapped.collection.find((m) => m.id === coil.id)).toBeUndefined();
      expect(scrapped.flux).toBe(20 - state.scrapCost);

      const minimal = shopState({ flux: 20, collection: state.collection.slice(0, MIN_COLLECTION_SIZE) });
      expect(reduceGameState(minimal, { type: 'scrap-module', id: minimal.collection[0].id })).toBe(minimal);
    });
  });

  describe('bust chance', () => {
    it('is the share of bag modules that would overheat', () => {
      const bag = [mod('volatile-lens'), mod('flux-coil'), mod('flux-coil'), mod('stabilizer')];
      expect(bustChance(stateWithBag(bag, { roundHeat: 5 }))).toBe(0.25);
      expect(bustChance(stateWithBag(bag, { roundHeat: 7 }))).toBe(0.75);
      expect(bustChance(stateWithBag(bag, { roundHeat: 0 }))).toBe(0);
    });

    it('is certain either way when a Scanner has revealed the next module', () => {
      const lens = mod('volatile-lens');
      const stabilizer = mod('stabilizer');
      expect(bustChance(stateWithBag([lens, stabilizer], { roundHeat: 5, peek: lens }))).toBe(1);
      expect(bustChance(stateWithBag([lens, stabilizer], { roundHeat: 5, peek: stabilizer }))).toBe(0);
    });
  });

  describe('special modules', () => {
    it('Scanner reveals the next module, which is then drawn', () => {
      const scanner = mod('scanner');
      const rest = [mod('flux-coil'), mod('warp-core'), mod('spark-plug')];
      const scanned = drawInOrder(stateWithBag([scanner, ...rest]), [scanner]);
      expect(scanned.peek).not.toBeNull();
      const next = reduceGameState(scanned, { type: 'draw-module' });
      expect(next.drawn.at(-1)?.module).toEqual(scanned.peek);
      expect(next.peek).toBeNull();
    });

    it('Surge Tap yields 1 flux per module already drawn', () => {
      const [a, b, tap] = [mod('flux-coil'), mod('flux-coil'), mod('surge-tap')];
      const next = drawInOrder(stateWithBag([a, b, tap, mod('flux-coil')]), [a, b, tap]);
      expect(next.drawn.at(-1)?.effect).toEqual({ flux: 2, charge: 0, heat: 1 });
    });

    it('Harmony Core yields 2 flux per cooling module owned', () => {
      const harmony = mod('harmony-core');
      const bag = [harmony, mod('stabilizer'), mod('phase-anchor'), mod('flux-coil')];
      const next = drawInOrder(stateWithBag(bag), [harmony]);
      expect(next.drawn[0].effect).toEqual({ flux: 4, charge: 0, heat: 0 });
    });

    it('Redline Capacitor adds charge only when drawn near the limit', () => {
      const cap = mod('redline-capacitor');
      const bag = [cap, mod('flux-coil')];
      expect(drawInOrder(stateWithBag(bag, { roundHeat: 5 }), [cap]).drawn[0].effect).toEqual({ flux: 1, charge: 1, heat: 1 });
      expect(drawInOrder(stateWithBag(bag, { roundHeat: 4 }), [cap]).drawn[0].effect).toEqual({ flux: 1, charge: 0, heat: 1 });
    });

    it('Echo Module repeats the previous module with one extra heat', () => {
      const [core, echo] = [mod('warp-core'), mod('echo-module')];
      const next = drawInOrder(stateWithBag([core, echo, mod('flux-coil')]), [core, echo]);
      expect(next.drawn[1].effect).toEqual({ flux: 0, charge: 1, heat: 4 });
      expect(next.roundCharge).toBe(2);

      const lonely = drawInOrder(stateWithBag([echo, mod('flux-coil')]), [echo]);
      expect(lonely.drawn[0].effect).toEqual({ flux: 0, charge: 0, heat: 1 });
    });
  });
});
