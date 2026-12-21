// Live chart (b49.177): the kit's line width and phosphor glow, the pulse that runs a line every 3 s and the last point's
// answer, the visor under the pointer; the host's own rAF clock for it. On a recording 2D context.
import { afterEach, expect, test, vi } from 'vitest';
import type { ChartPayload, KitTokens, Scene } from '../../src/contracts';
import { createHost, drawChart, loadKit } from '../../src/modules/web';
import { fakeRive } from './fake-rive';
import { recorder } from './recorder';

const R = { x: 10, y: 20, w: 100, h: 50 };
// three points at x = 10 + 100·(i + 0.5)/3; values 0, 4, 2 of 0…4: y = 70, 20, 45
const line3: ChartPayload = { kind: 'line', variant: 'linear', labels: ['a', 'b', 'c'], series: [{ name: 's', values: [0, 4, 2] }] };
const X = [0, 1, 2].map((i) => R.x + ((i + 0.5) / 3) * R.w); // as the chart computes it: exact compares below
const END = [X[2]!, 45] as const;
const SPAN = X[2]! - X[0]!;
const style = { blueprint: { chartArea: 'hatch' }, atelier: { chartArea: 'gradient' }, hardware: { chartArea: 'gradient', chartGlow: 4 } } satisfies Record<string, Partial<KitTokens>>;

/** Recorded calls plus the gradients made, with their arguments. */
function live(chart: ChartPayload, s: Partial<KitTokens>, l: Parameters<typeof drawChart>[5]) {
  const r = recorder(), radial: number[][] = [];
  Object.assign(r.ctx, { createRadialGradient: (...a: number[]) => (radial.push(a), { addColorStop() {} }) });
  drawChart(r.ctx, chart, R, [0xff00ff00], s, l);
  return { calls: r.calls, radial };
}
const pulseClip = (calls: ReturnType<typeof live>['calls']) => calls.filter((c) => c.op === 'rect' && c.args[1] === R.y - R.h).map((c) => c.args);
// the pulse: 1 s of rest, then its head runs 0…1.16 of the line's x span in 1.1 s; the head is on the last point at 1.1/1.16 s
const LANDED = 1 + 1.1 / 1.16;

test('kit line: chartLine is the width; chartGlow puts a haze (2×) and a glow (0.9×) under the line, fainter, no blur', () => {
  const widths = (s: Partial<KitTokens>) => {
    const r = recorder(), out: [number, string][] = [];
    Object.assign(r.ctx, { stroke: () => void out.push([(r.ctx as { lineWidth: number }).lineWidth, String(r.ctx.strokeStyle)]), set shadowBlur(_: number) { throw new Error('no blur'); } });
    drawChart(r.ctx, line3, R, [0xff00ff00], s);
    return out;
  };
  expect(widths({})).toEqual([[2, 'rgba(0,255,0,1)']]);
  expect(widths({ chartLine: 1.75 })).toEqual([[1.75, 'rgba(0,255,0,1)']]);
  expect(widths({ chartLine: 1.6, chartGlow: 4 })).toEqual([[8, 'rgba(0,255,0,0.1)'], [3.6, 'rgba(0,255,0,0.26)'], [1.6, 'rgba(0,255,0,1)']]);
});

test('loadKit reads chartLine and chartGlow from Tokens; zero or absent is not the kit\'s', async () => {
  const f = fakeRive();
  const metrics = { unitsPerEm: 1000, advances: {}, fallback: 500, styles: {} };
  const kit = await loadKit(f.rive, { riv: f.riv({ name: 'b', artboards: ['Fallback'], tokens: { chartLine: 1.6, chartGlow: 4 } }), metrics });
  expect([kit.kit.tokens.chartLine, kit.kit.tokens.chartGlow]).toEqual([1.6, 4]);
  const user = await loadKit(f.rive, { riv: f.riv({ name: 'b', artboards: ['Fallback'], tokens: { chartLine: 1.5 } }), metrics },
    { riv: f.riv({ name: 'u', artboards: ['Fallback'], tokens: { chartLine: 1.75, chartGlow: 0 } }), metrics });
  expect([user.kit.tokens.chartLine, user.kit.tokens.chartGlow]).toEqual([1.75, undefined]);
});

