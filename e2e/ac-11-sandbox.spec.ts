import { expect, test } from '@playwright/test';
import type { Scene } from '../src/contracts';

// AC-11 in the sandbox (/, playground/main.ts): the recorded Q4 replay (playground/streams/q4-revenue.jsonl) plays
// through the real Core into the Rive host, scene by scene as the sandbox draws it. Each scene creates instances only
// for keys new to it; after end() every node has one instance and the canvas is painted.
// The sandbox kit until K1 is the kitgen Button kit, without `Fallback`: here its scenes reach the host with every
// primitive as `Button` (as in e2e/ac-11.spec.ts). A kit with `Fallback` (Editorial) gets the scenes as they are.

interface Step { nodes: number; fresh: number; created: number; instances: number }
type Win = Window & { steps?: Step[] };

test('AC-11 sandbox: q4-revenue plays on Rive, instances only for new keys, canvas painted', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/');
  await page.evaluate(() => window.sandbox);
  await expect(page.getByTestId('renderer-select')).toHaveValue('rive');
  await expect(page.getByTestId('replay-select')).toHaveValue('q4-revenue');
  await expect(page.getByTestId('rive-stage')).toBeVisible();
  // x1, not x4: Editorial frames are heavier than the Button kit's, and a loaded machine drew too few scenes at x4.
  await page.getByTestId('speed-select').selectOption('1');

  // Record every scene the sandbox hands the host, then press Play in the same task: no scene slips in between.
  await page.evaluate(async () => {
    const s = await window.sandbox;
    const host = s.host()!;
    const setScene = host.setScene;
    const asKit = (scene: Scene): Scene =>
      s.kit!.resolve('Fallback') ? scene : { ...scene, nodes: scene.nodes.map((n) => ({ ...n, primitive: 'Button' as const })) };
    const steps: Step[] = ((window as Win).steps = []);
    let prev = new Set<string>();
    host.setScene = (scene: Scene) => {
      const before = host.stats().created;
      setScene(asKit(scene));
      const keys = new Set(scene.nodes.map((n) => n.key));
      const { created, instances } = host.stats();
      steps.push({ nodes: keys.size, fresh: [...keys].filter((k) => !prev.has(k)).length, created: created - before, instances });
      prev = keys;
    };
    document.querySelector<HTMLButtonElement>('[data-testid="play-button"]')!.click();
  });
  await expect(page.getByTestId('source')).toHaveAttribute('data-ended', '1', { timeout: 30_000 });
  // The scene after end() is drawn on the next frame; exits of the previous run end within exitMs.
  const settled = () => page.evaluate(() => window.sandbox.then((s) =>
    (window as Win).steps!.at(-1)!.nodes === s.core()!.layout(720).nodes.length && s.host()!.stats().exiting === 0));
  await expect.poll(settled).toBe(true);

  const r = await page.evaluate(async () => {
    const s = await window.sandbox;
    const host = s.host()!;
    const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="rive-stage"]')!;
    host.frame(0); // draw and read in one task: the WebGL buffer is not preserved
    const gl = canvas.getContext('webgl2')!;
    const px = new Uint8Array(canvas.width * canvas.height * 4);
    gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let painted = 0;
    for (let i = 3; i < px.length; i += 4) if (px[i]! > 0) painted++;
    return {
      steps: (window as Win).steps!, painted, stats: host.stats(), nodes: s.core()!.layout(720).nodes.length,
      nodeCount: Number(document.querySelector('[data-testid="node-count"]')!.textContent),
    };
  });
  expect(r.steps.length).toBeGreaterThan(20); // the stream reaches the host scene by scene
  for (const s of r.steps) {
    expect(s.created).toBe(s.fresh); // kept keys are never re-mounted
    expect(s.instances).toBe(s.nodes);
  }
  expect(r.steps.reduce((n, s) => n + s.nodes - s.fresh, 0)).toBeGreaterThan(500); // most scenes keep most nodes
  expect(r.nodes).toBeGreaterThan(50); // the whole Q4 dashboard
  expect(r.nodeCount).toBe(r.nodes);
  expect(r.stats).toMatchObject({ instances: r.nodes, exiting: 0 });
  expect(r.stats.drawn).toBeGreaterThan(0);
  expect(r.painted).toBeGreaterThan(10_000);

  // Play again: the new stream reuses none of the old instances (its keys may carry other primitives).
  const again = await page.evaluate(() => window.sandbox.then((s) => {
    document.querySelector<HTMLButtonElement>('[data-testid="play-button"]')!.click();
    return s.host()!.stats();
  }));
  expect(again).toMatchObject({ instances: 0, exiting: r.nodes });
  expect(errors).toEqual([]);
});
