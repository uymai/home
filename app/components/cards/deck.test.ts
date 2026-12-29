import { describe, expect, it } from 'vitest';
import { createDeck, mulberry32, shuffle } from './deck';
import { parseDaily, parseSeed, plural, undoText } from './seed';

describe('shared card basics', () => {
  it('makes unique ids for extra decks', () => {
    const two = [...createDeck(undefined, 0), ...createDeck(undefined, 1)];
    expect(new Set(two.map((c) => c.id)).size).toBe(104);
    expect(createDeck()[0].id).toBe('AS');
  });

  it('shuffles the same way for the same seed', () => {
    expect(shuffle(createDeck(), mulberry32(5))).toEqual(shuffle(createDeck(), mulberry32(5)));
  });

  it('reads seeds and daily dates from the address', () => {
    expect(parseSeed('123')).toBe(123);
    expect(parseSeed('-1')).toBeNull();
    expect(parseSeed(null)).toBeNull();
    expect(parseDaily(new URLSearchParams('daily'), '2026-12-29')).toBe('2026-12-29');
    expect(parseDaily(new URLSearchParams('daily=2026-01-02'), '2026-12-29')).toBe('2026-01-02');
    expect(parseDaily(new URLSearchParams('seed=4'), '2026-12-29')).toBeNull();
  });

  it('counts words', () => {
    expect(plural(1, 'move')).toBe('1 move');
    expect(undoText(0)).toBe('no undos');
    expect(undoText(3)).toBe('3 undos');
  });
});
