import { describe, expect, it } from 'vitest';
import { accentOf, oklchOf } from '../../playground/accent';

describe('shell accent', () => {
  it('converts ARGB to OKLCH (reference values from CSS Color 4)', () => {
    const red = oklchOf(0xffff0000); // oklch(0.628 0.2577 29.23)
    expect(red.h).toBeCloseTo(29.23, 0);
    expect(red.c).toBeCloseTo(0.2577, 3);
    const blue = oklchOf(0xff0000ff); // oklch(0.452 0.313 264.05)
    expect(blue.h).toBeCloseTo(264.05, 0);
    expect(blue.c).toBeCloseTo(0.313, 3);
    expect(oklchOf(0xff808080).c).toBeLessThan(0.001); // grey has no chroma
  });

  it('takes chart[0], then bg, else the kit canvas colour', () => {
    expect(accentOf({ chart: [0xffff0000], bg: 0xff0000ff }, '#ffffff').h).toBeCloseTo(29.23, 0);
    expect(accentOf({ bg: 0xff0000ff }, '#ffffff').h).toBeCloseTo(264.05, 0);
    expect(accentOf({}, '#0000ff').h).toBeCloseTo(264.05, 0); // a kit with neither: no stale accent of the previous kit
  });
});
