export type Square = number[][];

export const MIN_TARGET = 34;

// Uses 1-16 and sums to 34. Its four biggest numbers (13-16) sit one to each row, column and
// diagonal, so adding the same amount to all four keeps every line equal.
const BASE: Square = [
  [8, 11, 14, 1],
  [13, 2, 7, 12],
  [3, 16, 9, 6],
  [10, 5, 4, 15],
];

/** Builds a 4 x 4 magic square of different positive whole numbers for any target from 34 up. */
export function generateMagicSquare(target: number): Square {
  const extra = target - MIN_TARGET;
  const all = Math.floor(extra / 4);
  const remainder = extra % 4;
  return BASE.map((row) => row.map((value) => value + all + (value > 12 ? remainder : 0)));
}

export function checkMagic(square: Square, target: number) {
  const issues: string[] = [];

  for (let row = 0; row < 4; row += 1) {
    const sum = square[row].reduce((acc, value) => acc + value, 0);
    if (sum !== target) issues.push(`Row ${row + 1}`);
  }

  for (let column = 0; column < 4; column += 1) {
    const sum = square.reduce((acc, row) => acc + row[column], 0);
    if (sum !== target) issues.push(`Col ${column + 1}`);
  }

  const diagonalOne = square.reduce((acc, row, index) => acc + row[index], 0);
  const diagonalTwo = square.reduce((acc, row, index) => acc + row[3 - index], 0);
  const corners = square[0][0] + square[0][3] + square[3][0] + square[3][3];
  const flat = square.flat();

  if (diagonalOne !== target) issues.push("Diagonal ↘");
  if (diagonalTwo !== target) issues.push("Diagonal ↙");
  if (corners !== target) issues.push("Corners");
  if (new Set(flat).size !== flat.length) issues.push("Uniqueness");

  return issues;
}
