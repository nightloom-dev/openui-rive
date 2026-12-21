import { expect, test } from '@playwright/test';
import { openSettings } from './sandbox';
import type { Scene } from '../src/contracts';

// AC-11 in the sandbox (/, playground/main.ts): the recorded Q4 replay (playground/streams/q4-revenue.jsonl) plays
// through the real Core into the Rive host, scene by scene as the sandbox draws it. Each scene creates instances only
// for keys new to it; after end() every node has one instance and the canvas is painted.

interface Step { nodes: number; charts: number; fresh: number; created: number; instances: number }
type Win = Window & { steps?: Step[]; lastFrame?: number };

test('AC-11 sandbox: q4-revenue plays on Rive, instances only for new keys, canvas painted', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/');
  await page.evaluate(() => window.sandbox);
  await expect(page.getByTestId('renderer-select')).toHaveValue('rive');
  await expect(page.getByTestId('replay-select')).toHaveAttribute('data-value', 'q4-revenue');
  await expect(page.getByTestId('rive-stage')).toBeVisible();
  // x1, not x4: Blueprint frames are heavier than the Button kit's, and a loaded machine drew too few scenes at x4.
  await openSettings(page);
  await page.getByTestId('speed-select').selectOption('1');
  await openSettings(page, false);

  // Record every scene the sandbox hands the host, then press Play in the same task: no scene slips in between.
  await page.evaluate(async () => {
    const s = await window.sandbox;
    const host = s.host()!;
    const setScene = host.setScene;
    const steps: Step[] = ((window as Win).steps = []);
    // Animation frames up to the last scene: the sandbox hands the host one scene per frame at most, plus the empty
    // one play() hands over on the click.
    let frame = 0;
    const tick = () => { frame++; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    let prev = new Set<string>();
    host.setScene = (scene: Scene) => {
      const before = host.stats().created;
      setScene(scene);
      const keys = new Set(scene.nodes.map((n) => n.key));
      const charts = new Set(scene.nodes.filter((n) => n.primitive === 'Chart').map((n) => n.key)); // no artboard: the chart layer draws them
      const { created, instances } = host.stats();
      steps.push({ nodes: keys.size, charts: charts.size, fresh: [...keys].filter((k) => !prev.has(k) && !charts.has(k)).length, created: created - before, instances });
      prev = keys;
      (window as Win).lastFrame = frame;
    };
    document.querySelector<HTMLButtonElement>('[data-testid="play-button"]')!.click();
  });
  await expect(page.getByTestId('source')).toHaveAttribute('data-ended', '1', { timeout: 45_000 });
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
      steps: (window as Win).steps!, frames: (window as Win).lastFrame!, painted, stats: host.stats(), nodes: s.core()!.layout(720).nodes.length,
      nodeCount: Number(document.querySelector('[data-testid="node-count"]')!.textContent),
    };
  });
  // The stream reaches the host scene by scene: more than 20 scenes. A loaded machine (software WebGL) may run fewer
  // than twice that many frames during the replay, and then at least every second frame must have brought one.
  expect(r.steps.length).toBeGreaterThan(Math.min(20, r.frames / 2));
  for (const s of r.steps) {
    expect(s.created).toBe(s.fresh); // kept keys are never re-mounted
    expect(s.instances).toBe(s.nodes - s.charts);
  }
  // Most scenes keep most nodes: over 500 kept in all, or, with few scenes, more than half of all the nodes they had.
  const kept = r.steps.reduce((n, s) => n + s.nodes - s.charts - s.fresh, 0);
  expect(kept).toBeGreaterThan(Math.min(500, r.steps.reduce((n, s) => n + s.nodes, 0) / 2));
  expect(r.nodes).toBeGreaterThan(50); // the whole Q4 dashboard
  expect(r.nodeCount).toBe(r.nodes);
  expect(r.stats).toMatchObject({ instances: r.nodes - r.steps.at(-1)!.charts, exiting: 0 });
  expect(r.stats.drawn).toBeGreaterThan(0);
  expect(r.painted).toBeGreaterThan(10_000);

  // Play again: the new stream reuses none of the old instances (its keys may carry other primitives).
  const again = await page.evaluate(() => window.sandbox.then((s) => {
    document.querySelector<HTMLButtonElement>('[data-testid="play-button"]')!.click();
    return s.host()!.stats();
  }));
  expect(again).toMatchObject({ instances: 0, exiting: r.nodes - r.steps.at(-1)!.charts });
  expect(errors).toEqual([]);
});

// b49.157 (the Pages probe, Hardware): the table (.canvas) scrolls the sheet with the Rive canvas in it. The chart layer
// lay in the body at the canvas's offset and stayed where the chart was, over what scrolled under it; it lies over the
// canvas wherever the table scrolls it, and so does the DOM mirror.
test('AC-11 sandbox: the chart layer and the DOM mirror stay over the Rive canvas when the table scrolls', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 }); // wide: the body holds the window, the table scrolls inside it
  await page.goto('/?kit=hardware');
  await page.evaluate(() => window.sandbox);
  await expect(page.getByTestId('rive-stage')).toBeVisible();
  // Tops in viewport px after two frames: the sandbox places its overlays once a frame.
  const tops = () => page.evaluate(() => new Promise<Record<'stage' | 'layer' | 'mirror', number>>((done) =>
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const top = (id: string) => document.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect().top;
      done({ stage: top('rive-stage'), layer: top('chart-layer'), mirror: top('mirror-box') });
    }))));
  const before = await tops();
  expect(before.layer).toBeCloseTo(before.stage, 0);
  await page.evaluate(() => {
    const table = document.querySelector<HTMLElement>('.canvas')!;
    table.append(Object.assign(document.createElement('div'), { style: 'flex:none;height:2000px' })); // taller than the window
    table.scrollTop = 120;
  });
  const after = await tops();
  expect(after.stage).toBeCloseTo(before.stage - 120, 0);
  expect(after.layer).toBeCloseTo(after.stage, 0);
  expect(after.mirror).toBeCloseTo(after.stage, 0);
});
