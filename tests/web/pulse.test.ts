// Impulses (ADR-0021 п.5): what the host sends on a press, a value change and a stream chunk — the wave on the backdrop
// and the trigger `pulse` of the Surfaces it reaches, later by distance. Pixels of the wave: e2e (lead's).
import { expect, test } from 'vitest';
import type { HostEvent, KitTokens, Scene, SceneNode } from '../../src/contracts';
import { createHost, loadKit, type HostOptions } from '../../src/modules/web';
import { cardSpeed, drawWaves, reachIn, waveLife, type Wave } from '../../src/modules/web/host/pulse';
import { fakeRive } from './fake-rive';
import { recorder } from './recorder';

const metrics = { unitsPerEm: 1000, advances: {}, fallback: 500, styles: {} };
const BG = 0xff0b2f55, INK = 0xfff1f4ee, ACCENT = 0xffff5a1f;
const page = (backdrop: KitTokens['backdrop']): KitTokens =>
  ({ space: 8, radius: 4, textScale: 1, springStiffness: 200, springDamping: 20, enterStagger: 0, bg: BG, backdropInk: INK, backdrop, chart: [ACCENT] });
const node = (key: string, primitive: SceneNode['primitive'], rect: SceneNode['rect'], over: Partial<SceneNode> = {}): SceneNode =>
  ({ key, primitive, rect, z: 0, props: { label: key }, ...over });
const ptr = (type: string, x: number, y: number) =>
  Object.assign(new Event(type, { cancelable: true }), { clientX: 100 + x, clientY: 50 + y, pointerId: 1, button: 0 });

test('reachIn: from the point to the nearest point of the rect at the kit speed; 0 inside', () => {
  const r = { x: 100, y: 100, w: 50, h: 20 };
  expect(reachIn({ x: 120, y: 110 }, r, 1100)).toBe(0);
  expect(reachIn({ x: 120, y: 10 }, r, 900)).toBeCloseTo(90 / 900);
  expect(reachIn({ x: 0, y: 0 }, r, 1100)).toBeCloseTo(Math.hypot(100, 100) / 1100);
  expect(reachIn({ x: 450, y: 130 }, r, 1100)).toBeCloseTo(300 / 1100);
  expect([cardSpeed(page('grid')), cardSpeed(page('dots')), cardSpeed(page('metal'))]).toEqual([900, 1100, 1100]);
});

async function setup(opts: Partial<HostOptions> = {}, tokens: Partial<KitTokens> = page('dots')) {
  const f = fakeRive();
  const kit = await loadKit(f.rive, { riv: f.riv({ name: 'b', artboards: ['Button', 'Slider', 'Surface', 'Number'], sm: 'listeners', pulse: true, tokens }), metrics });
  const events: HostEvent[] = [];
  const core = { dispatch: (e: HostEvent) => events.push(e), focusedKey: () => null };
  const r = recorder();
  const layer = { width: 0, height: 0, style: {}, getContext: () => r.ctx } as unknown as HTMLCanvasElement;
  const host = createHost(f.canvas as unknown as HTMLCanvasElement, { rive: f.rive, kit, dpr: 1, height: 400, core, backdropLayer: layer, ...opts });
  const pulses = () => f.fired.filter((s) => s.startsWith('pulse ')).map((s) => s.slice(6));
  const press = (x: number, y: number, up = x) => {
    f.canvas.dispatchEvent(ptr('pointerdown', x, y));
    f.canvas.dispatchEvent(ptr('pointermove', up, y));
    f.canvas.dispatchEvent(ptr('pointerup', up, y));
  };
  return { ...f, host, events, pulses, press, paints: () => r.calls.filter((c) => c.op === 'clearRect').length };
}

// A button in card `own`; `near` 180 px below the button's centre, `far` 620 px below it.
const cards: Scene = { width: 300, height: 800, nodes: [
  node('own', 'Surface', { x: 0, y: 0, w: 100, h: 100 }),
  node('near', 'Surface', { x: 0, y: 210, w: 100, h: 50 }),
  node('far', 'Surface', { x: 0, y: 650, w: 100, h: 50 }),
  node('b', 'Button', { x: 20, y: 20, w: 40, h: 20 }, { role: 'button' }),
  node('s', 'Slider', { x: 150, y: 20, w: 100, h: 20 }, { role: 'slider', props: { label: 's', value: 0 } }),
] };

test('a click: its card answers at once, the others when the wave reaches them, by distance', async () => {
  const { host, pulses, press, events } = await setup();
  host.setScene(cards);
  host.frame(0);
  press(40, 30);
  expect(events.some((e) => e.type === 'click')).toBe(true);
  host.frame(0);
  expect(pulses()).toEqual(['own']);
  host.frame(0.16); // 180 px at 1100 px/s = 0.164 s
  expect(pulses()).toEqual(['own']);
  host.frame(0.01);
  expect(pulses()).toEqual(['own', 'near']);
  host.frame(0.38); // 620 px: 0.564 s
  expect(pulses()).toEqual(['own', 'near']);
  host.frame(0.02);
  expect(pulses()).toEqual(['own', 'near', 'far']);
  host.frame(1);
  expect(pulses()).toHaveLength(3);
});

