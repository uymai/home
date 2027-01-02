// Dice: seeded randomness, plus the one "contest" mechanic every pass, shot and check
// uses. Nothing in here knows about hockey.
import { Contest, ContestResult, ContestSide, DieRoll, DieSides } from './types';

// --- Seeded randomness -------------------------------------------------------------
// Everything here is a deterministic PRNG, not Math.random(). Given the same seed,
// the exact same sequence of rolls comes out every time — that's what makes the
// engine's dice rolls unit-testable (see "seeded PRNG" in engine.test.ts) and would
// let a future version support shareable/replayable game seeds.

// FNV-1a style string hash: turns an arbitrary seed string into a starting RNG state.
export function hashSeed(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

// mulberry32-style step: given a 32-bit state, produces one pseudo-random float in
// [0, 1) plus the next state to feed back in for the following call. State never
// lives outside GameState.rngState — there's no hidden global RNG to keep in sync.
export function nextRandom(state: number): { value: number; nextState: number } {
  const nextState = (state + 0x6d2b79f5) >>> 0;
  let t = nextState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, nextState };
}

// Rolls one die with the given number of sides, e.g. rollDie(20, rngState) for a d20.
export function rollDie(sides: DieSides, rngState: number): { value: number; nextState: number } {
  const random = nextRandom(rngState);
  const value = Math.floor(random.value * sides) + 1;
  return { value, nextState: random.nextState };
}

// Generates a random, URL/log-safe seed string for a fresh (non-replayed) game.
export function generateSeed(): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const seedChars: string[] = [];
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  for (let i = 0; i < bytes.length; i += 1) {
    seedChars.push(alphabet[bytes[i] % alphabet.length]);
  }
  return seedChars.join('');
}

// --- Contests --------------------------------------------------------------------------
// Attacker rolls their dice and adds modifiers, defender does the same, and the attacker
// wins if they meet or beat the defender's total. The attacker's first die is always the
// d20, and as in D&D a natural 1 always fails and a natural 20 always succeeds.
function isSuccess(natural: number, attackTotal: number, defendTotal: number): boolean {
  if (natural === 1) return false;
  if (natural === 20) return true;
  return attackTotal >= defendTotal;
}

function modifierTotal(side: ContestSide): number {
  return side.modifiers.reduce((total, modifier) => total + modifier.value, 0);
}

export function resolveContest(contest: Contest, rngState: number): ContestResult {
  let nextState = rngState;
  const rollAll = (dice: DieSides[]): DieRoll[] =>
    dice.map((sides) => {
      const roll = rollDie(sides, nextState);
      nextState = roll.nextState;
      return { sides, value: roll.value };
    });
  const total = (side: ContestSide, rolls: DieRoll[]) => rolls.reduce((sum, roll) => sum + roll.value, modifierTotal(side));

  const attackRolls = rollAll(contest.attack.dice);
  const defendRolls = rollAll(contest.defend.dice);
  const attackTotal = total(contest.attack, attackRolls);
  const defendTotal = total(contest.defend, defendRolls);
  const success = isSuccess(attackRolls[0].value, attackTotal, defendTotal);
  return { success, attackRolls, defendRolls, attackTotal, defendTotal, nextState };
}

// Every total a handful of dice can make, with how likely each one is.
function totalsOf(dice: DieSides[], start: number): Map<number, number> {
  let totals = new Map([[start, 1]]);
  for (const sides of dice) {
    const next = new Map<number, number>();
    for (const [total, chance] of totals) {
      for (let face = 1; face <= sides; face += 1) {
        next.set(total + face, (next.get(total + face) ?? 0) + chance / sides);
      }
    }
    totals = next;
  }
  return totals;
}

// The exact probability (0 to 1) that the attacker wins, worked out by adding up every
// combination rather than by sampling. This is the percentage printed on the buttons, so
// it has to agree with resolveContest: both go through isSuccess.
export function contestChance(contest: Contest): number {
  const [naturalDie, ...skillDice] = contest.attack.dice;
  const defendTotals = totalsOf(contest.defend.dice, modifierTotal(contest.defend));
  let chance = 0;
  for (let natural = 1; natural <= naturalDie; natural += 1) {
    const attackTotals = totalsOf(skillDice, modifierTotal(contest.attack) + natural);
    for (const [attackTotal, attackChance] of attackTotals) {
      for (const [defendTotal, defendChance] of defendTotals) {
        if (isSuccess(natural, attackTotal, defendTotal)) {
          chance += (attackChance * defendChance) / naturalDie;
        }
      }
    }
  }
  return chance;
}