test('pulse: rests the first second of each 3 s, then a bright segment 0.16 of the span long runs the line left to right', () => {
  for (const t of [0, 0.99, 3.5]) expect(pulseClip(live(line3, {}, { t }).calls), `t ${t}`).toEqual([]);
  for (const [t, head] of [[1.55, 0.58], [4.55, 0.58], [1 + 0.25 * 1.1, 0.29]] as const) {
    const q = X[0]! + SPAN * head;
    const [clip] = pulseClip(live(line3, {}, { t }).calls);
    expect(clip![0], `t ${t}`).toBeCloseTo(q - 0.16 * SPAN);
    expect(clip![2]).toBeCloseTo(0.16 * SPAN);
  }
  const { calls } = live(line3, {}, { t: 1.55 });
  const seg = calls.slice(calls.findIndex((c) => c.op === 'clip'));
  expect(seg.find((c) => c.op === 'stroke')!.stroke).toBe('createLinearGradient'); // fading to the head, over the whole line
  expect(seg.filter((c) => c.op === 'lineTo').map((c) => c.args)).toEqual([[X[1], 20], [X[2], 45]]);
  expect(pulseClip(live(line3, {}, {}).calls)).toEqual([]); // no clock (reduced motion): no pulse
});

test('answer on the last point, the kit\'s way: Blueprint two locator rings, Atelier a ring and a twitch, Hardware a flash', () => {
  const t = LANDED + 0.45; // half of the 0.9 s answer
  const rings = (calls: ReturnType<typeof live>['calls']) => calls.filter((c) => c.op === 'arc' && c.args[0] === END[0] && c.args[1] === END[1]).map((c) => +c.args[2]!.toFixed(2));
  expect(rings(live(line3, style.blueprint, { t }).calls)).toEqual([3.5, 12.5, 8.64]); // the end mark, then rings at 0.5 and (0.5 − 0.3)/0.7
  expect(rings(live(line3, style.atelier, { t }).calls)).toEqual([3.5, 12.5, 5.25]); // a ring, the dot 1.5× at the peak
  const flash = live(line3, style.hardware, { t });
  const close = (got: number[] | undefined, want: number[]) => expect(got?.map((v) => +v.toFixed(6))).toEqual(want.map((v) => +v.toFixed(6)));
  expect(flash.radial).toHaveLength(1);
  close(flash.radial[0], [...END, 0, ...END, 18]); // a spot of 10 + 16 × 0.5
  close(flash.calls.find((c) => c.op === 'fillRect')?.args, [END[0] - 18, END[1] - 18, 36, 36]);
  for (const s of Object.values(style)) {
    const before = live(line3, s, { t: LANDED - 0.05 });
    expect(rings(before.calls).length + before.radial.length).toBe(1); // only the end mark before the head is there
    const after = live(line3, s, { t: LANDED + 0.95 });
    expect(rings(after.calls).length + after.radial.length).toBe(1);
  }
});

test('visor: the point nearest the pointer by x, then y; its value in a label, placed the kit\'s way', () => {
  const at = (s: Partial<KitTokens>, hover: { x: number; y: number }, chart = line3) => live(chart, s, { hover }).calls;
  const label = (calls: ReturnType<typeof at>) => ({ text: calls.find((c) => c.op === 'fillText')?.text, box: calls.find((c) => c.op === 'fillRect')?.args });
  const lines = (calls: ReturnType<typeof at>) => calls.filter((c) => c.op === 'moveTo' || c.op === 'lineTo').map((c) => c.args);
  // the middle point (value 4 at the top edge): the label cannot go over it, so it goes under it
  expect(label(at({}, { x: 55, y: 60 }))).toEqual({ text: '4', box: [X[1]! - 6.5, 20 + 3.5 + 6, 13, 16] });
  expect(lines(at({}, { x: 55, y: 60 }))).toContainEqual([X[1], R.y + R.h]); // the hairline down the plot
  expect(label(at(style.blueprint, { x: 90, y: 30 }))).toEqual({ text: '2', box: [R.x, 45 - 8, 13, 16] }); // at the value axis
  expect(lines(at(style.blueprint, { x: 90, y: 30 }))).toContainEqual([R.x + R.w, 45]); // the crosshair across
  expect(label(at(style.hardware, { x: 30, y: 30 }))).toEqual({ text: '0', box: [X[0]! - 6.5, R.y, 13, 16] }); // the flag on top
  const two = { ...line3, series: [...line3.series, { name: 't', values: [1, 3, 1] }] };
  expect(label(at({}, { x: 55, y: 30 }, two)).text).toBe('3'); // same x: the nearer y
  expect(label(at({}, { x: 55, y: 75 })).text).toBeUndefined(); // off the plot
  expect(label(at({}, { x: 5, y: 40 })).text).toBeUndefined();
});

