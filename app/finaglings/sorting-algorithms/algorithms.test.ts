import { describe, expect, it } from 'vitest';
import { ALGORITHMS, generateSteps, type AlgorithmId } from './algorithms';

const LISTS = [
  [5, 3, 8, 1, 9, 2, 7, 7, 4, 20, 1, 6],
  [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1],
  [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  [4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4],
  [2, 1, 3, 9, 5],
  [7],
];
const sortedCopy = (list: number[]) => [...list].sort((a, b) => a - b);

// Green bars in these two are only sorted among themselves; the legend says so.
const GREEN_CAN_MOVE: AlgorithmId[] = ['insertion', 'tim'];

describe.each(ALGORITHMS.map((a) => a.id))('%s animation', (id) => {
  it.each(LISTS.map((list) => [list]))('sorts %j', (list) => {
    const steps = generateSteps(id, list);
    expect(steps[0].array).toEqual(list);
    expect(steps.at(-1)!.array).toEqual(sortedCopy(list));
    expect(new Set(steps.at(-1)!.sorted.filter((i) => i < list.length)).size).toBe(list.length);
  });

  it('shows every number exactly once in every step', () => {
    for (const list of LISTS) {
      for (const step of generateSteps(id, list)) expect(sortedCopy(step.array)).toEqual(sortedCopy(list));
    }
  });

  it.skipIf(GREEN_CAN_MOVE.includes(id))('only turns bars green in their final place', () => {
    for (const list of LISTS) {
      const final = sortedCopy(list);
      for (const step of generateSteps(id, list)) {
        for (const i of step.sorted) if (i < list.length) expect(step.array[i]).toBe(final[i]);
      }
    }
  });
});
