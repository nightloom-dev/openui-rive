import { describe, expect, it } from 'vitest';
import type { Scene } from '../../src/contracts';
import { createRemounts } from '../../playground/xray';

const scene = (...keys: string[]): Scene => ({ width: 720, height: 100, nodes: keys.map((key) => ({ key, primitive: 'Text', rect: { x: 0, y: 0, w: 1, h: 1 }, z: 0, props: {} })) }) as unknown as Scene;

describe('Remounts', () => {
  it('new keys, parts of a flow line and kept keys cost nothing', () => {
    const r = createRemounts();
    r.reset(0);
    expect(r.sample(scene('a', 'b'), 2)).toBe(0);
    expect(r.sample(scene('a', 'b', 'b.1'), 3)).toBe(0);
    expect(r.sample(scene('a', 'b'), 3)).toBe(0); // the part left
    expect(r.sample(scene('a', 'b', 'b.1'), 4)).toBe(0); // and came back: a new key
  });
  it('a kept key that got a new instance is a remount', () => {
    const r = createRemounts();
    r.reset(0);
    r.sample(scene('a', 'b'), 2);
    expect(r.sample(scene('a', 'b'), 3)).toBe(1);
  });
  it('a kit swap may re-create every node once, and only once', () => {
    const r = createRemounts();
    r.reset(0);
    r.sample(scene('a', 'b'), 2);
    r.swap(2);
    expect(r.sample(scene('a', 'b'), 4)).toBe(0);
    expect(r.sample(scene('a', 'b'), 6)).toBe(2);
  });
  it('a node without an artboard does not hide a later remount', () => {
    const r = createRemounts();
    r.reset(0);
    r.sample(scene('a', 'chart'), 1); // no artboard for `chart`
    expect(r.sample(scene('a', 'chart'), 2)).toBe(1);
  });
});