afterEach(() => { vi.unstubAllGlobals(); });

/** A host with a line chart and an rAF the test runs. */
async function liveHost(over: { reducedMotion?: boolean } = {}) {
  const f = fakeRive();
  const metrics = { unitsPerEm: 1000, advances: {}, fallback: 500, styles: {} };
  const kit = await loadKit(f.rive, { riv: f.riv({ name: 'base', artboards: ['Fallback'] }), metrics });
  const queue: FrameRequestCallback[] = [], cancelled: number[] = [];
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => queue.push(cb));
  vi.stubGlobal('cancelAnimationFrame', (id: number) => void cancelled.push(id));
  const canvas = f.canvas as unknown as HTMLCanvasElement;
  const r = recorder();
  const layer = { width: 0, height: 0, style: {}, getContext: () => r.ctx } as unknown as HTMLCanvasElement;
  const host = createHost(canvas, { rive: f.rive, kit, dpr: 1, chartLayer: layer, ...over });
  const scene = (chart: ChartPayload): Scene => ({ width: 200, height: 100, nodes: [{ key: 'c', primitive: 'Chart', rect: R, z: 0, props: {}, chart }] });
  host.setScene(scene(line3));
  /** Runs the queued live frames at `ms`. */
  const tick = (ms: number) => { for (const cb of queue.splice(0)) cb(ms); };
  const paint = () => { r.calls.length = 0; host.frame(0); return r.calls; };
  return { host, canvas, queue, cancelled, tick, paint, scene };
}

test('host: the pulse runs on the layer\'s own rAF clock, not the host\'s frames; stats do not move with it', async () => {
  const { host, queue, tick, paint } = await liveHost();
  expect(pulseClip(paint())).toEqual([]);
  expect(queue).toHaveLength(1); // a line is drawn: the clock asks for a frame
  const stats = host.stats();
  for (let ms = 0; ms <= 1550; ms += 50) tick(ms);
  const [clip] = pulseClip(paint()); // host.frame(0): the host clock stands, the pulse is where the live clock says
  expect(clip![0]).toBeCloseTo(X[0]! + SPAN * (0.58 - 0.16));
  expect(host.stats()).toEqual(stats);
  tick(11_550); // 10 s without frames (a hidden tab): on by one frame of at most 0.1 s, not a jump
  expect(pulseClip(paint())[0]![0]).toBeCloseTo(X[0]! + SPAN * ((0.65 / 1.1) * 1.16 - 0.16));
});

test('host: the clock stops when nothing is live (a bar chart, reducedMotion) and on destroy', async () => {
  const { host, queue, tick, paint, scene, cancelled } = await liveHost();
  paint();
  tick(0);
  expect(queue).toHaveLength(1);
  host.setScene(scene({ ...line3, kind: 'bar' }));
  for (let k = 0; k < 40; k++) host.frame(0.05); // the morph to bars is over
  tick(16);
  expect(queue).toHaveLength(0);
  host.setScene(scene(line3));
  for (let k = 0; k < 40; k++) host.frame(0.05);
  expect(queue).toHaveLength(1); // a line again: the clock runs again
  host.destroy();
  expect(cancelled).toEqual([1]);

  const reduced = await liveHost({ reducedMotion: true });
  reduced.paint();
  expect(reduced.queue).toHaveLength(0);
});

test('host: the pointer over the chart gets the visor on the nearest point (also with reduced motion); leaving takes it away', async () => {
  const { canvas, paint } = await liveHost({ reducedMotion: true });
  const move = (type: string, x: number, y: number) => canvas.dispatchEvent(Object.assign(new Event(type), { clientX: 100 + x, clientY: 50 + y })); // the canvas sits at (100, 50)
  move('pointermove', 90, 40);
  expect(paint().find((c) => c.op === 'fillText')?.text).toBe('2');
  move('pointerleave', 90, 40);
  expect(paint().some((c) => c.op === 'fillText')).toBe(false);
});
