// Chart (ADR-0019) on a recording 2D context: what is filled and stroked, in which colour, where.
import { expect, test } from 'vitest';
import type { ChartPayload, Scene, SceneNode } from '../../src/contracts';
import { drawScene } from '../../src/modules/debug';
import { CHART_COLORS, createHost, drawChart, loadKit } from '../../src/modules/web';
import { fakeRive } from './fake-rive';

type Call = { op: string; args: number[]; fill: string; stroke: string };
function recorder() {
  const calls: Call[] = [];
  const state: Record<string, unknown> = { fillStyle: '', strokeStyle: '' };
  const ctx = new Proxy(state, {
    get: (s, op: string) => (op in s ? s[op] : (...args: unknown[]) => void calls.push({ op, args: args.filter((a) => typeof a === 'number') as number[], fill: String(s.fillStyle), stroke: String(s.strokeStyle) })),
    set: (s, k: string, v) => ((s[k] = v), true),
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}
const R = { x: 10, y: 20, w: 100, h: 50 };
const draw = (chart: ChartPayload, colors?: readonly number[]) => {
  const r = recorder();
  drawChart(r.ctx, chart, R, colors);
  return r.calls;
};
const bars = (calls: Call[]) => calls.filter((c) => c.op === 'rect');
const chart = (over: Partial<ChartPayload>): ChartPayload => ({ kind: 'bar', labels: ['a', 'b'], series: [{ name: 's', values: [1, 2] }], ...over });

test('bar grouped: one bar per series and category, tallest value fills the rect; series take their colours', () => {
  const calls = draw(chart({ variant: 'grouped', series: [{ name: 'x', values: [2, 1] }, { name: 'y', values: [1, 2] }] }), [0xffff0000, 0xff0000ff]);
  const r = bars(calls);
  expect(r).toHaveLength(4);
  expect(new Set(calls.filter((c) => c.op === 'fill').map((c) => c.fill))).toEqual(new Set(['rgba(255,0,0,1)', 'rgba(0,0,255,1)']));
  expect(Math.max(...r.map((c) => c.args[3]!))).toBeCloseTo(R.h); // 2 of max 2 = the full height
  expect(Math.min(...r.map((c) => c.args[3]!))).toBeCloseTo(R.h / 2);
  for (const c of r) expect(c.args[1]! + c.args[3]!).toBeCloseTo(R.y + R.h); // all stand on the baseline
});

test('bar stacked: the second series sits on top of the first, the range is the sum', () => {
  const r = bars(draw(chart({ variant: 'stacked', series: [{ name: 'x', values: [1, 1] }, { name: 'y', values: [2, 1] }] })));
  const [x0, x1, y0, y1] = r; // series x: categories 0, 1; then y
  expect(r).toHaveLength(4);
  expect(y0!.args[0]).toBeCloseTo(x0!.args[0]!); // same column
  expect(y0!.args[1]! + y0!.args[3]!).toBeCloseTo(x0!.args[1]!); // y's bottom = x's top
  expect(x0!.args[3]! + y0!.args[3]!).toBeCloseTo(R.h); // sum 3 of max 3
  expect(x1!.args[3]! + y1!.args[3]!).toBeCloseTo((R.h * 2) / 3);
});

test('horizontal bar swaps the axes: the length follows x, the bars are stacked in y', () => {
  const r = bars(draw(chart({ horizontal: true, variant: 'grouped' })));
  expect(r[1]!.args[2]).toBeCloseTo(R.w); // value 2 of 2 spans the width
  expect(r[0]!.args[2]).toBeCloseTo(R.w / 2);
  expect(r[1]!.args[1]).toBeGreaterThan(r[0]!.args[1]!);
});

test.each(['linear', 'step', 'natural'] as const)('line %s: strokes a path in the series colour through every point, no fill', (variant) => {
  const calls = draw(chart({ kind: 'line', variant, labels: ['a', 'b', 'c'], series: [{ name: 's', values: [0, 4, 2] }] }), [0xff00ff00]);
  expect(calls.some((c) => c.op === 'fill')).toBe(false);
  const stroke = calls.find((c) => c.op === 'stroke')!;
  expect(stroke.stroke).toBe('rgba(0,255,0,1)');
  const ends = calls.filter((c) => ['lineTo', 'bezierCurveTo'].includes(c.op)).map((c) => c.args.slice(-2));
  expect(ends.at(-1)![0]).toBeCloseTo(R.x + (2.5 / 3) * R.w); // last category centre
  expect(calls.some((c) => c.op === 'bezierCurveTo')).toBe(variant === 'natural');
  if (variant === 'step') expect(calls.filter((c) => c.op === 'lineTo').length).toBe(4); // a corner per step
});

test('natural stays inside the data: control points of a peak never rise above it (monotone)', () => {
  const calls = draw(chart({ kind: 'line', variant: 'natural', labels: ['a', 'b', 'c', 'd'], series: [{ name: 's', values: [0, 4, 0, 1] }] }));
  const top = R.y; // value 4 = max = the top edge (smaller y is higher)
  for (const c of calls.filter((k) => k.op === 'bezierCurveTo')) for (const y of [c.args[1]!, c.args[3]!]) expect(y).toBeGreaterThanOrEqual(top - 1e-9);
});

test('area: filled with alpha down to the baseline, then the line; a null value splits the series', () => {
  const calls = draw(chart({ kind: 'area', variant: 'linear', labels: ['a', 'b', 'c'], series: [{ name: 's', values: [1, 2, 1] }] }), [0xff2f6fed]);
  const fill = calls.find((c) => c.op === 'fill')!;
  expect(fill.fill).toMatch(/^rgba\(47,111,237,0\.\d+\)$/);
  const base = R.y + R.h; // lo = 0
  const down = calls.slice(0, calls.findIndex((c) => c.op === 'fill')).filter((c) => c.op === 'lineTo').slice(-2);
  expect(down.map((c) => c.args[1])).toEqual([base, base]);
  expect(calls.findIndex((c) => c.op === 'fill')).toBeLessThan(calls.findIndex((c) => c.op === 'stroke'));
  const split = draw(chart({ kind: 'area', variant: 'linear', labels: ['a', 'b', 'c', 'd', 'e'], series: [{ name: 's', values: [1, 2, null, 1, 2] }] }));
  expect(split.filter((c) => c.op === 'fill')).toHaveLength(2);
});

test('negative values: the baseline sits inside the rect and bars hang from it', () => {
  const r = bars(draw(chart({ variant: 'grouped', series: [{ name: 's', values: [-1, 1] }] })));
  expect(r[0]!.args[1]).toBeCloseTo(R.y + R.h / 2);
  expect(r[1]!.args[1]! + r[1]!.args[3]!).toBeCloseTo(R.y + R.h / 2);
});

test('empty data draws nothing; default palette has 3:1 contrast on white and on black', () => {
  expect(draw(chart({ labels: [] }))).toEqual([]);
  const lum = (c: number) => [16, 8, 0].map((s) => (c >> s) & 255).map((v) => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i]!, 0);
  for (const c of CHART_COLORS) {
    expect((1.05) / (lum(c) + 0.05)).toBeGreaterThanOrEqual(3);
    expect((lum(c) + 0.05) / 0.05).toBeGreaterThanOrEqual(3);
  }
});

const node = (key: string, primitive: SceneNode['primitive'], rect: SceneNode['rect'], over: Partial<SceneNode> = {}): SceneNode => ({ key, primitive, rect, z: 0, props: {}, ...over });
const sceneWith = (nodes: SceneNode[]): Scene => ({ width: 200, height: 100, nodes });
const plot = node('c', 'Chart', { x: 10, y: 10, w: 100, h: 50 }, { chart: chart({ variant: 'grouped' }) });

test('debug renderer draws Chart with the injected drawer; without it only the box', () => {
  const r = recorder();
  drawScene(r.ctx, sceneWith([plot]), drawChart);
  expect(bars(r.calls).length).toBeGreaterThan(0);
  const none = recorder();
  drawScene(none.ctx, sceneWith([plot]));
  expect(bars(none.calls).some((c) => c.args[3] === 25)).toBe(false);
});

async function hostWith(nodes: SceneNode[], layerCtx: CanvasRenderingContext2D | null, dpr = 1) {
  const f = fakeRive();
  const metrics = { unitsPerEm: 1000, advances: {}, fallback: 500, styles: {} };
  const kit = await loadKit(f.rive, { riv: f.riv({ name: 'base', artboards: ['Fallback', 'Button'] }), metrics });
  const layer = { width: 0, height: 0, style: {}, getContext: () => layerCtx } as unknown as HTMLCanvasElement;
  const host = createHost(f.canvas as unknown as HTMLCanvasElement, { rive: f.rive, kit, dpr, chartLayer: layer });
  host.setScene(sceneWith(nodes));
  host.frame(0);
  return { host, layer, draws: f.draws };
}

test('host: Chart goes to the layer, never to a Rive artboard; the layer takes the canvas size in device px', async () => {
  const r = recorder();
  const { host, layer, draws } = await hostWith([plot, node('b', 'Button', { x: 150, y: 0, w: 20, h: 20 })], r.ctx, 2);
  expect(draws).toHaveLength(1);
  expect(host.stats().instances).toBe(1);
  expect([layer.width, layer.height]).toEqual([400, 200]);
  expect(bars(r.calls).length).toBe(2);
  expect(r.calls.some((c) => c.op === 'setTransform' && c.args[0] === 2)).toBe(true);
});

test('host: a node after the Chart that overlaps it is cut out of the layer; one before it or apart is not', async () => {
  const r = recorder();
  await hostWith([
    node('under', 'Surface', { x: 0, y: 0, w: 200, h: 100 }),
    plot,
    node('menu', 'Scrim', { x: 50, y: 30, w: 20, h: 10 }),
    node('far', 'Button', { x: 150, y: 80, w: 20, h: 10 }),
  ], r.ctx);
  expect(r.calls.filter((c) => c.op === 'fillRect').map((c) => c.args)).toEqual([[50, 30, 20, 10]]);
});

test('host: scroll moves the chart, a clip restricts it, without a layer or a context nothing breaks', async () => {
  const r = recorder();
  const clipped = { ...plot, clip: { x: 0, y: 0, w: 60, h: 100 } };
  await hostWith([clipped], r.ctx);
  expect(r.calls.find((c) => c.op === 'clip')).toBeDefined();
  expect(r.calls.filter((c) => c.op === 'rect' && c.args.join() === '0,0,60,100')).toHaveLength(1);
  await hostWith([plot], null);
  const f = fakeRive();
  const kit = await loadKit(f.rive, { riv: f.riv({ name: 'base', artboards: ['Fallback'] }), metrics: { unitsPerEm: 1000, advances: {}, fallback: 500, styles: {} } });
  const host = createHost(f.canvas as unknown as HTMLCanvasElement, { rive: f.rive, kit, dpr: 1 });
  host.setScene(sceneWith([plot]));
  host.frame(0);
  expect(host.stats().instances).toBe(0);
});

test('loadKit reads chart1…chart6 from Tokens; a kit without all six leaves the host palette', async () => {
  const f = fakeRive();
  const metrics = { unitsPerEm: 1000, advances: {}, fallback: 500, styles: {} };
  const six = [1, 2, 3, 4, 5, 6].map((i) => 0xff000000 + i);
  const own = await loadKit(f.rive, { riv: f.riv({ name: 'b', artboards: ['Fallback'], tokens: { chart: six } }), metrics });
  expect(own.kit.tokens.chart).toEqual(six);
  const part = await loadKit(f.rive, { riv: f.riv({ name: 'b', artboards: ['Fallback'], tokens: { chart: six.slice(0, 3) } }), metrics });
  expect(part.kit.tokens.chart).toBeUndefined();
});
