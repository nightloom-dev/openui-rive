// Backdrop (ADR-0021 п.4): the kit's page under the Rive canvas — Tokens.bg, the pattern, and when the host paints it.
import { expect, test } from 'vitest';
import type { KitTokens, Scene, SceneNode } from '../../src/contracts';
import { createHost, loadKit } from '../../src/modules/web';
import { drawBackdrop } from '../../src/modules/web/host/backdrop';
import { fakeRive } from './fake-rive';
import { recorder, type Call } from './recorder';

const BG = 0xff0b2f55, INK = 0xfff1f4ee;
const page = (backdrop?: KitTokens['backdrop'], over: Partial<KitTokens> = {}): KitTokens =>
  ({ space: 8, radius: 4, textScale: 1, springStiffness: 200, springDamping: 20, enterStagger: 0, bg: BG, backdropInk: INK, backdrop, ...over });
const paint = (tokens: KitTokens, view = { w: 200, h: 100, top: 0 }, modules: SceneNode['rect'][] = [], grain?: CanvasPattern) => {
  const r = recorder();
  drawBackdrop(r.ctx, tokens, view, modules, grain);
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
