import { describe, expect, it } from 'vitest';
import { checkMagic, generateMagicSquare } from './magicSquare';

describe('generateMagicSquare', () => {
  it('works for every sum the page offers', () => {
    for (let target = 34; target <= 500; target++) {
      const square = generateMagicSquare(target);
      expect({ target, issues: checkMagic(square, target) }).toEqual({ target, issues: [] });
      expect(square.flat().every((v) => Number.isInteger(v) && v > 0)).toBe(true);
    }
  });
});

describe('checkMagic', () => {
  it('notices a broken square', () => {
    const square = generateMagicSquare(48);
    square[0][0] += 1;
    expect(checkMagic(square, 48)).toEqual(expect.arrayContaining(['Row 1', 'Col 1', 'Corners']));
  });
});
