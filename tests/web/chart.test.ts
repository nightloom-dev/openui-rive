// Chart (ADR-0019) on a recording 2D context: what is filled and stroked, in which colour, where.
import { expect, test } from 'vitest';
import type { ChartPayload, Scene, SceneNode } from '../../src/contracts';
import { drawScene } from '../../src/modules/debug';
import { CHART_COLORS, createHost, drawChart, drawChartMorph, loadKit } from '../../src/modules/web';
import { lum } from '../kits/color.ts';
import { fakeRive } from './fake-rive';
import { recorder, type Call } from './recorder';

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

test('natural stays inside the data: asymmetric peak, control points never rise above it nor sink below the minimum (monotone)', () => {
  const calls = draw(chart({ kind: 'line', variant: 'natural', labels: ['a', 'b', 'c', 'd'], series: [{ name: 's', values: [0, 4, 3, 0] }] }));
  const curves = calls.filter((k) => k.op === 'bezierCurveTo');
  expect(curves).toHaveLength(3);
  const ys = curves.flatMap((c) => [c.args[1]!, c.args[3]!]);
  for (const y of ys) {
    expect(y).toBeGreaterThanOrEqual(R.y - 1e-9); // value 4 = the top edge
    expect(y).toBeLessThanOrEqual(R.y + R.h + 1e-9); // value 0 = the bottom edge
  }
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
  const { host } = await hostWith([
    node('under', 'Surface', { x: 0, y: 0, w: 200, h: 100 }),
    plot,
    node('menu', 'Scrim', { x: 50, y: 30, w: 20, h: 10 }),
    node('far', 'Button', { x: 150, y: 80, w: 20, h: 10 }),
  ], r.ctx);
  r.calls.length = 0;
  host.frame(0.5); // the stagger of the entering nodes is over
  expect(r.calls.filter((c) => c.op === 'fillRect').map((c) => c.args)).toEqual([[50, 30, 20, 10]]);
});

