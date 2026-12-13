import { describe, expect, it } from 'vitest';
import { dailySeed, dateKey, dealQuery, parseParams, shareText } from './daily';
import { moveCards, mulberry32, nearlyWonGame, newGame } from './engine';

describe('daily deal', () => {
  it('uses the local calendar date', () => {
    expect(dateKey(new Date(2026, 11, 3, 23, 59))).toBe('2026-12-03');
  });

  it('gives everyone the same seed for a date, and a different one tomorrow', () => {
    expect(dailySeed('2026-12-13')).toBe(dailySeed('2026-12-13'));
    expect(dailySeed('2026-12-13')).not.toBe(dailySeed('2026-12-14'));
    expect(newGame(1, mulberry32(dailySeed('2026-12-13')))).toEqual(newGame(1, mulberry32(dailySeed('2026-12-13'))));
  });
});

describe('parseParams', () => {
  const today = '2026-12-13';

  it('reads a seed and draw mode', () => {
    expect(parseParams('?seed=12345&draw=3', today)).toEqual({ seed: 12345, daily: null, draw: 3, test: null });
  });

  it('treats a bare ?daily as today', () => {
    expect(parseParams('?daily', today).daily).toBe(today);
    expect(parseParams('?daily=2026-01-02', today).daily).toBe('2026-01-02');
    expect(parseParams('?daily=nonsense', today).daily).toBe(today);
  });

  it('ignores junk', () => {
    expect(parseParams('?seed=abc&draw=2', today)).toEqual({ seed: null, daily: null, draw: null, test: null });
  });

  it('round-trips through dealQuery', () => {
    expect(parseParams(dealQuery({ seed: 42, daily: null }, 1), today)).toMatchObject({ seed: 42, draw: 1 });
    expect(parseParams(dealQuery({ seed: 1, daily: '2026-12-01' }, 3), today)).toMatchObject({ daily: '2026-12-01', draw: 3 });
  });
});

describe('shareText', () => {
  it('reports a solved daily', () => {
    const game = { ...nearlyWonGame(3), moves: 112 };
    const text = shareText({ game, seed: 9, daily: '2026-12-13', won: true, ms: 272_000, undos: 0, url: 'https://x/s?daily=2026-12-13&draw=3' });
    expect(text).toBe('Solitaire Daily 2026-12-13 · Draw 3\n✅ Solved in 112 moves · 4:32 · no undos\nhttps://x/s?daily=2026-12-13&draw=3');
  });

  it('reports progress by suit when unsolved', () => {
    const start = nearlyWonGame(1);
    // play the A♠ (bottom of column 0) up
    const g = moveCards(start, { kind: 'tableau', index: 0, cardIndex: 12 }, { kind: 'foundation', index: 0 })!;
    const text = shareText({ game: g, seed: 77, daily: null, won: false, ms: 0, undos: 2, url: 'u' });
    expect(text).toBe('Solitaire #77 · Draw 1\n🃏 1/52 cards home · 1 move · 2 undos\n♠1 ♥0 ♦0 ♣0\nu');
  });
});
