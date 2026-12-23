import { describe, expect, it } from 'vitest';
import { contestChance, generateSeed, hashSeed, nextRandom, resolveContest, rollDie } from './dice';
import { Contest } from './types';

describe('seeded PRNG', () => {
  it('hashSeed is deterministic for the same string', () => {
    expect(hashSeed('checks-and-creases')).toBe(hashSeed('checks-and-creases'));
    expect(hashSeed('a')).not.toBe(hashSeed('b'));
  });

  it('nextRandom is deterministic and produces a value in [0, 1)', () => {
    const a = nextRandom(12345);
    const b = nextRandom(12345);
    expect(a).toEqual(b);
    expect(a.value).toBeGreaterThanOrEqual(0);
    expect(a.value).toBeLessThan(1);
  });

  it('nextRandom advances state so consecutive calls differ', () => {
    const first = nextRandom(12345);
    const second = nextRandom(first.nextState);
    expect(second.nextState).not.toBe(first.nextState);
  });

  it('rollDie stays within [1, sides] for every supported die across many draws', () => {
    const dice: Array<4 | 6 | 8 | 10 | 12 | 20> = [4, 6, 8, 10, 12, 20];
    for (const sides of dice) {
      let rngState = hashSeed(`die-${sides}`);
      for (let i = 0; i < 500; i += 1) {
        const roll = rollDie(sides, rngState);
        expect(Number.isInteger(roll.value)).toBe(true);
        expect(roll.value).toBeGreaterThanOrEqual(1);
        expect(roll.value).toBeLessThanOrEqual(sides);
        rngState = roll.nextState;
      }
    }
  });

  it('rollDie produces an identical sequence for two independent runs from the same seed', () => {
    const rollSequence = (seed: string) => {
      let rngState = hashSeed(seed);
      const rolls: number[] = [];
      for (let i = 0; i < 20; i += 1) {
        const roll = rollDie(20, rngState);
        rolls.push(roll.value);
        rngState = roll.nextState;
      }
      return rolls;
    };
    expect(rollSequence('same-seed')).toEqual(rollSequence('same-seed'));
  });

  it('generateSeed returns a non-empty lowercase alphanumeric string', () => {
    const seed = generateSeed();
    expect(seed.length).toBeGreaterThan(0);
    expect(seed).toMatch(/^[a-z0-9]+$/);
  });
});

const flat = (value: number) => ({ dice: [], modifiers: [{ label: 'flat', value }] });

describe('contests', () => {
  it('gives plain d20-vs-target odds, with ties going to the attacker', () => {
    const contest: Contest = { attack: { dice: [20], modifiers: [] }, defend: flat(11) };
    expect(contestChance(contest)).toBeCloseTo(0.5, 10);
  });

  it('always leaves a natural 1 failing and a natural 20 succeeding', () => {
    expect(contestChance({ attack: { dice: [20], modifiers: [] }, defend: flat(999) })).toBeCloseTo(0.05, 10);
    expect(contestChance({ attack: { dice: [20], modifiers: [] }, defend: flat(-999) })).toBeCloseTo(0.95, 10);
  });

  it('improves with attack modifiers', () => {
    const withBonus = (value: number): Contest => ({
      attack: { dice: [20, 8], modifiers: [{ label: 'legs', value }] },
      defend: { dice: [20, 8], modifiers: [] },
    });
    expect(contestChance(withBonus(5))).toBeGreaterThan(contestChance(withBonus(0)));
  });

  it('is deterministic, and reports dice that add up to its totals', () => {
    const contest: Contest = {
      attack: { dice: [20, 12], modifiers: [{ label: 'legs', value: 3 }] },
      defend: { dice: [20, 6], modifiers: [{ label: 'wall', value: 2 }] },
    };
    const first = resolveContest(contest, 42);
    expect(resolveContest(contest, 42)).toEqual(first);
    const sum = (rolls: { value: number }[]) => rolls.reduce((total, roll) => total + roll.value, 0);
    expect(first.attackTotal).toBe(sum(first.attackRolls) + 3);
    expect(first.defendTotal).toBe(sum(first.defendRolls) + 2);
  });

  it('actually wins about as often as the odds shown to the player', () => {
    const contest: Contest = {
      attack: { dice: [20, 12], modifiers: [{ label: 'legs', value: 3 }] },
      defend: { dice: [20, 8], modifiers: [{ label: 'wall', value: 5 }] },
    };
    let rngState = hashSeed('fair');
    let wins = 0;
    const trials = 20000;
    for (let i = 0; i < trials; i += 1) {
      const result = resolveContest(contest, rngState);
      rngState = result.nextState;
      wins += result.success ? 1 : 0;
    }
    expect(Math.abs(wins / trials - contestChance(contest))).toBeLessThan(0.015);
  });
});
