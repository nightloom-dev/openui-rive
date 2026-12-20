import { expect, test, type Page } from '@playwright/test';
import type { Scene, SceneNode } from '../src/contracts';

// AC-9 (host part, U4a): src/modules/web draws contract scenes on one WebGL2 canvas (playground/host/), one
// artboard instance per node key, reused across scenes. The sandbox replay of Q4 comes with the sandbox wiring.
// Kit: kits/kitgen Button (playground/probe/gen/button.riv), every primitive mapped to `Button`, which keeps keys,
// rects and z: the diff and the pool are what is checked; the last test draws the fixtures with kits/blueprint.riv.

const IDLE: [number, number, number] = [0x3b, 0x6c, 0xf6]; // kits/kitgen/button.ts
const HOVER: [number, number, number] = [0xe8, 0x59, 0x0c];

async function open(page: Page, kit?: string) {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`/playground/host/index.html${kit ? `?kit=${kit}` : ''}`);
  await page.waitForFunction(() => 'hostPage' in window); // модуль страницы мог ещё не выполниться (или Vite перезагрузил её): иначе window.hostPage — undefined
  await page.evaluate(() => window.hostPage);
  return errors;
}

const button = (key: string, rect: SceneNode['rect'], z: number, props: SceneNode['props'] = {}, rotate?: number): SceneNode =>
  ({ key, primitive: 'Button', rect, z, props: { label: '', ...props }, ...(rotate === undefined ? {} : { rotate }) });

