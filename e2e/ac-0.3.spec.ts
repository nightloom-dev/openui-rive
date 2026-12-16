import { expect, test } from '@playwright/test';

// AC-0.3: yoga-layout инициализируется в Chromium (WASM, top-level await через Vite) и раскладывает 300 узлов
// с measure-callback. Порог здесь мягкий (R-18: ×3), строгий < 4 мс — `npm run bench` в Node.
test('AC-0.3: Yoga в браузере — 300 узлов, measure вызывается', async ({ page }) => {
  await page.goto('/');
  const r = await page.evaluate(async (path) => {
    const m = await import(/* @vite-ignore */ path);
    return m.runYogaProbe({ nodes: 300, runs: 50 }) as { medianMs: number; measureCalls: number; rects: number };
  }, '/src/modules/core/layout/probe.ts');
  console.log(`AC-0.3 Chromium: медиана раскладки ${r.medianMs.toFixed(2)} мс`);
  expect(r.rects).toBe(300);
  expect(r.measureCalls).toBeGreaterThan(0);
  expect(r.medianMs).toBeLessThan(12);
});