test('a slider step is too weak for the cards; letting it go is not', async () => {
  const { host, pulses, press } = await setup();
  host.setScene(cards);
  host.frame(0);
  press(160, 30, 230); // a drag to 0.8
  host.frame(0);
  expect(pulses()).toEqual([]); // the slider stands in no card; its steps (0.14) only run over the backdrop
  host.frame(0.5);
  expect(pulses()).toEqual(['own', 'near']); // the release (0.4) at the thumb, x 230: 130 px to `own`, 180 px to `near`
});

test('a press on the empty backdrop and a stream chunk are quiet: the backdrop only', async () => {
  const { host, pulses, press, paints } = await setup();
  host.setScene(cards);
  host.frame(0);
  host.frame(0);
  const idle = paints();
  press(280, 380);
  host.frame(0.1);
  host.frame(0.1);
  expect(paints()).toBe(idle + 2); // the ring is painted every frame it lives
  const chunk = (text: string): Scene => ({ ...cards, stream: { phase: 'streaming' }, nodes: [...cards.nodes, node('t', 'Surface', { x: 0, y: 300, w: 100, h: 20 }, { props: { label: text } })] });
  host.setScene(chunk('a'));
  host.setScene(chunk('a b'));
  host.frame(2);
  expect(pulses()).toEqual([]);
});

test('a Number that changes: a data impulse by how much; its card answers from 1 %', async () => {
  const { host, pulses } = await setup();
  const scene = (value: number): Scene => ({ ...cards, nodes: [...cards.nodes.slice(0, 3), node('n', 'Number', { x: 10, y: 10, w: 50, h: 20 }, { props: { value } })] });
  host.setScene(scene(100));
  host.frame(0);
  host.setScene(scene(100.5)); // 0.5 %: power 0.145, no card
  host.frame(2);
  expect(pulses()).toEqual([]);
  host.setScene(scene(110)); // 9.5 %: 0.6, its card and the others
  host.frame(2);
  expect(pulses()).toEqual(['own', 'near', 'far']);
});

test('reduced motion: no impulse — no wave, no pulse', async () => {
  const { host, pulses, press, paints } = await setup({ reducedMotion: true });
  host.setScene(cards);
  host.frame(0);
  const idle = paints();
  press(40, 30);
  press(280, 380);
  host.frame(0.1);
  host.frame(1);
  expect(pulses()).toEqual([]);
  expect(paints()).toBe(idle);
});

test('the backdrop: painted with the wave every frame while it lives, then once clean and idle again', async () => {
  const { host, press, paints } = await setup({}, page('metal'));
  host.setScene(cards);
  host.frame(0);
  const idle = paints();
  press(40, 30);
  for (let i = 0; i < 4; i++) host.frame(0.25);
  expect(paints()).toBe(idle + 4);
  for (let i = 0; i < 4; i++) host.frame(0.25); // 1.5 s life: one more frame with it (1.25 s), one clean, then idle
  expect(paints()).toBe(idle + 6);
});

test('drawWaves: the field ring, the grid front, the surge along the traces; ui in ink, data in accent; none past its life', () => {
  const wave = (kind: Wave['kind']): Wave => ({ x: 100, y: 60, power: 0.5, kind, t: 0 });
  const draw = (pattern: KitTokens['backdrop'], w: Wave, now = 0.2, modules = [{ x: 20, y: 30, w: 50, h: 20 }]) => {
    const r = recorder();
    drawWaves(r.ctx, page(pattern), { w: 300, h: 200, top: 10 }, [w], now, modules);
    return r.calls;
  };
  const dots = draw('dots', wave('ui')).filter((c) => c.op === 'fillRect');
  expect(dots.length).toBeGreaterThan(10);
  expect(dots.every((c) => c.fill?.startsWith('rgba(241,244,238,'))).toBe(true);
  expect(draw('dots', wave('data')).filter((c) => c.op === 'fillRect').every((c) => c.fill?.startsWith('rgba(255,90,31,'))).toBe(true);
  const grid = draw('grid', wave('stream'));
  expect(grid.filter((c) => c.op === 'rect').length).toBeGreaterThan(10);
  expect(grid.find((c) => c.op === 'arc')!.args.slice(0, 3)).toEqual([100, 50, 14 + 900 * 0.2]); // scrolled by 10
  expect(draw('metal', wave('ui')).filter((c) => c.op === 'stroke')).toHaveLength(2);
  expect(draw('metal', wave('ui'), 0.2, []).filter((c) => c.op === 'stroke')).toHaveLength(0);
  for (const p of ['dots', 'grid', 'metal'] as const) expect(draw(p, wave('ui'), waveLife(p, 0.5)).filter((c) => /fillRect|rect|stroke/.test(c.op))).toEqual([]);
});
