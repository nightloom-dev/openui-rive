import { expect, test, type Page } from '@playwright/test';
import type { Rect, Scene, SceneNode } from '../src/contracts';

// AC-19: scroll, DPR, clip on the web host (playground/host/, kitgen Button kit: every primitive is `Button`).

const IDLE: [number, number, number] = [0x3b, 0x6c, 0xf6]; // kits/kitgen/button.ts
const HOVER: [number, number, number] = [0xe8, 0x59, 0x0c];

async function open(page: Page, query = '') {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`/playground/host/index.html${query}`);
  await page.waitForFunction(() => 'hostPage' in window); // модуль страницы мог ещё не выполниться (или Vite перезагрузил её): иначе window.hostPage — undefined
  await page.evaluate(() => window.hostPage);
  return errors;
}

const button = (key: string, rect: Rect, z = 0, props: SceneNode['props'] = {}, clip?: Rect): SceneNode =>
  ({ key, primitive: 'Button', rect, z, props: { label: '', ...props }, ...(clip ? { clip } : {}) });

// Per box (device px): [HOVER, IDLE] pixel counts, after `frames` frames of 1/60 s.
const look = (page: Page, boxes: Rect[], frames = 60) =>
  page.evaluate(([b, colors, n]) => window.hostPage.then((p) => ({ px: p.shot(b, colors, n).map((q) => q.colors), ...p.host.stats() })),
    [boxes, [HOVER, IDLE], frames] as [Rect[], [number, number, number][], number]);

