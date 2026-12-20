import { expect, test } from 'vitest';
import { THEMES } from '../../kits/kitgen/themes.ts';
import { SAG_MAX, sagAt, sliderText, tickLength } from '../../src/modules/web/host/sag';
import { stepSpring } from '../../src/modules/web/host/spring';

test('the bent track: 0 at both ends, the sag at the thumb, flat at all three, one-signed and monotone on each side', () => {
  const at = (x: number) => sagAt(10, 610, 160, 12, x);
  expect([at(10), at(160), at(610)]).toEqual([0, 12, 0]);
  for (const x of [10, 160, 610]) expect(Math.abs(at(x + 0.01) - at(x - 0.01))).toBeLessThan(1e-3); // flat
  const left = Array.from({ length: 31 }, (_, k) => at(10 + 5 * k));
  const right = Array.from({ length: 91 }, (_, k) => at(160 + 5 * k));
  expect(left.every((y, k) => k === 0 || y >= left[k - 1]!)).toBe(true);
  expect(right.every((y, k) => k === 0 || y <= right[k - 1]!)).toBe(true);
  expect(sagAt(10, 610, 160, -12, 400)).toBeCloseTo(-at(400)); // up as down
  expect(sagAt(10, 610, 10, 12, 10)).toBe(12); // the thumb at an end: the curve starts at it
});

test('the tick fan: the tick under the thumb grows most, far ticks keep their length, none grows without lift', () => {
  const sigma = 40;
  expect(tickLength(1, 0, sigma, 0)).toBe(5);
  expect(tickLength(4, 0, sigma, 0)).toBe(7); // every fourth is longer, the last too
  expect(tickLength(24, 0, sigma, 0)).toBe(7);
  const fan = [0, 20, 40, 80, 400].map((d) => tickLength(1, d, sigma, 1));
  expect(fan[0]).toBeGreaterThan(fan[1]!);
  expect(fan[1]).toBeGreaterThan(fan[2]!);
  expect(fan[2]).toBeGreaterThan(fan[3]!);
  expect(fan[4]).toBeCloseTo(5);
});

test('the bubble shows the value as the scene prints it: units of min/max rounded by step, else the share in percent', () => {
  // q4-revenue's growth slider: Slider("growth", "continuous", -10, 30, 1, ...)
  expect(sliderText({ value: 0.3, min: -10, max: 30, step: 1 })).toBe('2');
  expect(sliderText({ value: 0.1, min: -10, max: 30, step: 1 })).toBe('-6');
  expect(sliderText({ value: 0.5, min: 0, max: 1, step: 0.25 })).toBe('0.5');
  expect(sliderText({ value: 1 / 3, min: 0, max: 10, step: 0 })).toBe('3.3'); // no step: one place, as Core
  expect(sliderText({ value: 0.42 })).toBe('42%');
  expect(sliderText({ value: 2, min: 0, max: 10, step: 1 })).toBe('10'); // clamped like the kit's track
});

test("released, each kit's sag and lift spring back to exactly 0 within two seconds: no residue for the kit's own frame", () => {
  for (const [name, { tokens }] of Object.entries(THEMES)) {
    const spring = { springStiffness: tokens.springStiffness!, springDamping: tokens.springDamping! };
    const at = { x: SAG_MAX, y: 1, w: 0, h: 0 }, v = { x: 0, y: 0, w: 0, h: 0 }, rest = { x: 0, y: 0, w: 0, h: 0 };
    let frames = 0;
    while ((at.x || at.y || v.x || v.y) && frames < 120) {
      stepSpring(at, v, rest, 1 / 60, spring);
      frames++;
    }
    expect([at, v], name).toEqual([rest, rest]);
  }
});
