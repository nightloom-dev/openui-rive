// Backdrop (ADR-0021 п.4): the kit's page under the Rive canvas — Tokens.bg, the pattern, and when the host paints it.
import { afterEach, expect, test, vi } from 'vitest';
import type { KitTokens, Scene, SceneNode } from '../../src/contracts';
import { createHost, loadKit } from '../../src/modules/web';
import { drawBackdrop, type BackdropLive } from '../../src/modules/web/host/backdrop';
import { fakeRive } from './fake-rive';
import { recorder, type Call } from './recorder';

const BG = 0xff0b2f55, INK = 0xfff1f4ee;
const page = (backdrop?: KitTokens['backdrop'], over: Partial<KitTokens> = {}): KitTokens =>
  ({ space: 8, radius: 4, textScale: 1, springStiffness: 200, springDamping: 20, enterStagger: 0, bg: BG, backdropInk: INK, backdrop, ...over });
const paint = (tokens: KitTokens, view = { w: 200, h: 100, top: 0 }, modules: SceneNode['rect'][] = [], grain?: CanvasPattern, live?: BackdropLive) => {
  const r = recorder();
  drawBackdrop(r.ctx, tokens, view, modules, grain, live);
  return r.calls;
};
const rects = (calls: Call[]) => calls.filter((c) => c.op === 'fillRect');
const ink = (alpha: number) => `rgba(241,244,238,${alpha})`;

test('no bg: the layer is only cleared; bg without a pattern: one fill of the colour', () => {
  expect(paint(page(undefined, { bg: undefined })).map((c) => c.op)).toEqual(['clearRect']);
  expect(rects(paint(page())).map((c) => [c.args, c.fill])).toEqual([[[0, 0, 200, 100], 'rgba(11,47,85,1)']]);
});

test('grid: minor and major lines in scene coordinates, rulers numbered every 80 px on the top and left edges', () => {
  const calls = paint(page('grid'), { w: 200, h: 100, top: 12 });
  const vertical = rects(calls).filter((c) => c.args[2] === 1 && c.args[3] === 100);
  const horizontal = rects(calls).filter((c) => c.args[2] === 200 && c.args[3] === 1);
  expect(vertical).toHaveLength(25); // x 0…192 every 8
  expect(vertical.filter((c) => c.fill === ink(0.11)).map((c) => c.args[0])).toEqual([0, 40, 80, 120, 160]);
  expect(horizontal.filter((c) => c.fill === ink(0.11)).map((c) => c.args[1])).toEqual([28, 68]); // y 40 and 80, scrolled by 12
  expect(horizontal.filter((c) => c.fill === ink(0.05)).map((c) => c.args[1])).toEqual([4, 12, 20, 36, 44, 52, 60, 76, 84, 92]);
  expect(calls.filter((c) => c.op === 'transform').map((c) => c.args)).toEqual([[0, -1, 1, 0, 0, 100]]); // the left ruler, turned
  // labels: 80 and 160 on top; 80 on the left (y 68 on screen, counted from the bottom of the turned strip)
  expect(calls.filter((c) => c.op === 'fillText').map((c) => c.args[0])).toEqual([83, 163, 100 - 68 + 3]);
  const ticks = rects(calls).filter((c) => c.args[2] === 1 && (c.args[3] === 7 || c.args[3] === 3));
  expect(ticks.filter((c) => c.args[3] === 7).length).toBeGreaterThan(0);
});

test('dots: ink micro-dots every 22 px moving with the scroll, a light pool and a shade', () => {
  const dots = (top: number) => rects(paint(page('dots'), { w: 200, h: 100, top })).filter((c) => c.args[2] === 1.5);
  expect(dots(0)).toHaveLength(9 * 5);
  expect(dots(0)[0]!.args.slice(0, 2)).toEqual([11, 11]);
  expect(dots(-16)[0]!.args[1]).toBe(5); // the view starts 16 px above the scene (a margin): the rows go on up to it
  expect(dots(11)[0]!.args.slice(0, 2)).toEqual([11, 0]);
  expect(new Set(dots(0).map((c) => c.fill))).toEqual(new Set([ink(0.2)]));
  const ops = paint(page('dots')).map((c) => c.op);
  expect(ops).toContain('createRadialGradient');
  expect(ops).toContain('createLinearGradient');
});

