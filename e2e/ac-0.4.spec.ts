import { expect, test } from '@playwright/test';
import { openProbe, run } from './probe.ts';

// AC-0.4: Rive probes S1, S2, S6 and WebGL2 in headless CI. Software GL (SwiftShader) is far slower than a GPU:
// fps from here is informational (annotated), the 60 fps check is manual on a laptop (`window.__probe.live(300)`).
test.describe('AC-0.4', () => {
  test.setTimeout(180_000);

  test('WebGL2 canvas is created and the Rive WASM loads', async ({ page }) => {
    await openProbe(page);
    const gl = await run<{ ok: boolean; renderer: string | null }>(page, 'webgl2');
    expect(gl.ok).toBe(true);
    const d = await run<{ artboards: unknown[] }>(page, 'describe', 'person_databinding_test.riv');
    expect(d.artboards.length).toBeGreaterThan(0);
  });

  test('S2: 300 instances, own VM instance each, a write shows in the next frame', async ({ page }) => {
    await openProbe(page);
    const r = await run<{ distinctVmi: number; readbackOk: boolean; heroFirst: { own: number; other: number }[]; heroNext: { own: number; other: number }[] }>(page, 's2', 300);
    expect(r.distinctVmi).toBe(300);
    expect(r.readbackOk).toBe(true);
    // Each hero shows exactly the colour written to it, then exactly the next colour in the very next frame.
    for (const h of [...r.heroFirst, ...r.heroNext]) {
      expect(h.own).toBeGreaterThan(100);
      expect(h.other).toBe(0);
    }
  });

  test('S1: 300 instances from one .riv on one canvas, fps and frame time', async ({ page }) => {
    await openProbe(page);
    const light = await run<{ n: number; drawnCells: number; gl2: boolean; submitMs: { mean: number }; fullFps: number }>(page, 's1', 300, { file: 'data_binding_lists.riv', artboard: 'listItem' });
    test.info().annotations.push({ type: 'S1 (listItem x300)', description: JSON.stringify(light) });
    expect(light.n).toBe(300);
    expect(light.drawnCells).toBe(300);
    expect(light.gl2).toBe(true);
    expect(light.fullFps).toBeGreaterThan(0);
  });

  test('S1: live rAF loop shows fps in the overlay', async ({ page }) => {
    await openProbe(page);
    await run(page, 'live', 20);
    await expect(page.locator('#hud')).toHaveText(/20 instances: [\d.]+ fps/, { timeout: 60_000 });
    await run(page, 'stopLive');
  });

  test('S6: second .riv, 300 instances recreated in under 150 ms (BENCH) / 450 ms (CI)', async ({ page }) => {
    await openProbe(page);
    const r = await run<Record<string, { destroyMs: number; createMs: number; submitMs: number }>>(page, 's6', 300);
    test.info().annotations.push({ type: 'S6', description: JSON.stringify(r) });
    // R-18: the strict 150 ms limit runs under BENCH; elsewhere (parallel verify on a shared machine) the best of the
    // warm swaps must stay under 450 ms, so one slow swap under load does not fail the gate (bug openui_rive-2lq).
    const swaps = (['warmAB', 'warmBA', 'warmAB2', 'cold'] as const).map((k) => r[k]!.destroyMs + r[k]!.createMs);
    if (process.env.BENCH) for (const ms of swaps) expect(ms).toBeLessThan(150);
    else expect(Math.min(...swaps)).toBeLessThan(450);
  });
});