test('host: a clip restricts the chart; without a layer or a context nothing breaks', async () => {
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

test('host: scroll moves the chart by scrollY * dpr on the layer', async () => {
  const r = recorder();
  const f = fakeRive();
  const kit = await loadKit(f.rive, { riv: f.riv({ name: 'base', artboards: ['Fallback'] }), metrics: { unitsPerEm: 1000, advances: {}, fallback: 500, styles: {} } });
  const layer = { width: 0, height: 0, style: {}, getContext: () => r.ctx } as unknown as HTMLCanvasElement;
  const host = createHost(f.canvas as unknown as HTMLCanvasElement, { rive: f.rive, kit, dpr: 2, height: 100, chartLayer: layer });
  host.setScene({ width: 200, height: 300, nodes: [{ ...plot, rect: { x: 10, y: 120, w: 100, h: 50 } }] });
  host.frame(0);
  expect(bars(r.calls)).toHaveLength(0); // below the view
  const canvas = f.canvas as unknown as HTMLCanvasElement;
  const wheel = Object.assign(new Event('wheel', { cancelable: true }), { deltaY: 80, deltaMode: 0 });
  canvas.dispatchEvent(wheel);
  expect(host.stats().scrollY).toBe(80);
  r.calls.length = 0;
  host.frame(0);
  // chart top: (120 - 80) css px = 40 css = 80 device px; bars are in css px under a dpr transform: y = 40 + (50 - bar h)
  const tops = bars(r.calls).map((c) => c.args[1]! + c.args[3]!);
  expect(tops).toHaveLength(2); // drawn at all: without the scroll shift the chart stays below the view
  for (const b of tops) expect(b).toBeCloseTo(40 + 50);
  // scrolled on past it (b49.157, the Pages probe): the frame clears the whole layer and draws nothing, no line stays behind
  canvas.dispatchEvent(Object.assign(new Event('wheel', { cancelable: true }), { deltaY: 200, deltaMode: 0 }));
  r.calls.length = 0;
  host.frame(0);
  expect(r.calls.filter((c) => c.op === 'clearRect').map((c) => c.args)).toEqual([[0, 0, 400, 200]]);
  expect(r.calls.filter((c) => ['rect', 'stroke', 'fill', 'arc'].includes(c.op))).toEqual([]);
  // a destroyed host leaves no frame on the layer for whatever the page shows next
  canvas.dispatchEvent(Object.assign(new Event('wheel', { cancelable: true }), { deltaY: -200, deltaMode: 0 }));
  host.frame(0);
  r.calls.length = 0;
  host.destroy();
  expect(r.calls.filter((c) => c.op === 'clearRect').map((c) => c.args)).toEqual([[0, 0, 400, 200]]);
});

test('host: the layer is cleared once when the last Chart goes, then left alone', async () => {
  const r = recorder();
  const f = fakeRive();
  const kit = await loadKit(f.rive, { riv: f.riv({ name: 'base', artboards: ['Fallback', 'Button'] }), metrics: { unitsPerEm: 1000, advances: {}, fallback: 500, styles: {} } });
  let gets = 0;
  const layer = { width: 0, height: 0, style: {}, getContext: () => (gets++, r.ctx) } as unknown as HTMLCanvasElement;
  const host = createHost(f.canvas as unknown as HTMLCanvasElement, { rive: f.rive, kit, dpr: 1, chartLayer: layer });
  host.setScene(sceneWith([plot]));
  host.frame(0);
  host.setScene(sceneWith([node('b', 'Button', { x: 0, y: 0, w: 20, h: 20 })]));
  host.frame(0);
  const cleared = r.calls.filter((c) => c.op === 'clearRect').length;
  host.frame(0.016);
  host.frame(0.016);
  expect(r.calls.filter((c) => c.op === 'clearRect')).toHaveLength(cleared);
  expect(gets).toBe(2);
});

test('host: the chart and its cut-outs follow the drawn (springing) rect of the instance, not the target', async () => {
  const r = recorder();
  const f = fakeRive();
  const kit = await loadKit(f.rive, { riv: f.riv({ name: 'base', artboards: ['Fallback', 'Button'] }), metrics: { unitsPerEm: 1000, advances: {}, fallback: 500, styles: {} } });
  const layer = { width: 0, height: 0, style: {}, getContext: () => r.ctx } as unknown as HTMLCanvasElement;
  const host = createHost(f.canvas as unknown as HTMLCanvasElement, { rive: f.rive, kit, dpr: 1, chartLayer: layer });
  const menu = (y: number) => node('menu', 'Scrim', { x: 50, y, w: 20, h: 10 });
  host.setScene(sceneWith([plot, menu(30)]));
  for (let k = 0; k < 30; k++) host.frame(0.05); // settle: the stagger is over
  host.setScene(sceneWith([{ ...plot, rect: { ...plot.rect, y: 40 } }, menu(60)]));
  r.calls.length = 0;
  host.frame(0.016);
  const cut = r.calls.filter((c) => c.op === 'fillRect')[0]!.args;
  expect(cut[1]).toBeGreaterThan(30);
  expect(cut[1]).toBeLessThan(60); // mid-flight, not at the target
  const base = bars(r.calls).map((c) => c.args[1]! + c.args[3]!);
  expect(base).toHaveLength(2);
  for (const b of base) {
    expect(b).toBeGreaterThan(10 + 50); // the chart itself springs from y 10 ...
    expect(b).toBeLessThan(40 + 50); // ... toward 40: mid-flight, not at the target
  }
});

test('host: an instance clipped by its own clip cuts out only the visible part', async () => {
  const r = recorder();
  const f = fakeRive();
  const kit = await loadKit(f.rive, { riv: f.riv({ name: 'base', artboards: ['Fallback', 'Button'] }), metrics: { unitsPerEm: 1000, advances: {}, fallback: 500, styles: {} } });
  const layer = { width: 0, height: 0, style: {}, getContext: () => r.ctx } as unknown as HTMLCanvasElement;
  const host = createHost(f.canvas as unknown as HTMLCanvasElement, { rive: f.rive, kit, dpr: 1, chartLayer: layer });
  host.setScene(sceneWith([plot, node('menu', 'Scrim', { x: 50, y: 30, w: 20, h: 10 }, { clip: { x: 0, y: 0, w: 60, h: 100 } })]));
  for (let k = 0; k < 30; k++) host.frame(0.05);
  r.calls.length = 0;
  host.frame(0.016);
  expect(r.calls.filter((c) => c.op === 'fillRect').map((c) => c.args)).toEqual([[50, 30, 10, 10]]);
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

// Kit style (ADR-0021 п.4, b49.157): the recorder keeps what the number filter drops (dash arrays, gradient stops).
function styled() {
  const r = recorder(), dashes: number[][] = [], stops: [number, string][] = [], grads: number[][] = [];
  Object.assign(r.ctx, {
    setLineDash: (d: number[]) => void dashes.push(d),
    createLinearGradient: (...a: number[]) => (grads.push(a), { addColorStop: (o: number, c: string) => void stops.push([o, c]), toString: () => 'gradient' }),
  });
  return { ...r, dashes, stops, grads };
}
const line3 = chart({ kind: 'line', variant: 'linear', labels: ['a', 'b', 'c'], series: [{ name: 's', values: [0, 4, 2] }] });

test('kit style off: a line has no grid, no fill under it, no end mark (the plain look of ADR-0019)', () => {
  const r = styled();
  drawChart(r.ctx, line3, R, [0xff00ff00]);
  expect(r.dashes).toEqual([]);
  expect(r.grads).toEqual([]);
  expect(r.calls.filter((c) => ['fill', 'arc', 'clip'].includes(c.op))).toEqual([]);
});

test('kit style gradient: the fill under a line fades from its highest point to nothing at the baseline, under the stroke', () => {
  const r = styled();
  drawChart(r.ctx, line3, R, [0xff00ff00], { chartArea: 'gradient' });
  expect(r.grads).toEqual([[0, R.y, 0, R.y + R.h]]); // value 4 is the top of the rect, 0 the baseline
  expect(r.stops).toEqual([[0, 'rgba(0,255,0,0.16)'], [1, 'rgba(0,255,0,0)']]);
  const fill = r.calls.findIndex((c) => c.op === 'fill' && c.fill === 'gradient');
  expect(fill).toBeGreaterThanOrEqual(0);
  expect(fill).toBeLessThan(r.calls.findIndex((c) => c.op === 'stroke'));
});

test('kit style hatch: 45° lines every 6√2 px of x + y, clipped to the area under the line, stronger than a flat fill', () => {
  const r = styled();
  drawChart(r.ctx, line3, R, [0xff00ff00], { chartArea: 'hatch' });
  const clip = r.calls.findIndex((c) => c.op === 'clip');
  const hatch = r.calls.slice(clip, r.calls.findIndex((c, i) => i > clip && c.op === 'stroke') + 1);
  expect(clip).toBeGreaterThanOrEqual(0);
  expect(hatch.at(-1)!.stroke).toBe('rgba(0,255,0,0.24)');
  const from = hatch.filter((c) => c.op === 'moveTo').map((c) => c.args), to = hatch.filter((c) => c.op === 'lineTo').map((c) => c.args);
  expect(from.length).toBeGreaterThan(5);
  from.forEach(([x, y], i) => {
    const [x1, y1] = to[i]!;
    expect(x1! - x!).toBeCloseTo(y! - y1!); // x + y stays: 45°, rising to the right
    if (i) expect(x! + y! - (from[i - 1]![0]! + from[i - 1]![1]!)).toBeCloseTo(6 * Math.SQRT2);
  });
  expect(r.calls.some((c) => c.op === 'fill' && c.fill.endsWith(',0.16)'))).toBe(false); // the hatch, not a flat fill
});

test.each([['dashed', [2, 4]], ['dotted', [1, 5]]] as const)('kit grid %s: four lines across the value axis, dash %j', (kind, dash) => {
  const r = styled();
  drawChart(r.ctx, line3, R, undefined, { chartGrid: kind });
  expect(r.dashes).toEqual([dash]);
  const lines = r.calls.slice(0, r.calls.findIndex((c) => c.op === 'stroke')).filter((c) => c.op === 'moveTo' || c.op === 'lineTo');
  expect(lines.map((c) => c.args)).toEqual([1, 2, 3, 4].flatMap((k) => [[R.x, R.y + R.h - (R.h * k) / 4], [R.x + R.w, R.y + R.h - (R.h * k) / 4]]));
  const h = styled();
  drawChart(h.ctx, chart({ horizontal: true }), R, undefined, { chartGrid: kind });
  expect(h.calls.find((c) => c.op === 'moveTo')!.args).toEqual([R.x + R.w / 4, R.y]); // bars along x: the grid stands
});

test('kit end mark: a dot on the last value of each series, past a trailing null, in the series colour', () => {
  const r = styled();
  drawChart(r.ctx, chart({ kind: 'line', variant: 'linear', labels: ['a', 'b', 'c'], series: [{ name: 's', values: [0, 4, null] }, { name: 't', values: [1, 1, 2] }] }), R, [0xffff0000, 0xff0000ff], { chartGrid: 'dotted' });
  const arcs = r.calls.filter((c) => c.op === 'arc');
  expect(arcs.map((c) => c.args.slice(0, 3))).toEqual([[R.x + (1.5 / 3) * R.w, R.y, 3.5], [R.x + (2.5 / 3) * R.w, R.y + R.h / 2, 3.5]]);
  expect(r.calls.filter((c) => c.op === 'fill').map((c) => c.fill)).toEqual(['rgba(255,0,0,1)', 'rgba(0,0,255,1)']);
});

test('morph keeps the kit style: grid, the fill under a line, the end mark', () => {
  const r = styled();
  drawChartMorph(r.ctx, line3, { ...line3, series: [{ name: 's', values: [4, 0, 2] }] }, 0.5, R, [0xff00ff00], { chartArea: 'gradient', chartGrid: 'dashed' });
  expect(r.dashes).toEqual([[2, 4]]);
  expect(r.stops[0]).toEqual([0, 'rgba(0,255,0,0.16)']);
  expect(r.calls.filter((c) => c.op === 'arc').map((c) => c.args.slice(0, 2))).toEqual([[R.x + (2.5 / 3) * R.w, R.y + R.h / 2]]);
});

test('morph of horizontal bars (no canMorph) draws the target as drawChart does: the grid stands, the bars lie', () => {
  const to = chart({ horizontal: true, series: [{ name: 's', values: [2, 1] }] });
  const m = styled();
  drawChartMorph(m.ctx, chart({ horizontal: true }), to, 0.5, R, undefined, { chartGrid: 'dashed' });
  const d = styled();
  drawChart(d.ctx, to, R, undefined, { chartGrid: 'dashed' });
  expect(m.calls).toEqual(d.calls);
  expect(m.calls.find((c) => c.op === 'moveTo')!.args).toEqual([R.x + R.w / 4, R.y]);
});

test('loadKit reads chartArea and chartGrid from Tokens, drops a value it does not know; the host draws by them', async () => {
  const f = fakeRive();
  const metrics = { unitsPerEm: 1000, advances: {}, fallback: 500, styles: {} };
  const kit = await loadKit(f.rive, { riv: f.riv({ name: 'b', artboards: ['Fallback'], tokens: { chartArea: 'hatch', chartGrid: 'dotted' } }), metrics });
  expect([kit.kit.tokens.chartArea, kit.kit.tokens.chartGrid]).toEqual(['hatch', 'dotted']);
  const odd = await loadKit(f.rive, { riv: f.riv({ name: 'b', artboards: ['Fallback'], tokens: { chartArea: 'stripes', chartGrid: 'solid' } as object }), metrics });
  expect([odd.kit.tokens.chartArea, odd.kit.tokens.chartGrid]).toEqual([undefined, undefined]);
  const r = styled();
  const layer = { width: 0, height: 0, style: {}, getContext: () => r.ctx } as unknown as HTMLCanvasElement;
  const host = createHost(f.canvas as unknown as HTMLCanvasElement, { rive: f.rive, kit, dpr: 1, chartLayer: layer });
  host.setScene(sceneWith([{ ...plot, chart: line3 }]));
  host.frame(0);
  expect(r.dashes).toEqual([[1, 5]]);
  expect(r.calls.some((c) => c.op === 'clip')).toBe(true); // the hatch
});

async function staggered(reducedMotion: boolean) {
  const r = recorder();
  const f = fakeRive();
  const kit = await loadKit(f.rive, { riv: f.riv({ name: 'base', artboards: ['Fallback', 'Button'], tokens: { enterStagger: 100 } }), metrics: { unitsPerEm: 1000, advances: {}, fallback: 500, styles: {} } });
  const layer = { width: 0, height: 0, style: {}, getContext: () => r.ctx } as unknown as HTMLCanvasElement;
  const host = createHost(f.canvas as unknown as HTMLCanvasElement, { rive: f.rive, kit, dpr: 1, chartLayer: layer, reducedMotion });
  host.setScene(sceneWith([node('b', 'Button', { x: 150, y: 0, w: 20, h: 20 }), plot])); // the Chart is the 2nd new node: enterAt 100 ms
  return { host, bars: () => bars(r.calls).length };
}

test('host: a Chart waits for its enter stagger step like an instance; with reducedMotion it is drawn at once', async () => {
  const s = await staggered(false);
  s.host.frame(0);
  s.host.frame(0.05);
  expect(s.bars()).toBe(0);
  s.host.frame(0.06);
  expect(s.bars()).toBe(2);
  const r = await staggered(true);
  r.host.frame(0);
  expect(r.bars()).toBe(2);
});

async function morphHost(reducedMotion: boolean, tokens: Record<string, number> = {}) {
  const r = recorder();
  const f = fakeRive();
  const kit = await loadKit(f.rive, { riv: f.riv({ name: 'base', artboards: ['Fallback'], tokens }), metrics: { unitsPerEm: 1000, advances: {}, fallback: 500, styles: {} } });
  const layer = { width: 0, height: 0, style: {}, getContext: () => r.ctx } as unknown as HTMLCanvasElement;
  const host = createHost(f.canvas as unknown as HTMLCanvasElement, { rive: f.rive, kit, dpr: 1, chartLayer: layer, reducedMotion });
  const data = { labels: ['a', 'b', 'c'], series: [{ name: 's', values: [1, 3, 2] }] };
  host.setScene(sceneWith([node('c', 'Chart', R, { chart: { kind: 'bar', variant: 'grouped', ...data } })]));
  host.frame(1);
  const patch = () => host.setScene(sceneWith([node('c', 'Chart', R, { chart: { kind: 'line', variant: 'natural', ...data } })]));
  const frame = (dt: number) => { r.calls.length = 0; host.frame(dt); return r.calls; };
  return { host, patch, frame };
}

test('host: bar → line on the same key morphs through in-between frames and ends as the line within 450 ms, same instance', async () => {
  const { host, patch, frame } = await morphHost(false);
  const created = host.stats().created;
  patch();
  const mid = frame(0.05);
  expect(bars(mid).length).toBeGreaterThan(0); // bodies still there, narrowing
  expect(mid.some((c) => c.op === 'stroke')).toBe(true); // line already fading in
  const widths = bars(mid).map((c) => c.args[2]!);
  expect(Math.max(...widths)).toBeLessThan(R.w / 3 * 0.7); // narrower than a full bar
  let last = mid;
  for (let t = 0.05; t < 0.5; t += 0.05) last = frame(0.05);
  expect(bars(last)).toHaveLength(0);
  expect(last.filter((c) => c.op === 'stroke')).toHaveLength(1);
  expect(host.stats().created).toBe(created);
});

test('host: reducedMotion shows the final line at once', async () => {
  const { patch, frame } = await morphHost(true);
  patch();
  const first = frame(0.016);
  expect(bars(first)).toHaveLength(0);
  expect(first.some((c) => c.op === 'stroke')).toBe(true);
});

test('host: new data of the same kind moves by the spring, not by a jump', async () => {
  const { host, frame } = await morphHost(false);
  host.setScene(sceneWith([node('c', 'Chart', R, { chart: { kind: 'bar', variant: 'grouped', labels: ['a', 'b', 'c'], series: [{ name: 's', values: [3, 1, 2] }] } })]));
  const mid = bars(frame(0.03)).map((c) => c.args[3]!);
  const end = bars((frame(0.5), frame(0.5))).map((c) => c.args[3]!);
  expect(mid).not.toEqual(end);
  expect(end[0]).toBeCloseTo(R.h); // 3 of max 3
});

test('host: the morph is cut off at 450 ms even when the spring is slow', async () => {
  const { patch, frame } = await morphHost(false, { springStiffness: 5, springDamping: 4 });
  patch();
  let last = frame(0.05);
  for (let t = 0.05; t < 0.46; t += 0.05) last = frame(0.05);
  expect(bars(last)).toHaveLength(0);
  expect(last.filter((c) => c.op === 'stroke')).toHaveLength(1);
});

test('host: a patch the morph cannot follow drops the running morph instead of throwing', async () => {
  const { host, patch, frame } = await morphHost(false);
  patch();
  frame(0.05);
  const one = { labels: ['a', 'b', 'c'], series: [{ name: 's', values: [1, 3, 2] }] };
  const two = { labels: ['a', 'b', 'c'], series: [{ name: 's', values: [1, 3, 2] }, { name: 't', values: [2, 1, 3] }] };
  host.setScene(sceneWith([node('c', 'Chart', R, { chart: { kind: 'bar', variant: 'grouped', ...two } })]));
  frame(0.05);
  host.setScene(sceneWith([node('c', 'Chart', R, { chart: { kind: 'line', variant: 'natural', ...two } })]));
  frame(0.05);
  host.setScene(sceneWith([node('c', 'Chart', R, { chart: { kind: 'line', variant: 'natural', ...one } })]));
  expect(() => frame(0.05)).not.toThrow();
});

test('host: a morph started off screen ages there, so it is over when scrolled into view', async () => {
  const { host, patch, frame } = await morphHost(false);
  host.setScene(sceneWith([node('c', 'Chart', { ...R, y: 5000 }, { chart: { kind: 'bar', variant: 'grouped', labels: ['a', 'b', 'c'], series: [{ name: 's', values: [1, 3, 2] }] } })]));
  for (let k = 0; k < 40; k++) host.frame(0.05);
  host.setScene(sceneWith([node('c', 'Chart', { ...R, y: 5000 }, { chart: { kind: 'line', variant: 'natural', labels: ['a', 'b', 'c'], series: [{ name: 's', values: [1, 3, 2] }] } })]));
  for (let k = 0; k < 20; k++) host.frame(0.05);
  host.setScene(sceneWith([node('c', 'Chart', R, { chart: { kind: 'line', variant: 'natural', labels: ['a', 'b', 'c'], series: [{ name: 's', values: [1, 3, 2] }] } })]));
  void patch;
  let done = frame(0.05);
  for (let k = 0; k < 100 && !done.some((c) => c.op === 'stroke' || c.op === 'fillRect'); k++) done = frame(0.016); // until it is on screen
  expect(done.some((c) => c.op === 'stroke')).toBe(true);
  expect(bars(done)).toHaveLength(0);
});