test('metal: a chamfered groove and its lip around every module, the grain over the chassis', () => {
  const grain = { toString: () => 'grain' } as unknown as CanvasPattern;
  const calls = paint(page('metal'), { w: 200, h: 100, top: 10 }, [{ x: 20, y: 30, w: 50, h: 20 }], grain);
  expect(calls.filter((c) => c.op === 'moveTo').map((c) => c.args)).toEqual([[16, 12], [16, 13.5]]); // ring 8 out, chamfer 4, scrolled 10
  expect(calls.filter((c) => c.op === 'lineTo')).toHaveLength(14);
  expect(calls.filter((c) => c.op === 'stroke').map((c) => c.stroke)).toEqual(['rgba(0,0,0,0.55)', ink(0.05)]);
  expect(rects(calls).some((c) => c.fill === 'grain')).toBe(true);
  expect(paint(page('metal')).filter((c) => c.op === 'stroke')).toEqual([]); // no modules, no traces
});

const cursor = (x: number, y: number, o: Partial<BackdropLive> = {}): BackdropLive => ({ x, y, inside: true, on: 1, t: 0, ...o });

test('dots live: within 150 px of the cursor a dot is pushed away, 11 px falling off to the rim; every dot breathes 0.9 px', () => {
  const view = { w: 400, h: 100, top: 0 };
  /** Centre of the dot drawn for the grid point (x, y): dots are drawn row by row, 18 a row (x 11…385 every 22). */
  const dot = (live: BackdropLive, x: number, y: number) => {
    const c = rects(paint(page('dots'), view, [], undefined, live)).filter((c) => c.fill === ink(1))[((y - 11) / 22) * 18 + (x - 11) / 22]!;
    return [c.args[0]! + c.args[2]! / 2 - 0.75, c.args[1]! + c.args[3]! / 2 - 0.75]; // the static dot's corner is the grid point
  };
  const breath = (x: number, y: number) => Math.sin(x * 0.021 + y * 0.013) * 0.9; // t 0
  const near = dot(cursor(86, 55), 11, 55); // 75 px to the right of it: (1 − 75/150)² × 11 = 2.75 px to the left
  expect(near[0]).toBeCloseTo(11 - 2.75);
  expect(near[1]).toBeCloseTo(55 + breath(11, 55));
  const half = dot(cursor(86, 55, { on: 0.5 }), 11, 55); // easing in: half the push
  expect(half[0]).toBeCloseTo(11 - 1.375);
  const below = dot(cursor(55, 55 - 30), 55, 55); // 30 px above it: pushed down (1 − 0.2)² × 11
  expect(below[0]).toBeCloseTo(55);
  expect(below[1]).toBeCloseTo(55 + breath(55, 55) + 0.64 * 11);
  expect(dot(cursor(86, 55), 363, 55)).toEqual([363, 55 + breath(363, 55)].map((v) => expect.closeTo(v))); // 277 px off: breath only
  const later = dot(cursor(86, 55, { t: 1 }), 363, 55);
  expect(later[1]).toBeCloseTo(55 + Math.sin(1.1 + 363 * 0.021 + 55 * 0.013) * 0.9); // the field breathes with the clock
  expect(rects(paint(page('dots'))).filter((c) => c.args[2] === 1.5).every((c) => c.fill === ink(0.2))).toBe(true); // static
});

