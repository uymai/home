// The card basics every solitaire on the site shares: cards, decks, a seeded
// shuffle, and colours. Pure functions, no React, so each game's rules can be
// tested on their own.

export type Suit = 'S' | 'H' | 'D' | 'C';

export interface Card {
  id: string;
  suit: Suit;
  rank: number; // 1 = Ace … 13 = King
  faceUp: boolean;
}

export const SUITS: Suit[] = ['S', 'H', 'D', 'C'];
export const SUIT_SYMBOL: Record<Suit, string> = { S: '♠', H: '♥', D: '♦', C: '♣' };
export const RANK_LABEL = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

export function isRed(suit: Suit): boolean {
  return suit === 'H' || suit === 'D';
}

/** Small seeded PRNG so deals are reproducible in tests. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * One deck, Ace to King in each suit, face down. `copy` keeps ids unique when
 * a game uses more than one deck (Spider uses two).
 */
export function createDeck(suits: Suit[] = SUITS, copy?: number): Card[] {
  const deck: Card[] = [];
  for (const suit of suits) {
    for (let rank = 1; rank <= 13; rank++) {
      const id = `${RANK_LABEL[rank]}${suit}${copy === undefined ? '' : `-${copy}`}`;
      deck.push({ id, suit, rank, faceUp: false });
    }
  }
  return deck;
}

export function shuffle<T>(items: T[], rng: () => number): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function topOf<T>(pile: T[]): T | undefined {
  return pile[pile.length - 1];
}
