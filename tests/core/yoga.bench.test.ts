import { describe, expect, it } from 'vitest';
import { loadYoga } from 'yoga-layout/load';
import { buildTree, runYogaProbe } from '../../src/modules/core/layout/probe.ts';

describe('AC-0.3 проба Yoga', () => {
  it('раскладка 300 узлов: measure вызывается, медиана в пороге (строго при BENCH)', async () => {
    const res = await runYogaProbe({ nodes: 300, runs: 50 });
    console.log(`yoga probe: median ${res.medianMs.toFixed(3)} ms, measure calls ${res.measureCalls}, rects ${res.rects}`);
    expect(res.rects).toBe(300);
    expect(res.measureCalls).toBeGreaterThan(0);
    if (process.env.BENCH) expect(res.medianMs).toBeLessThan(4); // R-18: порог только в npm run bench
  });

  it('координаты детей неотрицательны и внутри корня', async () => {
    const y = await loadYoga();
    let calls = 0;
    const root = buildTree(y, 300, () => calls++);
    root.calculateLayout(800, undefined, 1);
    const w = root.getComputedWidth();
    const h = root.getComputedHeight();
    let leaves = 0;
    for (let i = 0; i < root.getChildCount(); i++) {
      const card = root.getChild(i);
      expect(card.getComputedLeft()).toBeGreaterThanOrEqual(0);
      expect(card.getComputedTop()).toBeGreaterThanOrEqual(0);
      expect(card.getComputedLeft() + card.getComputedWidth()).toBeLessThanOrEqual(w);
      expect(card.getComputedTop() + card.getComputedHeight()).toBeLessThanOrEqual(h);
      for (let j = 0; j < card.getChildCount(); j++, leaves++) {
        const leaf = card.getChild(j);
        expect(leaf.getComputedLeft()).toBeGreaterThanOrEqual(0);
        expect(leaf.getComputedTop()).toBeGreaterThanOrEqual(0);
        expect(leaf.getComputedLeft() + leaf.getComputedWidth()).toBeLessThanOrEqual(card.getComputedWidth());
        expect(leaf.getComputedTop() + leaf.getComputedHeight()).toBeLessThanOrEqual(card.getComputedHeight());
      }
    }
    expect(leaves).toBeGreaterThan(0);
    expect(calls).toBeGreaterThan(0);
    root.freeRecursive();
  });
});