test.describe('AC-9 host', () => {
  test.setTimeout(120_000);

  test('stream frames: one instance per node, kept keys reused, gone keys exit then leave the pool', async ({ page }) => {
    const errors = await open(page);
    const r = await page.evaluate(async () => {
      const p = await window.hostPage;
      const asButtons = (s: Scene): Scene => ({ ...s, nodes: s.nodes.map((n) => ({ ...n, primitive: 'Button' })) });
      const keys = new Set<string>();
      let prev = new Set<string>();
      const steps = p.streamFrames.map((f) => {
        p.host.setScene(asButtons(f));
        f.nodes.forEach((n) => keys.add(n.key));
        const now = new Set(f.nodes.map((n) => n.key));
        const step = { nodes: f.nodes.length, keys: keys.size, gone: [...prev].filter((k) => !now.has(k)).length, ...p.host.stats() };
        prev = now;
        // A frame past the stagger (12 × 30 ms) and exitMs (300): every node has entered, every exit has ended.
        p.host.frame(0.4);
        return step;
      });
      const last = p.streamFrames.at(-1)!;
      const [whole] = p.shot([{ x: 0, y: 0, w: p.canvas.width, h: p.canvas.height }]);
      const settled = p.host.stats();
      p.host.setScene(asButtons(structuredClone(last))); // the same scene as new objects
      return {
        steps, settled, again: p.host.stats(), painted: whole!.painted,
        gl2: p.canvas.getContext('webgl2') !== null, canvas: [p.canvas.width, p.canvas.height], scene: [last.width, last.height],
      };
    });
    for (const s of r.steps) {
      expect(s.instances).toBe(s.nodes); // pool size = node count
      expect(s.created).toBe(s.keys); // each key created once, never re-created
      expect(s.exiting).toBe(s.gone); // every key gone in this step (the ghosts) plays exit
    }
    expect(r.steps.reduce((n, s) => n + s.gone, 0)).toBe(r.steps.at(-1)!.keys - r.steps.at(-1)!.nodes); // every ghost
    expect(r.steps.some((s) => s.exiting > 0)).toBe(true);
    expect(r.settled).toMatchObject({ instances: r.steps.at(-1)!.nodes, exiting: 0, created: r.steps.at(-1)!.keys });
    expect(r.again).toEqual(r.settled);
    expect(r.gl2).toBe(true);
    expect(r.canvas).toEqual(r.scene); // dpr 1
    expect(r.painted).toBeGreaterThan(10_000);
    expect(errors).toEqual([]);
  });

  test('props go to each node\'s own view model; z order, then node order; updates do not re-create', async ({ page }) => {
    const errors = await open(page);
    const a = (z: number, props = {}) => button('a', { x: 20, y: 20, w: 200, h: 100 }, z, { hover: true, ...props });
    const b = (z: number, props = {}) => button('b', { x: 120, y: 60, w: 200, h: 100 }, z, props);
    const scenes: Scene[] = [
      { width: 340, height: 180, nodes: [a(1), b(0)] }, // a above b
      { width: 340, height: 180, nodes: [a(0), b(0)] }, // equal z: b, later in nodes, above a
      { width: 340, height: 180, nodes: [a(0), b(0, { hover: true })] }, // only a prop changes
    ];
    const r = await page.evaluate(([list, colors]) => window.hostPage.then((p) => list.map((s) => {
      p.host.setScene(s);
      const [onlyA, overlap, onlyB] = p.shot([{ x: 30, y: 30, w: 70, h: 20 }, { x: 140, y: 70, w: 60, h: 40 }, { x: 240, y: 130, w: 60, h: 20 }], colors);
      return { onlyA: onlyA!.colors, overlap: overlap!.colors, onlyB: onlyB!.colors, ...p.host.stats() };
    })), [scenes, [HOVER, IDLE]] as [Scene[], [number, number, number][]]);
    const [s1, s2, s3] = r;
    const all = 60 * 40;
    // colors: [HOVER, IDLE] pixel counts
    expect(s1!.onlyA).toEqual([70 * 20, 0]);
    expect(s1!.onlyB).toEqual([0, 60 * 20]);
    expect(s1!.overlap).toEqual([all, 0]);
    expect(s2!.overlap).toEqual([0, all]);
    expect(s3!.overlap).toEqual([all, 0]);
    expect(s3!.onlyB).toEqual([60 * 20, 0]);
    for (const s of r) expect({ instances: s.instances, created: s.created }).toEqual({ instances: 2, created: 2 });
    expect(errors).toEqual([]);
  });

  test('a removed node is still drawn at its own z while exit plays, then leaves', async ({ page }) => {
    const errors = await open(page);
    const b = button('b', { x: 20, y: 20, w: 200, h: 100 }, 0);
    const a = button('a', { x: 120, y: 60, w: 200, h: 100 }, 1, { hover: true });
    const c = button('c', { x: 220, y: 100, w: 200, h: 100 }, 2);
    const boxes = [{ x: 140, y: 70, w: 60, h: 40 }, { x: 240, y: 110, w: 60, h: 40 }, { x: 240, y: 65, w: 60, h: 25 }]; // a∩b, a∩c, a only
    const r = await page.evaluate(([[before, after], rects, colors]) => window.hostPage.then((p) => {
      const look = (frames: number) => p.shot(rects, colors, frames).map((q) => q.colors);
      p.host.setScene(before);
      const shown = look(60);
      p.host.setScene(after);
      const exiting = look(1); // 1/60 s into the 300 ms exit
      const stats = p.host.stats();
      return { shown, exiting, stats, gone: look(30) };
    }), [[{ width: 440, height: 220, nodes: [b, a, c] }, { width: 440, height: 220, nodes: [b, c] }], boxes, [HOVER, IDLE]] as [[Scene, Scene], SceneNode['rect'][], [number, number, number][]]);
    const hover = (n: number) => [n, 0];
    const idle = (n: number) => [0, n];
    expect(r.shown).toEqual([hover(60 * 40), idle(60 * 40), hover(60 * 25)]);
    expect(r.exiting).toEqual(r.shown); // above b (z 0), under c (z 2)
    expect(r.stats).toMatchObject({ instances: 2, exiting: 1 });
    expect(r.gone).toEqual([idle(60 * 40), idle(60 * 40), [0, 0]]);
    expect(errors).toEqual([]);
  });

  test('rotate turns the node clockwise (y down) around its rect center', async ({ page }) => {
    const errors = await open(page);
    const bar = (rotate: number): Scene => ({ width: 300, height: 300, nodes: [button('bar', { x: 50, y: 140, w: 200, h: 20 }, 0, {}, rotate)] });
    const box = (x: number, y: number) => ({ x: x - 3, y: y - 3, w: 6, h: 6 });
    const boxes = [box(200, 150), box(185, 185), box(185, 115)];
    const r = await page.evaluate(([list, rects]) => window.hostPage.then((p) => list.map((s) => {
      p.host.setScene(s);
      return p.shot(rects).map((q) => q.painted);
    })), [[bar(0), bar(Math.PI / 4)], boxes] as const);
    expect(r[0]).toEqual([36, 0, 0]); // flat: right end at (200, 150)
    expect(r[1]).toEqual([0, 36, 0]); // +45°: the right end goes down, not up
    expect(errors).toEqual([]);
  });

  test.describe('device pixel ratio 2', () => {
    test.use({ deviceScaleFactor: 2 });
    test('canvas in device px, scene in CSS px', async ({ page }) => {
      const errors = await open(page);
      const r = await page.evaluate(async () => {
        const p = await window.hostPage;
        p.host.setScene({ width: 200, height: 100, nodes: [{ key: 'b', primitive: 'Button', rect: { x: 20, y: 20, w: 100, h: 40 }, z: 0, props: { label: '' } }] });
        const [inside, above, right] = p.shot([{ x: 66, y: 42, w: 148, h: 76 }, { x: 0, y: 0, w: 400, h: 38 }, { x: 242, y: 0, w: 158, h: 200 }]);
        return { canvas: [p.canvas.width, p.canvas.height], css: [p.canvas.clientWidth, p.canvas.clientHeight], inside: inside!.painted, outside: above!.painted + right!.painted };
      });
      expect(r.canvas).toEqual([400, 200]);
      expect(r.css).toEqual([200, 100]);
      expect(r.inside).toBe(148 * 76); // inside the rounded corners
      expect(r.outside).toBe(0);
      expect(errors).toEqual([]);
    });
  });

  test('Blueprint kit: every fixture node gets an instance (own artboard or Fallback)', async ({ page }) => {
    const errors = await open(page, '/kits/blueprint.riv');
    const r = await page.evaluate(async () => {
      const p = await window.hostPage;
      return [...p.streamFrames, p.scenes.form, p.scenes.chart, p.scenes.nodes300].map((s) => {
        p.host.setScene(s);
        p.host.frame(1); // every node has entered (stagger: at most 12 steps)
        const [whole] = p.shot([{ x: 0, y: 0, w: p.canvas.width, h: p.canvas.height }], [], 5);
        return { nodes: s.nodes.length, instances: p.host.stats().instances, painted: whole!.painted };
      });
    });
    for (const s of r) {
      expect(s.instances).toBe(s.nodes);
      expect(s.painted).toBeGreaterThan(0);
    }
    expect(errors).toEqual([]);
  });
});
