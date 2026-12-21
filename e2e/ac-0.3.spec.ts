import { expect, test } from '@playwright/test';

// yoga-layout initializes in Chromium (WASM, top-level await via Vite) and lays out 300 nodes
// with a measure callback. Threshold is relaxed here (3x); strict < 4 ms runs in `npm run bench` under Node.
test('Yoga in browser: 300 nodes laid out and measure callback invoked', async ({ page }) => {
  await page.goto('/');
  const r = await page.evaluate(async (path) => {
    const m = await import(/* @vite-ignore */ path);
    return m.runYogaProbe({ nodes: 300, runs: 50 }) as { medianMs: number; measureCalls: number; rects: number };
  }, '/src/modules/core/layout/probe.ts');
  console.log(`Yoga Chromium: median layout ${r.medianMs.toFixed(2)} ms`);
  expect(r.rects).toBe(300);
  expect(r.measureCalls).toBeGreaterThan(0);
  expect(r.medianMs).toBeLessThan(12);
});