test('grid live: the crosshair through the cursor, rulers tag it in scene px, a calibration line passes every 9 s', () => {
  const view = { w: 600, h: 700, top: 200 };
  const calls = paint(page('grid'), view, [], undefined, cursor(454, 436));
  const solid = rects(calls).filter((c) => c.fill === ink(1)).map((c) => c.args);
  expect(calls.filter((c) => c.op === 'fillText' && c.text).map((c) => [c.text, ...c.args])).toEqual(expect.arrayContaining([['X 454', 461, 11], ['Y 636', 271, 11]]));
  // the tag beside the hairline on each ruler: the left ruler is turned, its 436 is 700 − 436 = 264 along the strip
  expect(solid).toEqual([[454, 0, 1, 18], [458, 2, 31, 13], [264, 0, 1, 18], [268, 2, 31, 13]]); // a tag: 5 characters × 5 + 6
  expect(calls.filter((c) => c.op === 'fillText' && /^[XY] /.test(c.text ?? '')).map((c) => c.fill)).toEqual(['rgba(11,47,85,1)', 'rgba(11,47,85,1)']);
  expect(rects(calls).filter((c) => c.fill === ink(0.22)).map((c) => c.args)).toEqual([[454, 18, 1, 682], [18, 436, 582, 1]]);
  // near the end the tag turns back before the hairline; over a ruler, or off the canvas: no tag on it, no crosshair
  expect(calls.length).toBeGreaterThan(0);
  const end = paint(page('grid'), view, [], undefined, cursor(590, 10));
  expect(rects(end).filter((c) => c.fill === ink(1)).map((c) => c.args)).toEqual([[590, 0, 1, 18], [555, 2, 31, 13]]);
  expect(rects(end).filter((c) => c.fill === ink(0.22))).toEqual([]);
  expect(paint(page('grid'), view, [], undefined, cursor(454, 436, { inside: false })).filter((c) => c.fill === ink(1) || c.fill === ink(0.22))).toEqual([]);
  const cal = (t: number) => rects(paint(page('grid'), view, [], undefined, cursor(0, 0, { inside: false, t }))).filter((c) => c.fill === ink(0.07)).map((c) => c.args);
  expect(cal(2.25)).toEqual([[0, 350, 600, 1]]); // a quarter of the pass: down, halfway through 700 + 40
  expect(cal(9 + 6.75)).toEqual([[300, 0, 1, 700]]); // three quarters: across, halfway through 600 + 40
  const ticks = rects(paint(page('grid'), view, [], undefined, cursor(0, 0, { inside: false, t: 2.25 }))).filter((c) => c.fill === ink(0.16));
  expect(ticks.map((c) => c.args[0])).toEqual([0, 40, 80, 120, 160, 200, 240, 280, 320, 360, 400, 440, 480, 520, 560]); // on every major line
  expect(rects(paint(page('grid'), view)).filter((c) => c.fill === ink(0.07) || c.fill === ink(0.22) || c.fill === ink(1))).toEqual([]); // static
});

test('metal live: the lamp pools on the chassis under the cursor and glints along the traces, as strong as it is on', () => {
  const card = [{ x: 20, y: 30, w: 50, h: 20 }];
  const calls = paint(page('metal'), { w: 200, h: 100, top: 0 }, card, undefined, cursor(100, 50, { on: 0.5 }));
  const radial = calls.filter((c) => c.op === 'createRadialGradient').map((c) => c.args);
  expect(radial).toEqual(expect.arrayContaining([[100, 50, 0, 100, 50, 450], [100, 50, 0, 100, 50, 220]]));
  expect(calls.filter((c) => c.op === 'stop').map((c) => c.fill)).toEqual(expect.arrayContaining([ink(0.035), ink(0.15)]));
  expect(calls.filter((c) => c.op === 'stroke').map((c) => c.stroke)).toEqual(['rgba(0,0,0,0.55)', ink(0.05), 'createRadialGradient']);
  const out = paint(page('metal'), { w: 200, h: 100, top: 0 }, card, undefined, cursor(100, 50, { on: 0 })); // the lamp is out
  expect(out.filter((c) => c.op === 'createRadialGradient')).toHaveLength(1); // the fixed lamp above the chassis only
  expect(out.filter((c) => c.op === 'stroke')).toHaveLength(2);
});

const metrics = { unitsPerEm: 1000, advances: {}, fallback: 500, styles: {} };

test('loadKit: the page comes whole from the first file with bg, unsigned; an unknown pattern is dropped', async () => {
  const f = fakeRive();
  const kit = (base: Partial<KitTokens>, active?: Partial<KitTokens>) =>
    loadKit(f.rive, { riv: f.riv({ name: 'b', artboards: ['Fallback'], tokens: base }), metrics }, active && { riv: f.riv({ name: 'a', artboards: ['Fallback'], tokens: active }), metrics });
  const grid = { bg: BG, backdropInk: INK, backdrop: 'grid' } as const;
  expect((await kit(grid)).kit.tokens).toMatchObject(grid); // the fake gives signed ints, as the runtime does
  expect((await kit(grid, { space: 4 })).kit.tokens).toMatchObject({ ...grid, space: 4 }); // no own bg: the base kit's page
  const own = (await kit(grid, { bg: 0xff111111 })).kit.tokens; // own colour: never the base kit's pattern or ink
  expect([own.bg, own.backdrop, own.backdropInk]).toEqual([0xff111111, undefined, undefined]);
  expect((await kit({ ...grid, backdrop: 'waves' as never })).kit.tokens.backdrop).toBeUndefined();
  expect((await kit({ space: 4 })).kit.tokens.bg).toBeUndefined();
});

