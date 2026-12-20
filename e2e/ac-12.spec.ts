import { expect, test } from '@playwright/test';

// AC-12: the bench page puts 300 nodes on the Rive host and scrolls them. Headless is software GL, so the numbers are
// logged and only checked for sanity; 60 fps is checked under BENCH=1 (headed, GPU) and by hand (`npm run bench`).
for (const all of [false, true]) test(`AC-12 bench: 300 nodes${all ? ', all on screen' : ' scrolled'}, finite numbers`, async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(`/playground/bench/index.html?warm=0.3&sec=3${all ? '&all=1' : ''}`);
  await page.waitForFunction(() => 'benchDone' in window);
  const r = await page.evaluate(() => window.benchDone);
  test.info().annotations.push({ type: 'bench', description: JSON.stringify(r) });
  expect(r.nodes).toBe(300);
  if (all) expect(r.drawn).toBe(300);
  else expect(r.drawn).toBeLessThan(300); // culling: only the visible nodes
  for (const v of [r.fps, r.p95FrameMs, r.submitMs]) expect(Number.isFinite(v) && v > 0).toBe(true);
  if (process.env.BENCH) expect(r.fps).toBeGreaterThanOrEqual(58);
  expect(errors).toEqual([]);
});

declare global { interface Window { benchDone: Promise<{ fps: number; p95FrameMs: number; submitMs: number; nodes: number; drawn: number; kit: string; remounts: number }> } }