test.describe('AC-19 scroll, DPR, clip', () => {
  test.setTimeout(120_000);

  test('wheel scrolls a long scene inside the viewport; only visible nodes are drawn', async ({ page }) => {
    const errors = await open(page, '?height=200');
    // 20 buttons 40 px tall every 50 px; even ones HOVER, odd ones IDLE
    const scene: Scene = {
      width: 200, height: 1000,
      nodes: Array.from({ length: 20 }, (_, i) => button(`n${i}`, { x: 0, y: i * 50, w: 200, h: 40 }, 0, { hover: i % 2 === 0 })),
    };
    await page.evaluate((s) => window.hostPage.then((p) => p.host.setScene(s)), scene);
    const boxes = [{ x: 30, y: 30, w: 140, h: 8 }, { x: 30, y: 17, w: 140, h: 6 }];
    const top = await look(page, boxes);
    expect(await page.evaluate(() => window.hostPage.then((p) => p.canvas.height))).toBe(200);
    expect(top).toMatchObject({ scrollY: 0, drawn: 4, px: [[140 * 8, 0], [140 * 6, 0]] }); // n0 at the top

    await page.evaluate(() => { document.body.style.minHeight = '3000px'; }); // the page can scroll: only preventDefault keeps it still
    await page.mouse.move(100, 100);
    await page.mouse.wheel(0, 325);
    await expect.poll(() => page.evaluate(() => window.hostPage.then((p) => p.host.stats().scrollY))).toBe(325);
    // viewport = scene 325..525: n6 (its last 15 px) .. n10; rows 17..23 = scene 342..348, the gap after n6
    expect(await look(page, boxes)).toMatchObject({ drawn: 5, px: [[0, 140 * 8], [0, 0]] });
    expect(await page.evaluate(() => window.scrollY)).toBe(0); // the scene took the wheel, the page did not move

    // at the bottom edge the scene lets go: the page scrolls on
    await page.mouse.wheel(0, 2000);
    await expect.poll(() => page.evaluate(() => window.hostPage.then((p) => p.host.stats().scrollY))).toBe(800);
    await page.mouse.wheel(0, 300);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    expect(await page.evaluate(() => window.hostPage.then((p) => p.host.stats().scrollY))).toBe(800);
    expect(errors).toEqual([]);
  });

  test('long replay (nodes-300) through Core: 300 rows scroll, only the visible ones are drawn', async ({ page }) => {
    const errors = await open(page, '?height=300');
    const r = await page.evaluate(() => window.hostPage.then((p) => {
      const core = p.createCore();
      core.push(p.replays.find((x) => x.name === 'nodes-300')!.chunks.map((c) => c.text).join(''));
      core.end();
      const scene = core.layout(400);
      p.host.setScene({ ...scene, nodes: scene.nodes.map((n) => ({ ...n, primitive: 'Button' as const })) });
      p.host.frame(0.5); // every node has entered (stagger: at most 12 × 30 ms)
      const rects = scene.nodes.map((n) => n.rect);
      const visible = (top: number) => rects.filter((q) => q.y < top + 300 && q.y + q.h > top).length;
      const first = { drawn: p.host.stats().drawn, expected: visible(0) };
      p.canvas.dispatchEvent(Object.assign(new Event('wheel', { cancelable: true }), { deltaY: 1500, deltaMode: 0 }));
      p.host.frame(1 / 60);
      const s = p.host.stats();
      return { nodes: scene.nodes.length, height: scene.height, first, scrolled: { drawn: s.drawn, expected: visible(s.scrollY), scrollY: s.scrollY } };
    }));
    expect(r.nodes).toBeGreaterThanOrEqual(300);
    expect(r.height).toBeGreaterThan(1500);
    expect(r.first.drawn).toBe(r.first.expected);
    expect(r.first.drawn).toBeLessThan(40); // not all 300
    expect(r.scrolled.scrollY).toBe(1500);
    expect(r.scrolled.drawn).toBe(r.scrolled.expected);
    expect(r.scrolled.drawn).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });

  for (const { dpr, a, b } of [
    // A's right edge = B's left edge; offset-only snapping leaves A's last device column 90 % (dpr 1.25) or 80 % (dpr 2) empty
    { dpr: 1.25, a: { x: 9.92, y: 20, w: 40.08, h: 60 }, b: { x: 50, y: 20, w: 40, h: 60 } },
    { dpr: 2, a: { x: 10.2, y: 20, w: 39.6, h: 60 }, b: { x: 49.8, y: 20, w: 40.2, h: 60 } },
  ]) {
    test.describe(`device pixel ratio ${dpr}`, () => {
      test.use({ deviceScaleFactor: dpr });
      test('neighbours meet on a whole device pixel: no seam, edges on pixel borders', async ({ page }) => {
        const errors = await open(page);
        await page.evaluate((s) => window.hostPage.then((p) => p.host.setScene(s)), { width: 120, height: 100, nodes: [button('a', a), button('b', b)] });
        const x0 = Math.round(a.x * dpr);
        const x1 = Math.round((b.x + b.w) * dpr);
        const mid = Math.round((a.y + a.h / 2) * dpr) - 5; // 10 rows across the middle, clear of the rounded corners
        const col = (x: number) => ({ x, y: mid, w: 1, h: 10 });
        const r = await look(page, [{ x: x0, y: mid, w: x1 - x0, h: 10 }, col(x0 - 1), col(x0), col(x1 - 1), col(x1)]);
        expect(r.px).toEqual([[0, (x1 - x0) * 10], [0, 0], [0, 10], [0, 10], [0, 0]]);
        expect(await page.evaluate(() => window.hostPage.then((p) => [p.canvas.width, p.canvas.height]))).toEqual([120 * dpr, 100 * dpr]);
        expect(errors).toEqual([]);
      });
    });
  }

  test.describe('clip at device pixel ratio 2', () => {
    test.use({ deviceScaleFactor: 2 });
    test('Modal with long content: content is cut at the clip, nodes outside it are not drawn', async ({ page }) => {
      const errors = await open(page);
      const modal = { x: 40, y: 40, w: 200, h: 120 };
      await page.evaluate((s) => window.hostPage.then((p) => p.host.setScene(s)), {
        width: 280, height: 280,
        nodes: [
          button('modal', modal),
          ...[60, 130, 200].map((y, i) => button(`row${i}`, { x: 60, y, w: 160, h: 60 }, 1, { hover: true }, modal)),
        ],
      });
      const x2 = (r: Rect) => ({ x: r.x * 2, y: r.y * 2, w: r.w * 2, h: r.h * 2 });
      const inside = x2({ x: 80, y: 145, w: 120, h: 12 }); // row1 above the modal's bottom edge (y 160)
      const cut = x2({ x: 80, y: 162, w: 120, h: 20 }); // row1 below it
      const below = x2({ x: 80, y: 210, w: 120, h: 40 }); // row2, wholly outside the clip
      const r = await look(page, [inside, cut, below]);
      expect(r.px).toEqual([[inside.w * inside.h, 0], [0, 0], [0, 0]]);
      expect(r.drawn).toBe(3); // modal, row0, row1
      expect(errors).toEqual([]);
    });
  });

  test.describe('text at device pixel ratio 2', () => {
    test.use({ deviceScaleFactor: 2 });
    test('a text whose rect is its measure rounded to 0.01 px stays on one line', async ({ page }) => {
      const errors = await open(page, '?kit=/kits/atelier.riv');
      // Atelier caption (Geist 12 px, line 16): "Apr" measures 19.348 and "Actual" 35.227; the rects are 0.01 px
      // narrower, 19.34 and 35.22 (Core rounds them to 0.01).
      const text = (key: string, y: number, w: number): SceneNode =>
        ({ key, primitive: 'Text', rect: { x: 10, y, w, h: 16 }, z: 0, props: { text: key, style: 'caption', tone: 'neutral' } });
      await page.evaluate((s) => window.hostPage.then((p) => p.host.setScene(s)), { width: 120, height: 100, nodes: [text('Apr', 10, 19.34), text('Actual', 50, 35.22)] });
      // Device px, per text: where its last letter stands on the first line (r from 14.92, l from 32.14 CSS px into
      // the text), then the line below it.
      const boxes = [{ x: 50, y: 20, w: 9, h: 32 }, { x: 0, y: 56, w: 240, h: 28 }, { x: 84, y: 100, w: 7, h: 32 }, { x: 0, y: 136, w: 240, h: 28 }];
      const [r, underApr, l, underActual] = await page.evaluate((b) => window.hostPage.then((p) => p.shot(b).map((q) => q.painted)), boxes);
      expect([r! > 0, underApr, l! > 0, underActual]).toEqual([true, 0, true, 0]);
      expect(errors).toEqual([]);
    });
  });

  test.describe('text at device pixel ratio 1', () => {
    test.use({ deviceScaleFactor: 1 });
    test('a text whose rect is its measure rounded to 0.01 px stays on one line', async ({ page }) => {
      const errors = await open(page, '?kit=/kits/atelier.riv');
      const text = (key: string, y: number, w: number): SceneNode =>
        ({ key, primitive: 'Text', rect: { x: 10, y, w, h: 16 }, z: 0, props: { text: key, style: 'caption', tone: 'neutral' } });
      await page.evaluate((s) => window.hostPage.then((p) => p.host.setScene(s)), { width: 120, height: 100, nodes: [text('Apr', 10, 19.34), text('Actual', 50, 35.22)] });
      // Device px = CSS px. At dpr 1 a 1 px stem is partly covered: `shot().painted` needs alpha above 200, so count
      // alpha above 0 here. Per text: the last letter on the first line (r from 14.92, l from 32.14 into the text; the
      // box starts past the stem of the a before it), then the line below it.
      const boxes = [{ x: 25, y: 10, w: 6, h: 16 }, { x: 0, y: 28, w: 120, h: 14 }, { x: 42, y: 50, w: 5, h: 16 }, { x: 0, y: 68, w: 120, h: 14 }];
      const [r, underApr, l, underActual] = await page.evaluate((b) => window.hostPage.then((p) => {
        for (let k = 0; k < 60; k++) p.host.frame(1 / 60);
        const { width: w, height: h } = p.canvas;
        const gl = p.canvas.getContext('webgl2')!;
        const raw = new Uint8Array(w * h * 4);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, raw); // rows bottom-up
        return b.map((q) => {
          let n = 0;
          for (let y = q.y; y < q.y + q.h; y++) for (let x = q.x; x < q.x + q.w; x++) if (raw[((h - 1 - y) * w + x) * 4 + 3]! > 0) n++;
          return n;
        });
      }), boxes);
      expect([r! > 0, underApr, l! > 0, underActual]).toEqual([true, 0, true, 0]);
      expect(errors).toEqual([]);
    });
  });
});
