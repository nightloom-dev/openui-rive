import { expect, test } from 'vitest';
import { stepSpring } from '../../src/modules/web/host/spring';

const KIT = { springStiffness: 170, springDamping: 26 };

// Steps 1/60 s frames until rest; returns the x per frame.
function run(tokens = KIT, frames = 120) {
  const at = { x: 0, y: 0, w: 10, h: 10 };
  const v = { x: 0, y: 0, w: 0, h: 0 };
  const to = { x: 100, y: 0, w: 30, h: 10 };
  const xs: number[] = [];
  let moving = true;
  for (let i = 0; i < frames && moving; i++) {
    moving = stepSpring(at, v, to, 1 / 60, tokens);
    xs.push(at.x);
  }
  return { xs, at, v, moving };
}

test('kit tokens (170/26): glides to the target without overshoot, then rests exactly on it', () => {
  const { xs, at, v, moving } = run();
  expect(xs[0]).toBeGreaterThan(0);
  expect(xs[0]).toBeLessThan(10); // a glide, not a jump
  for (let i = 1; i < xs.length; i++) expect(xs[i]).toBeGreaterThanOrEqual(xs[i - 1]!);
  expect(Math.max(...xs)).toBeLessThanOrEqual(100);
  expect(moving).toBe(false);
  expect(xs.length).toBeLessThan(90); // at rest within 1.5 s
  expect(at).toEqual({ x: 100, y: 0, w: 30, h: 10 });
  expect(v).toEqual({ x: 0, y: 0, w: 0, h: 0 });
});

test('the tokens shape the motion: low damping overshoots, higher stiffness is faster', () => {
  expect(Math.max(...run({ springStiffness: 170, springDamping: 5 }, 600).xs)).toBeGreaterThan(110);
  expect(run({ springStiffness: 600, springDamping: 49 }).xs[5]).toBeGreaterThan(run().xs[5]! + 10);
});

test('deterministic in dt: one 0.1 s step = six 1/60 s steps; a gap over 1 s ends the motion', () => {
  const a = { at: { x: 0, y: 0, w: 0, h: 0 }, v: { x: 0, y: 0, w: 0, h: 0 } };
  const b = structuredClone(a);
  const to = { x: 50, y: 20, w: 0, h: 0 };
  stepSpring(a.at, a.v, to, 0.1, KIT);
  for (let i = 0; i < 6; i++) stepSpring(b.at, b.v, to, 1 / 60, KIT);
  expect(a.at.x).toBeCloseTo(b.at.x, 6);
  expect(stepSpring(a.at, a.v, to, 5, KIT)).toBe(false);
  expect(a.at).toEqual(to);
});