const node = (key: string, rect: SceneNode['rect'], props: SceneNode['props'] = {}): SceneNode => ({ key, primitive: 'Surface', rect, z: 0, props });
const wheel = (deltaY: number) => Object.assign(new Event('wheel', { cancelable: true }), { deltaY, deltaMode: 0 });

test('host: the layer is sized to the canvas and painted again only for a new size, scroll, kit or (metal) scene', async () => {
  const f = fakeRive();
  const load = (tokens: Partial<KitTokens>) => loadKit(f.rive, { riv: f.riv({ name: 'b', artboards: ['Fallback', 'Surface'], tokens }), metrics });
  const r = recorder();
  const layer = { width: 0, height: 0, style: {}, getContext: () => r.ctx } as unknown as HTMLCanvasElement;
  const canvas = f.canvas as unknown as HTMLCanvasElement;
  const host = createHost(canvas, { rive: f.rive, kit: await load({ bg: BG, backdrop: 'grid', backdropInk: INK }), dpr: 2, height: 100, backdropLayer: layer });
  const scene = (width: number, nodes = [node('s', { x: 10, y: 10, w: 50, h: 300 }, { variant: 'card' })]): Scene => ({ width, height: 400, nodes });
  const paints = () => r.calls.filter((c) => c.op === 'clearRect').length;
  host.setScene(scene(200));
  host.frame(0.016);
  expect([layer.width, layer.height, layer.style.width, layer.style.height]).toEqual([400, 200, '200px', '100px']);
  expect(r.calls.find((c) => c.op === 'setTransform')!.args).toEqual([2, 0, 0, 2, 0, 0]);
  expect(paints()).toBe(1);
  for (let i = 0; i < 5; i++) host.frame(0.016); // idle frames: nothing new
  host.setScene(scene(200));
  host.frame(0.016); // a new scene, the same page: grid does not follow the cards
  expect(paints()).toBe(1);
  canvas.dispatchEvent(wheel(50));
  host.frame(0.016);
  expect(paints()).toBe(2);
  host.setScene(scene(300));
  host.frame(0.016);
  expect([paints(), layer.width]).toEqual([3, 600]);
  host.setKit(await load({ bg: BG, backdrop: 'metal', backdropInk: INK }));
  host.frame(0.016);
  expect(paints()).toBe(4);
  expect(r.calls.filter((c) => c.op === 'stroke')).toHaveLength(2); // the traces around the card
  host.setScene(scene(300));
  host.frame(0.016); // metal: a new scene may move the cards
  expect(paints()).toBe(5);
  host.destroy();
});

afterEach(() => { vi.unstubAllGlobals(); });

