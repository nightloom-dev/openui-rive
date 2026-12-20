import { expect, test } from 'vitest';
import { replays } from '../../playground/replays';

test('strong scenarios come first, q4-revenue on top', () => {
  const names = replays.map((r) => r.name);
  expect(names.slice(0, 5)).toEqual(['q4-revenue', 'q4-revenue-weekly', 'settings', 'signup', 'nodes-300']);
  expect(new Set(names).size).toBe(names.length);
});
