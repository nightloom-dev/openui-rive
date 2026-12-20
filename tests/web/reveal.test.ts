import { expect, test } from 'vitest';
import { revealWords } from '../../src/modules/web/host/reveal';

test('revealWords: whole words up to the fraction, spaces kept; 1 shows all', () => {
  const t = 'a bb  ccc dddd';
  expect(revealWords(t, 0.5)).toBe('a bb');
  expect(revealWords(t, 0.74)).toBe('a bb');
  expect(revealWords(t, 0.75)).toBe('a bb  ccc');
  expect(revealWords(t, 0)).toBe('');
  expect(revealWords(t, 1)).toBe(t);
  expect(revealWords('', 0.5)).toBe('');
});