test('host: the live page has its own rAF loop — the cursor and the idle motion repaint the layer, host frames do not see it', async () => {
  const frames: FrameRequestCallback[] = [];
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
  vi.stubGlobal('cancelAnimationFrame', () => { frames.length = 0; });
  const step = (ms: number) => frames.shift()!(ms);
  const f = fakeRive();
  const load = (tokens: Partial<KitTokens>) => loadKit(f.rive, { riv: f.riv({ name: 'b', artboards: ['Fallback', 'Surface'], tokens }), metrics });
  const r = recorder();
  const layer = { width: 0, height: 0, style: {}, getContext: () => r.ctx } as unknown as HTMLCanvasElement;
  const canvas = f.canvas as unknown as HTMLCanvasElement;
  const host = createHost(canvas, { rive: f.rive, kit: await load({ bg: BG, backdrop: 'grid', backdropInk: INK }), dpr: 1, height: 100, backdropLayer: layer, reducedMotion: false });
  const scene: Scene = { width: 200, height: 100, nodes: [node('s', { x: 10, y: 10, w: 50, h: 50 }, { variant: 'card' })] };
  const paints = () => r.calls.filter((c) => c.op === 'clearRect').length;
  const tags = () => r.calls.filter((c) => c.op === 'fillText').map((c) => c.text).filter((t) => /^[XY] /.test(t!));
  const move = (type: string, x: number, y: number) => canvas.dispatchEvent(Object.assign(new Event(type), { clientX: 100 + x, clientY: 50 + y, pointerType: 'mouse' }));
  move('pointerleave', 60, 40); // before the first paint: nothing to run on yet
  expect(frames).toHaveLength(0);
  host.setScene(scene);
  host.frame(0.016);
  expect([paints(), frames.length]).toEqual([1, 1]); // the grid's calibration line keeps the loop on
  const stats = host.stats();
  step(1000);
  expect(paints()).toBe(2);
  step(1010); // the calibration line alone runs at 30 fps
  expect(paints()).toBe(2);
  step(1040);
  expect(paints()).toBe(3);
  expect(tags()).toEqual([]);
  move('pointermove', 70, 45);
  step(1045); // a cursor move paints at once
  expect([paints(), tags()]).toEqual([4, ['X 70', 'Y 45']]);
  move('pointerleave', 0, 0);
  r.calls.length = 0;
  step(1060);
  expect([paints(), tags()]).toEqual([1, []]);
  expect(host.stats()).toEqual(stats); // the host drew nothing more

  host.setKit(await load({ bg: BG, backdrop: 'metal', backdropInk: INK })); // nothing moves on metal by itself
  host.frame(0.016);
  step(2000);
  expect(frames).toHaveLength(0); // the loop stopped
  move('pointermove', 60, 40); // the lamp comes on fast, then the loop stops again
  let n = 0;
  for (let ms = 3000; frames.length && n < 200; ms += 16) { step(ms); n++; }
  expect(n).toBeGreaterThan(10);
  expect(n).toBeLessThan(60);
  r.calls.length = 0;
  host.frame(0.016);
  host.setScene({ ...scene });
  host.frame(0.016); // a host paint (metal follows the scene) draws the lamp where it stands
  expect(r.calls.filter((c) => c.op === 'stop' && c.fill === ink(0.3))).toHaveLength(1);
  host.destroy();
  move('pointermove', 10, 10);
  expect(frames).toHaveLength(0); // no listeners left

  const still = createHost(canvas, { rive: f.rive, kit: await load({ bg: BG, backdrop: 'grid', backdropInk: INK }), dpr: 1, height: 100, backdropLayer: layer, reducedMotion: true });
  r.calls.length = 0;
  move('pointermove', 60, 40);
  still.setScene(scene);
  still.frame(0.016);
  expect([paints(), frames.length, tags()]).toEqual([1, 0, []]); // reducedMotion: the static page, no loop, no cursor
  still.destroy();
});

test('host: backdropMargin grows the layer past the canvas, the rulers sit on its edges and count scene px from the canvas corner', async () => {
  const frames: FrameRequestCallback[] = [];
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
  vi.stubGlobal('cancelAnimationFrame', () => { frames.length = 0; });
  const f = fakeRive();
  const r = recorder();
  const layer = { width: 0, height: 0, style: {}, getContext: () => r.ctx } as unknown as HTMLCanvasElement;
  const canvas = f.canvas as unknown as HTMLCanvasElement;
  const kit = await loadKit(f.rive, { riv: f.riv({ name: 'b', artboards: ['Fallback'], tokens: { bg: BG, backdrop: 'grid', backdropInk: INK } }), metrics });
  const margin = { top: 16, right: 32, bottom: 24, left: 32 };
  const host = createHost(canvas, { rive: f.rive, kit, dpr: 2, height: 100, backdropLayer: layer, backdropMargin: () => margin, reducedMotion: false });
  host.setScene({ width: 200, height: 100, nodes: [] });
  host.frame(0.016);
  expect([layer.width, layer.height, layer.style.width, layer.style.height]).toEqual([528, 280, '264px', '140px']);
  // top ruler: 0 at the canvas's left edge, 32 px in from the layer's; left ruler (turned, 140 long): 80 is 16 + 80 down
  expect(r.calls.filter((c) => c.op === 'fillText').map((c) => [c.text, c.args[0]])).toEqual([['0', 35], ['80', 115], ['160', 195], ['80', 140 - 96 + 3]]);
  r.calls.length = 0;
  canvas.dispatchEvent(Object.assign(new Event('pointermove'), { clientX: 100 + 70, clientY: 50 + 45, pointerType: 'mouse' }));
  frames.shift()!(1000);
  expect(r.calls.filter((c) => c.op === 'fillText' && /^[XY] /.test(c.text ?? '')).map((c) => c.text)).toEqual(['X 70', 'Y 45']);
  expect(rects(r.calls).filter((c) => c.fill === ink(0.22)).map((c) => c.args)).toEqual([[102, 18, 1, 122], [18, 61, 246, 1]]); // the crosshair on the layer
  margin.left = 0; // the sheet's padding changed (a narrow window): the layer follows on the next frame
  host.frame(0.016);
  expect([layer.width, layer.style.width]).toEqual([464, '232px']);
  host.destroy();
});
