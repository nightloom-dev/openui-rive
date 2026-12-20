// Host logic on a stand-in Rive runtime: time only through host.frame(dt), no rAF. Pixels are checked in e2e
// (e2e/ac-9.spec.ts, e2e/ac-19.spec.ts); here — what the host asks the runtime to do. The kit is loaded by the real
// `loadKit` from stand-in files.
import { expect, test, vi } from 'vitest';
import type { HostEvent, KitTokens, Scene, SceneNode } from '../../src/contracts';
import { createHost, loadKit, type HostOptions } from '../../src/modules/web';
import { fakeRive, type FakeFile } from './fake-rive';

const metrics = { unitsPerEm: 1000, advances: { '-': 250, '>': 750, '+': 500 }, fallback: 500, styles: {} };

const node = (key: string, rect: SceneNode['rect'], over: Partial<SceneNode> = {}): SceneNode =>
  ({ key, primitive: 'Button', rect, z: 0, props: { label: key }, ...over });

async function setup(opts: Partial<HostOptions> = {}, base: FakeFile = { name: 'base', artboards: ['Button'] }, active?: FakeFile) {
  const f = fakeRive();
  const kit = await loadKit(f.rive, { riv: f.riv(base), metrics }, active && { riv: f.riv(active) });
  const host = createHost(f.canvas as unknown as HTMLCanvasElement, { rive: f.rive, kit, dpr: 1, ...opts });
  return { ...f, host };
}

test('artboards come from the kit loader: active, then base, then Fallback; a node nothing resolves is skipped', async () => {
  const scene: Scene = {
    width: 100, height: 100,
    nodes: (['Button', 'Text', 'Tag', 'Bar'] as const).map((primitive, i) => node(primitive, { x: 0, y: i * 20, w: 10, h: 10 }, { primitive })),
  };
  const { host, draws } = await setup({}, { name: 'base', artboards: ['Button', 'Text', 'Fallback'] }, { name: 'user', artboards: ['Button', 'Bar'] });
  host.setScene(scene);
  host.frame(0);
  expect(draws.map((d) => [d.label, d.from])).toEqual([['Button', 'user/Button'], ['Text', 'base/Text'], ['Tag', 'base/Fallback'], ['Bar', 'user/Bar']]);
  const bare = await setup({}, { name: 'base', artboards: ['Button'] });
  bare.host.setScene(scene);
  bare.host.frame(0);
  expect(bare.draws.map((d) => d.from)).toEqual(['base/Button']);
  expect(bare.host.stats()).toMatchObject({ instances: 1, created: 1, drawn: 1 });
});

test('a string prop reaches the kit as its font can draw it: symbols the metrics do not list are replaced', async () => {
  const { host, draws } = await setup();
  host.setScene({ width: 100, height: 100, nodes: [node('a', { x: 0, y: 0, w: 10, h: 10 }, { props: { label: 'Growth (Oct → Dec) ✔\uFE0F −4%' } })] });
  host.frame(0);
  expect(draws.map((d) => d.label)).toEqual(['Growth (Oct -> Dec) + -4%']);
});

test('Input.caretX: the host measures the text before the caret as the kit draws it, spaces included; a kit without the prop is left alone', async () => {
  // 10 px label style (Input has no style of its own here): a character is 5 px, a space 2.5, "->" 2.5 + 7.5.
  const metrics = { unitsPerEm: 1000, advances: { ' ': 250, '-': 250, '>': 750 }, fallback: 500, styles: { label: { size: 10, lineHeight: 12, firstLine: 12 } } };
  const scene = (text: string, caret: number): Scene =>
    ({ width: 200, height: 40, nodes: [node('in', { x: 0, y: 0, w: 200, h: 40 }, { primitive: 'Input', props: { text, caret } })] });
  const at = async (numbers: string[]) => {
    const f = fakeRive();
    const kit = await loadKit(f.rive, { riv: f.riv({ name: 'base', artboards: ['Input'], numbers }), metrics });
    const host = createHost(f.canvas as unknown as HTMLCanvasElement, { rive: f.rive, kit, dpr: 1 });
    return (text: string, caret: number) => { host.setScene(scene(text, caret)); host.frame(0); return f.draws.at(-1)!.numbers; };
  };
  const x = await at(['caretX']);
  expect(x('Wide iii', 4)).toEqual({ caretX: 20 });
  expect(x('Wide iii', 5)).toEqual({ caretX: 22.5 }); // only the caret changed; the space counts
  expect(x('ab  ', 4)).toEqual({ caretX: 15 }); // trailing spaces too
  expect(x('one\ntwo', 5)).toEqual({ caretX: 5 }); // from the start of the caret's line
  expect(x('a → b', 3)).toEqual({ caretX: 17.5 }); // "a ->": the string the kit draws (glyphs.ts)
  expect(x('abc', 99)).toEqual({ caretX: 15 });
  expect(x('abcd', 99)).toEqual({ caretX: 20 }); // only the text changed
  expect(x('abcd', -3)).toEqual({ caretX: 0 }); // not a slice from the end
  expect((await at([]))('abc', 2)).toEqual({});
});

test('kit without enter/exit triggers: a removed node is destroyed at once, not after exitMs', async () => {
  for (const triggers of [true, false]) {
    const { host, deleted } = await setup({}, { name: 'base', artboards: ['Button'], triggers });
    host.setScene({ width: 100, height: 100, nodes: [node('a', { x: 0, y: 0, w: 10, h: 10 }), node('b', { x: 0, y: 20, w: 10, h: 10 })] });
    host.frame(0); // drawn: `a` has entered
    const before = deleted();
    host.setScene({ width: 100, height: 100, nodes: [node('b', { x: 0, y: 20, w: 10, h: 10 })] });
    expect(host.stats().exiting).toBe(triggers ? 1 : 0);
    expect(deleted() - before).toBe(triggers ? 0 : 1);
    host.frame(0.31);
    expect(host.stats()).toMatchObject({ instances: 1, exiting: 0 });
    expect(deleted() - before).toBe(1);
  }
});

test('rect spring with the kit tokens, time only through frame(dt); artboard sized to the snapped rect', async () => {
  const at = async (tokens: Partial<KitTokens>) => {
    const { host, draws } = await setup({ dpr: 1.5 }, { name: 'base', artboards: ['Button'], tokens });
    host.setScene({ width: 400, height: 100, nodes: [node('a', { x: 10.3, y: 0, w: 20.1, h: 10 })] });
    host.frame(1 / 60);
    const first = { ...draws[0]! };
    host.setScene({ width: 400, height: 100, nodes: [node('a', { x: 210.3, y: 0, w: 20.1, h: 10 })] });
    const path: number[] = [];
    for (let i = 0; i < 120; i++) {
      host.frame(1 / 60);
      path.push(draws[0]!.tx);
    }
    return { first, path, last: draws[0]! };
  };
  const kit = await at({ springStiffness: 170, springDamping: 26 });
  // enters at its rect, no glide; both edges snapped: x0 = round(15.45) = 15, x1 = round(45.6) = 46
  expect(kit.first).toMatchObject({ tx: 15, w: Math.fround(31 / 1.5) });
  expect(kit.path[0]).toBeGreaterThan(15);
  expect(kit.path[0]).toBeLessThan(15 + 30); // glides, does not jump the 300 device px
  expect(kit.path.every(Number.isInteger)).toBe(true);
  expect(kit.last).toMatchObject({ tx: 315, w: Math.fround(31 / 1.5) });
  const stiff = await at({ springStiffness: 600, springDamping: 49 }); // read from the kit's Tokens by loadKit
  expect(stiff.path[5]).toBeGreaterThan(kit.path[5]! + 20);
});

test('a text-only artboard is wider than its rect: neither snapping nor the 0.01 rounding of the rect may wrap the last character', async () => {
  // dpr 1, x 0.6: the edges snap to 1 and 23, a device px rect 22 wide for a rect of 22.476 (the caption "Nov").
  const at = { x: 0.6, y: 0, w: 22.476, h: 16 };
  const { host, draws } = await setup({}, { name: 'base', artboards: ['Text', 'Number', 'Button', 'Bar'] });
  host.setScene({ width: 100, height: 100, nodes: (['Text', 'Number', 'Button', 'Bar'] as const).map((primitive, i) => node(primitive, { ...at, y: i * 20 }, { primitive })) });
  host.frame(0);
  // Drawn where it was; a primitive with a body keeps the snapped size, so neighbours still share an edge.
  expect(draws.map((d) => [d.label, d.tx, d.w])).toEqual([['Text', 1, Math.fround(23 + 0.01)], ['Number', 1, Math.fround(23 + 0.01)], ['Button', 1, 22], ['Bar', 1, 22]]);
  // A rect of a whole number of device px: Core rounded it to 0.01 ("Apr" measures 20.004), so it still gets the slack.
  host.setScene({ width: 100, height: 100, nodes: [node('Text', { x: 0, y: 0, w: 20, h: 16 }, { primitive: 'Text' })] });
  for (let i = 0; i < 240; i++) host.frame(1 / 60);
  expect(draws.map((d) => [d.tx, d.w])).toEqual([[0, Math.fround(20 + 0.01)]]);
  const hi = await setup({ dpr: 2 }, { name: 'base', artboards: ['Text'] });
  hi.host.setScene({ width: 100, height: 100, nodes: [node('Text', { x: 0.26, y: 0, w: 22.476, h: 16 }, { primitive: 'Text' })] });
  hi.host.frame(0);
  expect(hi.draws.map((d) => [d.tx, d.w])).toEqual([[1, Math.fround(22.5 + 0.01)]]); // edges 1 and 45: 44 device px, the rect needs 44.952
});

test('a fractional artboard width is written once, not every frame; a Fallback body is not widened', async () => {
  const { host, sizeWrites } = await setup({}, { name: 'base', artboards: ['Text'] });
  host.setScene({ width: 100, height: 100, nodes: [node('t', { x: 0.6, y: 0, w: 22.476, h: 16 }, { primitive: 'Text' })] });
  host.frame(0);
  const once = sizeWrites();
  for (let i = 0; i < 5; i++) host.frame(1 / 60);
  expect(sizeWrites()).toBe(once);
  // A base kit without Text draws Fallback (a body): snapped size, no slack.
  const fb = await setup({}, { name: 'base', artboards: ['Fallback'] });
  fb.host.setScene({ width: 100, height: 100, nodes: [node('b', { x: 0.6, y: 0, w: 22.476, h: 16 }, { primitive: 'Text' })] });
  fb.host.frame(0);
  expect(fb.draws.map((d) => [d.from, d.w])).toEqual([['base/Fallback', 22]]);
});

const column = (n: number, clip?: SceneNode['clip']): Scene => ({
  width: 100,
  height: n * 50,
  nodes: Array.from({ length: n }, (_, i) => node(`n${i}`, { x: 0, y: i * 50, w: 100, h: 40 }, clip ? { clip } : {})),
});
const wheel = (deltaY: number, deltaMode = 0) => Object.assign(new Event('wheel', { cancelable: true }), { deltaY, deltaMode });
const touch = (type: string, clientY: number) => Object.assign(new Event(type, { cancelable: true }), { touches: [{ clientY }] });

test('scroll: wheel and touch move the scene within its height; only visible nodes are drawn', async () => {
  const { host, canvas, draws } = await setup({ height: 200 });
  host.setScene(column(20));
  host.frame(0);
  expect(canvas.height).toBe(200);
  expect(draws.map((d) => d.label)).toEqual(['n0', 'n1', 'n2', 'n3']);
  expect(host.stats()).toMatchObject({ drawn: 4, scrollY: 0 });

  const e = wheel(300);
  canvas.dispatchEvent(e);
  expect(e.defaultPrevented).toBe(true);
  host.frame(0);
  expect(host.stats()).toMatchObject({ drawn: 4, scrollY: 300 });
  expect(draws.map((d) => [d.label, d.ty])).toEqual([['n6', 0], ['n7', 50], ['n8', 100], ['n9', 150]]);

  canvas.dispatchEvent(wheel(-1, 1)); // one line up
  canvas.dispatchEvent(touch('touchstart', 100));
  canvas.dispatchEvent(touch('touchmove', 60)); // finger up = content up
  host.frame(0);
  expect(host.stats().scrollY).toBe(300 - 16 + 40);

  canvas.dispatchEvent(wheel(1e6));
  host.frame(0);
  expect(host.stats()).toMatchObject({ scrollY: 1000 - 200, drawn: 4 });
  canvas.dispatchEvent(wheel(-1e6));
  host.frame(0);
  expect(host.stats().scrollY).toBe(0);
});

test('a scene that fits does not take the wheel from the page', async () => {
  const { host, canvas } = await setup({ height: 2000 });
  host.setScene(column(20));
  host.frame(0);
  const e = wheel(300);
  canvas.dispatchEvent(e);
  expect(e.defaultPrevented).toBe(false);
  host.frame(0);
  expect(host.stats()).toMatchObject({ scrollY: 0, drawn: 20 });
});

test('clip: drawn inside a clip rect in device px that scrolls with the scene; nodes outside their clip are not drawn', async () => {
  const { host, canvas, draws } = await setup({ height: 200, dpr: 2 });
  const scene = column(20, { x: 10, y: 0, w: 50.3, h: 120 });
  host.setScene({ ...scene, nodes: [...scene.nodes, node('free', { x: 0, y: 60, w: 10, h: 10 }, { z: 1 })] });
  host.frame(0);
  expect(draws.map((d) => d.label)).toEqual(['n0', 'n1', 'n2', 'free']); // n3 at y 150 is below the clip
  expect(draws[0]!.clip).toEqual([20, 0, 121, 240]);
  expect(draws[3]!.clip).toBe(null); // the clip ends with its node
  canvas.dispatchEvent(wheel(40.2));
  host.frame(0);
  expect(draws.map((d) => d.label)).toEqual(['n1', 'n2', 'free']); // n0 scrolled off the top
  expect(draws[0]!.clip).toEqual([20, -80, 121, 160]); // scroll is snapped too: round(40.2 · 2) = 80
});

test('a node whose rect is outside the viewport but whose rotated bounds reach into it is drawn', async () => {
  const bar = { x: -100, y: -150, w: 300, h: 10 }; // wholly above the 100 x 100 viewport; turned a quarter it spans y -295..5
  const drawn = async (rotate?: number) => {
    const { host } = await setup();
    host.setScene({ width: 100, height: 100, nodes: [node('bar', bar, rotate === undefined ? {} : { rotate })] });
    host.frame(0);
    return host.stats().drawn;
  };
  expect(await drawn()).toBe(0);
  expect(await drawn(Math.PI / 2)).toBe(1);
});

test('wheel and touch at the scroll edges (or on a scene that fits) are left to the page', async () => {
  const { host, canvas } = await setup({ height: 200 });
  host.setScene(column(20)); // 1000 px in a 200 px viewport
  host.frame(0);
  const fire = (e: Event) => (canvas.dispatchEvent(e), e.defaultPrevented);
  expect(fire(wheel(-10))).toBe(false); // at the top, up
  expect(fire(wheel(10))).toBe(true);
  host.frame(0);
  expect(host.stats().scrollY).toBe(10);
  canvas.dispatchEvent(wheel(1e6));
  host.frame(0);
  expect(host.stats().scrollY).toBe(800);
  expect(fire(wheel(10))).toBe(false); // at the bottom, down
  expect(fire(wheel(-10))).toBe(true);
  canvas.dispatchEvent(touch('touchstart', 100));
  expect(fire(touch('touchmove', 150))).toBe(true); // finger down = up the scene
  canvas.dispatchEvent(wheel(1e6));
  canvas.dispatchEvent(touch('touchstart', 100));
  expect(fire(touch('touchmove', 50))).toBe(false); // finger up at the bottom
});

test('touchmove on a scene that fits the viewport does not preventDefault', async () => {
  const { host, canvas } = await setup({ height: 2000 });
  host.setScene(column(20));
  host.frame(0);
  canvas.dispatchEvent(touch('touchstart', 100));
  const e = touch('touchmove', 40);
  canvas.dispatchEvent(e);
  expect(e.defaultPrevented).toBe(false);
});

// Input (SPEC §6.2): Core's side records HostEvents and keeps the focused key the way Core does.
function fakeCore() {
  const events: HostEvent[] = [];
  let focused: string | null = null;
  const core = {
    dispatch(e: HostEvent) {
      events.push(e);
      if (e.type === 'focus') focused = e.key;
      if (e.type === 'blur' && focused === e.key) focused = null;
    },
    focusedKey: () => focused,
  };
  return { events, core };
}
/** A pointer event at scene CSS px (`x`, `y`) of the canvas at (100, 50). */
const ptr = (type: string, x: number, y: number) =>
  Object.assign(new Event(type, { cancelable: true }), { clientX: 100 + x, clientY: 50 + y, pointerId: 1, button: 0 });
const interactive: FakeFile = { name: 'base', artboards: ['Button', 'Slider', 'Surface'], sm: 'listeners' };

test('pointer: the topmost interactive node under it takes the pointer in artboard px; press and release = focus, click', async () => {
  const { events, core } = fakeCore();
  const { host, canvas, pointers } = await setup({ dpr: 2, core }, interactive);
  host.setScene({ width: 300, height: 100, nodes: [
    node('a', { x: 10, y: 10, w: 100, h: 40 }, { role: 'button', z: 1 }),
    node('b', { x: 60, y: 20, w: 100, h: 40 }, { role: 'button', z: 2 }),
    node('card', { x: 0, y: 0, w: 300, h: 100 }, { primitive: 'Surface', z: 3 }), // above both, not interactive
  ] });
  host.frame(0);
  canvas.dispatchEvent(ptr('pointermove', 20, 15)); // a only
  canvas.dispatchEvent(ptr('pointermove', 70, 30)); // a and b: b is on top
  canvas.dispatchEvent(ptr('pointerdown', 70, 30));
  canvas.dispatchEvent(ptr('pointerup', 71, 31));
  expect(pointers).toEqual(['move a 10,5', 'exit a 60,20', 'move b 10,10', 'down b 10,10', 'up b 11,11']);
  expect(events).toEqual([{ type: 'focus', key: 'b' }, { type: 'click', key: 'b' }]);
});

test('hit test on the scene as drawn: rotation, clip and scroll', async () => {
  const { events, core } = fakeCore();
  const { host, canvas, pointers } = await setup({ height: 100, core }, interactive);
  host.setScene({ width: 200, height: 400, nodes: [
    node('turned', { x: 0, y: 0, w: 100, h: 20 }, { role: 'button', rotate: Math.PI / 2 }), // spans x 40..60, y -40..60
    node('clipped', { x: 100, y: 0, w: 100, h: 100 }, { role: 'button', clip: { x: 100, y: 0, w: 50, h: 100 } }),
    node('low', { x: 0, y: 300, w: 200, h: 50 }, { role: 'button' }),
  ] });
  host.frame(0);
  const click = (x: number, y: number) => {
    canvas.dispatchEvent(ptr('pointerdown', x, y));
    canvas.dispatchEvent(ptr('pointerup', x, y));
  };
  click(80, 5); // inside the unturned rect only
  click(55, 50); // the turned bar's right end
  click(160, 50); // in the rect, outside the clip
  click(120, 50);
  canvas.dispatchEvent(Object.assign(new Event('wheel', { cancelable: true }), { deltaY: 250, deltaMode: 0 }));
  host.frame(0);
  click(10, 60); // scene y 310
  expect(events.filter((e) => e.type === 'click').map((e) => e.key)).toEqual(['turned', 'clipped', 'low']);
  expect(pointers.filter((p) => p.startsWith('down'))).toEqual(['down turned 90,5', 'down clipped 20,50', 'down low 10,10']);
});

const scrimScene = (scrim: Partial<SceneNode>): Scene => ({ width: 200, height: 100, nodes: [
  node('under', { x: 0, y: 0, w: 200, h: 40 }, { role: 'button', z: 1 }),
  node('scrim', { x: 0, y: 0, w: 200, h: 100 }, { primitive: 'Scrim', z: 2, ...scrim }),
  node('ok', { x: 0, y: 50, w: 100, h: 30 }, { role: 'button', z: 3 }), // on the modal, above the Scrim
] });
const scrimKit: FakeFile = { name: 'base', artboards: ['Button', 'Scrim'], sm: 'listeners' };

test('a role-less Scrim swallows pointer down, move and up for nodes below it; nodes above it work', async () => {
  const { events, core } = fakeCore();
  const { host, canvas, pointers } = await setup({ core }, scrimKit);
  host.setScene(scrimScene({}));
  host.frame(0);
  canvas.dispatchEvent(ptr('pointermove', 10, 10));
  canvas.dispatchEvent(ptr('pointerdown', 10, 10));
  canvas.dispatchEvent(ptr('pointerup', 10, 10));
  expect(pointers).toEqual([]);
  expect(events).toEqual([{ type: 'dismiss' }]); // swallowed: only Select menus close
  events.splice(0);
  canvas.dispatchEvent(ptr('pointerdown', 10, 60));
  canvas.dispatchEvent(ptr('pointerup', 10, 60));
  expect(events).toEqual([{ type: 'focus', key: 'ok' }, { type: 'click', key: 'ok' }]);
});

test('Modal: a press on the role-less sheet does not reach the Scrim (dismiss only); beside the sheet the Scrim gets the click', async () => {
  const { events, core } = fakeCore();
  const { host, canvas } = await setup({ core }, { ...scrimKit, artboards: ['Button', 'Scrim', 'Surface', 'Text'] });
  host.setScene({ width: 200, height: 100, nodes: [
    node('scrim', { x: 0, y: 0, w: 200, h: 100 }, { primitive: 'Scrim', z: 1, role: 'button' }),
    node('sheet', { x: 50, y: 20, w: 100, h: 60 }, { primitive: 'Surface', z: 2 }),
    node('title', { x: 60, y: 30, w: 80, h: 10 }, { primitive: 'Text', z: 3 }),
  ] });
  host.frame(0);
  for (const [x, y] of [[100, 50], [70, 35]] as const) { // the sheet, its title
    canvas.dispatchEvent(ptr('pointerdown', x, y));
    canvas.dispatchEvent(ptr('pointerup', x, y));
  }
  expect(events).toEqual([{ type: 'dismiss' }, { type: 'dismiss' }]);
  events.splice(0);
  canvas.dispatchEvent(ptr('pointerdown', 10, 10));
  canvas.dispatchEvent(ptr('pointerup', 10, 10));
  expect(events).toEqual([{ type: 'focus', key: 'scrim' }, { type: 'click', key: 'scrim' }]);
});

test('a role-less node over an ordinary interactive node: the click still goes to the node below (text in a button)', async () => {
  const { events, core } = fakeCore();
  const { host, canvas } = await setup({ core }, { ...scrimKit, artboards: ['Button', 'Text'] });
  host.setScene({ width: 200, height: 100, nodes: [
    node('card', { x: 0, y: 0, w: 200, h: 100 }, { role: 'button', z: 1 }),
    node('text', { x: 10, y: 10, w: 80, h: 10 }, { primitive: 'Text', z: 2 }),
  ] });
  host.frame(0);
  canvas.dispatchEvent(ptr('pointerdown', 20, 15));
  canvas.dispatchEvent(ptr('pointerup', 20, 15));
  expect(events).toEqual([{ type: 'focus', key: 'card' }, { type: 'click', key: 'card' }]);
});

test('no dismiss on a click on an interactive node or on a Scrim with a role with nothing drawn above the point', async () => {
  const { events, core } = fakeCore();
  const { host, canvas } = await setup({ core }, scrimKit);
  host.setScene(scrimScene({ role: 'button' }));
  host.frame(0);
  canvas.dispatchEvent(ptr('pointerdown', 10, 60)); // 'ok'
  canvas.dispatchEvent(ptr('pointerup', 10, 60));
  canvas.dispatchEvent(ptr('pointerdown', 10, 10)); // the Scrim itself
  canvas.dispatchEvent(ptr('pointerup', 10, 10));
  expect(events.map((e) => e.type)).toEqual(['focus', 'click', 'focus', 'click']);
});

test('moving onto a role-less Scrim takes hover off the node below', async () => {
  const { core } = fakeCore();
  const { host, canvas, pointers } = await setup({ core }, scrimKit);
  host.setScene({ width: 200, height: 100, nodes: [
    node('under', { x: 0, y: 0, w: 200, h: 40 }, { role: 'button', z: 1 }),
    node('scrim', { x: 100, y: 0, w: 100, h: 100 }, { primitive: 'Scrim', z: 2 }), // covers the right half of 'under'
  ] });
  host.frame(0);
  canvas.dispatchEvent(ptr('pointermove', 10, 10));
  canvas.dispatchEvent(ptr('pointermove', 150, 10));
  expect(pointers).toEqual(['move under 10,10', 'exit under 150,10']);
});

test('a Scrim with a role takes the click itself (Core closes the Modal); without a Scrim the node below is hit', async () => {
  const { events, core } = fakeCore();
  const { host, canvas } = await setup({ core }, scrimKit);
  host.setScene(scrimScene({ role: 'button' }));
  host.frame(0);
  canvas.dispatchEvent(ptr('pointerdown', 10, 10));
  canvas.dispatchEvent(ptr('pointerup', 10, 10));
  expect(events).toEqual([{ type: 'focus', key: 'scrim' }, { type: 'click', key: 'scrim' }]);
  events.splice(0);
  host.setScene({ ...scrimScene({}), nodes: scrimScene({}).nodes.filter((n) => n.key !== 'scrim') });
  host.frame(1);
  canvas.dispatchEvent(ptr('pointerdown', 10, 10));
  canvas.dispatchEvent(ptr('pointerup', 10, 10));
  expect(events).toEqual([{ type: 'focus', key: 'under' }, { type: 'click', key: 'under' }]);
});

test('no pointer into disabled nodes; release off the pressed node is no click; a press on empty canvas blurs', async () => {
  const { events, core } = fakeCore();
  const { host, canvas, pointers } = await setup({ core }, interactive);
  host.setScene({ width: 100, height: 100, nodes: [
    node('off', { x: 0, y: 0, w: 100, h: 40 }, { role: 'button', props: { label: 'off', disabled: true } }),
    node('on', { x: 0, y: 50, w: 100, h: 40 }, { role: 'button' }),
  ] });
  host.frame(0);
  canvas.dispatchEvent(ptr('pointermove', 10, 10));
  canvas.dispatchEvent(ptr('pointerdown', 10, 10));
  canvas.dispatchEvent(ptr('pointerup', 10, 10));
  expect(pointers).toEqual([]);
  expect(events).toEqual([{ type: 'dismiss' }]); // a press that hits no node
  events.splice(0);
  canvas.dispatchEvent(ptr('pointerdown', 10, 60));
  canvas.dispatchEvent(ptr('pointermove', 10, 10)); // the pressed node keeps the pointer
  canvas.dispatchEvent(ptr('pointerup', 10, 10));
  canvas.dispatchEvent(ptr('pointerdown', 10, 95)); // between nodes
  expect(pointers).toEqual(['down on 10,10', 'move on 10,-40', 'up on 10,-40']);
  expect(events).toEqual([{ type: 'focus', key: 'on' }, { type: 'dismiss' }, { type: 'blur', key: 'on' }]);
});

test('slider drag: value = pointer share of the artboard width, clamped, sent only when it changes; no click', async () => {
  const { events, core } = fakeCore();
  const { host, canvas } = await setup({ dpr: 1.5, core }, interactive);
  host.setScene({ width: 300, height: 100, nodes: [node('s', { x: 20, y: 0, w: 200, h: 30 }, { primitive: 'Slider', role: 'slider' })] });
  host.frame(0);
  canvas.dispatchEvent(ptr('pointerdown', 70, 10));
  canvas.dispatchEvent(ptr('pointermove', 70, 25)); // same x
  canvas.dispatchEvent(ptr('pointermove', 170, 80)); // off the node: still dragging
  canvas.dispatchEvent(ptr('pointermove', 320, 10));
  canvas.dispatchEvent(ptr('pointermove', -50, 10));
  canvas.dispatchEvent(ptr('pointermove', 70, 10));
  canvas.dispatchEvent(ptr('pointerup', 70, 10)); // released on the slider itself
  expect(events).toEqual([
    { type: 'focus', key: 's' },
    ...[0.25, 0.75, 1, 0, 0.25].map((value) => ({ type: 'change', key: 's', value })),
  ]);
});

test('a slider drag holds touch (touchmove prevented, no page pan); a press keeps DOM focus only on scene elements', async () => {
  const { host, canvas } = await setup({ core: fakeCore().core }, interactive);
  host.setScene({ width: 300, height: 100, nodes: [
    node('s', { x: 20, y: 0, w: 200, h: 30 }, { primitive: 'Slider', role: 'slider' }),
    node('b', { x: 20, y: 50, w: 200, h: 30 }, { role: 'button' }),
  ] });
  host.frame(0); // fits the viewport: touch is the page's
  const moved = () => {
    const e = touch('touchmove', 40);
    canvas.dispatchEvent(e);
    return e.defaultPrevented;
  };
  canvas.dispatchEvent(touch('touchstart', 60));
  canvas.dispatchEvent(ptr('pointerdown', 70, 10));
  expect(moved()).toBe(true);
  canvas.dispatchEvent(ptr('pointerup', 70, 10));
  expect(moved()).toBe(false);
  canvas.dispatchEvent(ptr('pointerdown', 70, 60)); // a button press: the finger may still pan the page
  expect(moved()).toBe(false);
  canvas.dispatchEvent(ptr('pointerup', 70, 60));
  expect(canvas.style).not.toHaveProperty('touchAction'); // pans and scroll chaining stay the page's (scroll above)

  const pressed = (activeElement: { dataset: Record<string, string> }) => {
    Object.assign(canvas, { ownerDocument: { activeElement } });
    const e = new Event('mousedown', { cancelable: true });
    canvas.dispatchEvent(e);
    return e.defaultPrevented;
  };
  expect(pressed({ dataset: { key: 's' } })).toBe(true); // a mirror element or the text field: Core's focus stays
  expect(pressed({ dataset: {} })).toBe(false); // a page control loses focus as on any press
});

test('VM focused follows core.focusedKey(); hover and pressed come from SM listeners, or from the host without them', async () => {
  for (const sm of ['listeners', 'none'] as const) {
    const { core } = fakeCore();
    const { host, canvas, draws } = await setup({ core }, { ...interactive, sm });
    const a = node('a', { x: 0, y: 0, w: 100, h: 40 }, { role: 'button' });
    const b = node('b', { x: 0, y: 50, w: 100, h: 40 }, { role: 'button' });
    host.setScene({ width: 100, height: 100, nodes: [a, b] });
    host.frame(0); // the pointer hits nodes as drawn
    const flags = () => (host.frame(0), Object.fromEntries(draws.map((d) => [d.label, d.flags])));
    const own = (f: Record<string, boolean>) => (sm === 'none' ? f : {}); // what the host writes only without listeners
    canvas.dispatchEvent(ptr('pointermove', 10, 10));
    expect(flags()).toEqual({ a: own({ hover: true }), b: {} });
    canvas.dispatchEvent(ptr('pointerdown', 10, 10));
    expect(flags()).toEqual({ a: { ...own({ hover: true, pressed: true }), focused: true }, b: {} });
    canvas.dispatchEvent(ptr('pointerup', 10, 10));
    canvas.dispatchEvent(ptr('pointermove', 10, 60));
    expect(flags()).toEqual({ a: { ...own({ hover: false, pressed: false }), focused: true }, b: own({ hover: true }) });
    core.dispatch({ type: 'focus', key: 'c' }); // focus moved by someone else (DOM mirror), to a node not drawn yet
    host.frame(0);
    host.setScene({ width: 100, height: 100, nodes: [a, b, node('c', { x: 50, y: 0, w: 10, h: 10 }, { role: 'button' })] });
    expect(flags()).toMatchObject({ a: { focused: false }, c: { focused: true } });
  }
});

test('setKit: every node of the scene is re-created from the new kit (props, Core focus, enter); no instance of the old kit is left', async () => {
  const { core } = fakeCore();
  const f = await setup({ core }, { name: 'old', artboards: ['Button'] }); // its Button VM has no `focused`: the new one has
  const a = node('a', { x: 0, y: 0, w: 100, h: 40 }, { role: 'button' });
  const t = node('t', { x: 0, y: 50, w: 100, h: 20 }, { primitive: 'Tag' }); // the old kit has no Tag, no Fallback
  f.host.setScene({ width: 300, height: 100, nodes: [a, t, node('gone', { x: 200, y: 0, w: 10, h: 10 })] });
  f.host.frame(0);
  f.host.setScene({ width: 300, height: 100, nodes: [a, t] }); // `gone` plays exit
  core.dispatch({ type: 'focus', key: 'a' });
  f.host.frame(0);
  expect(f.host.stats()).toMatchObject({ instances: 1, exiting: 1, created: 2 });
  const next = await loadKit(f.rive, { riv: f.riv({ name: 'new', artboards: ['Button', 'Tag'], sm: 'listeners' }), metrics });
  const deleted = f.deleted();
  f.fired.splice(0);
  f.host.setKit(next);
  expect(f.deleted() - deleted).toBe(2); // a, and gone mid-exit
  f.host.frame(0);
  expect(f.fired).toEqual(['enter a', 'enter t']);
  expect(f.draws.map((d) => [d.from, d.label, d.flags.focused])).toEqual([['new/Button', 'a', true], ['new/Tag', 't', undefined]]);
  expect(f.host.stats()).toMatchObject({ instances: 2, exiting: 0, created: 4 });
  f.host.setScene({ width: 300, height: 100, nodes: [a, t] }); // the same scene again: nothing re-created
  expect(f.host.stats().created).toBe(4);
});

test('setKit keeps each drawn rect, its spring velocity and the scroll; the spring takes the new kit\'s tokens', async () => {
  const run = async (tokens?: Partial<KitTokens>) => {
    const f = await setup({ height: 100 }, { name: 'old', artboards: ['Button'], tokens: { springStiffness: 170, springDamping: 26 } });
    const at = (x: number): Scene => ({ width: 400, height: 200, nodes: [node('a', { x, y: 50, w: 40, h: 20 })] });
    f.host.setScene(at(0));
    f.host.frame(0);
    f.canvas.dispatchEvent(wheel(30));
    f.host.setScene(at(300));
    for (let i = 0; i < 5; i++) f.host.frame(1 / 60); // mid-glide
    if (tokens) f.host.setKit(await loadKit(f.rive, { riv: f.riv({ name: 'new', artboards: ['Button'], tokens }), metrics }));
    return Array.from({ length: 10 }, () => (f.host.frame(1 / 60), [f.draws[0]!.from, f.draws[0]!.tx, f.draws[0]!.ty] as const));
  };
  const kept = await run();
  const same = await run({ springStiffness: 170, springDamping: 26 });
  expect(same.map(([from]) => from)).toEqual(Array(10).fill('new/Button'));
  expect(same.map(([, x, y]) => [x, y])).toEqual(kept.map(([, x, y]) => [x, y])); // y 50 - 30 scrolled
  expect(kept[0]![1]).toBeGreaterThan(0);
  expect(kept[0]![1]).toBeLessThan(300);
  const stiff = await run({ springStiffness: 600, springDamping: 49 });
  expect(stiff[4]![1]).toBeGreaterThan(kept[4]![1] + 10);
});

test('setKit mid-drag: the slider keeps the pointer through its new instance, pressed where the pointer is', async () => {
  for (const sm of ['listeners', 'none'] as const) {
    const { events, core } = fakeCore();
    const f = await setup({ core }, { ...interactive, sm });
    f.host.setScene({ width: 300, height: 100, nodes: [node('s', { x: 0, y: 0, w: 200, h: 30 }, { primitive: 'Slider', role: 'slider' })] });
    f.host.frame(0);
    f.canvas.dispatchEvent(ptr('pointerdown', 50, 10));
    f.canvas.dispatchEvent(ptr('pointermove', 60, 10));
    f.host.setKit(await loadKit(f.rive, { riv: f.riv({ ...interactive, sm, name: 'new' }), metrics }));
    f.host.frame(0);
    expect(f.draws[0]!.flags.pressed).toBe(sm === 'none' ? true : undefined); // the host's own `pressed` without listeners
    f.canvas.dispatchEvent(ptr('pointermove', 150, 10));
    f.canvas.dispatchEvent(ptr('pointerup', 150, 10));
    expect(events).toEqual([{ type: 'focus', key: 's' }, { type: 'change', key: 's', value: 0.25 }, { type: 'change', key: 's', value: 0.3 }, { type: 'change', key: 's', value: 0.75 }]);
    expect(f.pointers.slice(-3)).toEqual(['down s 60,10', 'move s 150,10', 'up s 150,10']); // the new SM saw the press
  }
});

test('setKit mid-drag: the pressed node enters at once and has its size before the pointer goes down, not after its stagger step', async () => {
  const { core } = fakeCore();
  const f = await setup({ core }, { ...interactive, tokens: { enterStagger: 500 } });
  const nodes = [node('a', { x: 0, y: 40, w: 10, h: 10 }), node('b', { x: 0, y: 60, w: 10, h: 10 }), node('s', { x: 0, y: 0, w: 200, h: 30 }, { primitive: 'Slider', role: 'slider' })];
  f.host.setScene({ width: 300, height: 100, nodes });
  f.host.frame(2); // everything has entered
  f.canvas.dispatchEvent(ptr('pointerdown', 50, 10));
  f.fired.splice(0);
  f.host.setKit(await loadKit(f.rive, { riv: f.riv({ ...interactive, name: 'new', tokens: { enterStagger: 500 } }), metrics }));
  expect(f.downs.at(-1)).toBe('200 true'); // the new artboard: sized, entered
  expect(f.fired).toEqual(['enter s']); // the others wait for their steps
});

const staggered = (n: number) => ({ width: 100, height: 400, nodes: Array.from({ length: n }, (_, i) => node(`n${i}`, { x: 0, y: i * 20, w: 10, h: 10 })) });

test('enter is staggered in scene order: node k of a frame fires at min(k, 12) × enterStagger ms; until then it is not drawn', async () => {
  const f = await setup({}, { name: 'base', artboards: ['Button'], tokens: { enterStagger: 50 } });
  f.host.setScene(staggered(15));
  const steps = Array.from({ length: 14 }, (_, k) => {
    f.fired.splice(0);
    f.host.frame(k ? 0.05 : 0);
    return [f.fired.join(), f.host.stats().drawn];
  });
  expect(steps).toEqual([
    ...Array.from({ length: 12 }, (_, k) => [`enter n${k}`, k + 1]),
    ['enter n12,enter n13,enter n14', 15], // the cap: 12 steps
    ['', 15],
  ]);
});

test('stagger counts the nodes entering in one frame; a node that leaves before its enter is gone at once, no exit', async () => {
  const f = await setup({}, { name: 'base', artboards: ['Button'], tokens: { enterStagger: 50 } });
  const at = (keys: string[]): Scene => ({ width: 100, height: 100, nodes: keys.map((k, i) => node(k, { x: 0, y: i * 20, w: 10, h: 10 })) });
  f.host.setScene(at(['a', 'b'])); // b at 50 ms
  f.host.frame(0.01);
  f.host.setScene(at(['a', 'b', 'c'])); // a new frame: c is its first, d (same frame, another scene) its second
  f.host.setScene(at(['a', 'b', 'c', 'd']));
  f.host.frame(0.01);
  expect(f.fired).toEqual(['enter a', 'enter c']);
  const deleted = f.deleted();
  f.host.setScene(at(['a', 'c']));
  expect(f.host.stats()).toMatchObject({ instances: 2, exiting: 0 });
  expect(f.deleted() - deleted).toBe(2);
  f.host.frame(0.1);
  expect(f.fired).toEqual(['enter a', 'enter c']);
  f.host.setScene(at(['a']));
  expect(f.fired).toEqual(['enter a', 'enter c', 'exit c']); // an entered node plays exit
});

test('a node waiting for its enter is not hit: the pointer goes through to what is drawn', async () => {
  const { events, core } = fakeCore();
  const f = await setup({ core }, { ...interactive, tokens: { enterStagger: 50 } });
  f.host.setScene({ width: 100, height: 100, nodes: [0, 50].map((y, i) => node(`b${i}`, { x: 0, y, w: 50, h: 40 }, { role: 'button' })) });
  f.host.frame(0); // b1 enters at 50 ms
  f.canvas.dispatchEvent(ptr('pointerdown', 10, 60));
  f.canvas.dispatchEvent(ptr('pointerup', 10, 60));
  expect(events).toEqual([{ type: 'dismiss' }]);
  f.host.frame(0.05);
  f.canvas.dispatchEvent(ptr('pointerdown', 10, 60));
  expect(events).toEqual([{ type: 'dismiss' }, { type: 'focus', key: 'b1' }]);
});

test('entered(key): false for an unknown key and for a node waiting for its stagger step, true from the frame its enter fires', async () => {
  const f = await setup({}, { ...interactive, tokens: { enterStagger: 50 } });
  const entered = () => ['b0', 'b1', 'gone'].map((k) => f.host.entered(k));
  f.host.setScene({ width: 100, height: 100, nodes: [0, 50].map((y, i) => node(`b${i}`, { x: 0, y, w: 50, h: 40 }, { role: 'button' })) });
  expect(entered()).toEqual([false, false, false]); // spawned, no frame yet
  f.host.frame(0);
  expect(entered()).toEqual([true, false, false]);
  f.host.frame(0.05);
  expect(entered()).toEqual([true, true, false]);
  f.host.setScene({ width: 100, height: 100, nodes: [] }); // both leave: an exiting instance is not a node of the scene
  expect(entered()).toEqual([false, false, false]);
});

test('setKit: the whole scene enters again, staggered in scene order by the new kit\'s enterStagger', async () => {
  const f = await setup({}, { name: 'old', artboards: ['Button'], tokens: { enterStagger: 50 } });
  f.host.setScene(staggered(4));
  for (let k = 0; k < 10; k++) f.host.frame(0.05);
  f.host.setScene(staggered(5)); // n4 enters in the frame of the swap: the swap still counts from n0
  f.host.setKit(await loadKit(f.rive, { riv: f.riv({ name: 'new', artboards: ['Button'], tokens: { enterStagger: 20 } }), metrics }));
  f.fired.splice(0);
  const when: Record<string, number> = {};
  for (let ms = 0; ms <= 100; ms += 10) {
    f.host.frame(ms ? 0.01 : 0);
    for (const e of f.fired.splice(0)) when[e] = ms;
    expect(f.draws.every((d) => d.from === 'new/Button')).toBe(true);
  }
  expect(when).toEqual({ 'enter n0': 0, 'enter n1': 20, 'enter n2': 40, 'enter n3': 60, 'enter n4': 80 });
});

test('viewport: the canvas is min(scene height, height); a height function is read every frame', async () => {
  let h = 100;
  const f = await setup({ height: () => h });
  f.host.setScene({ width: 50, height: 60, nodes: [] });
  f.host.frame(0);
  expect([f.canvas.width, f.canvas.height]).toEqual([50, 60]); // a short scene: no empty canvas below it
  f.host.setScene({ width: 50, height: 300, nodes: [] });
  f.host.frame(0);
  expect(f.canvas.height).toBe(100);
  h = 150;
  f.host.frame(0);
  expect(f.canvas.height).toBe(150);
  f.canvas.dispatchEvent(wheel(500));
  expect(f.host.stats().scrollY).toBe(150);
});

test('Core focus moving to a node out of the viewport (Tab in the mirror) scrolls it to the middle; a clipped one scrolls just enough to show it whole', async () => {
  const { core } = fakeCore();
  const f = await setup({ core, height: 100 }, interactive);
  const b = (key: string, y: number) => node(key, { x: 0, y, w: 50, h: 20 }, { role: 'button' });
  f.host.setScene({ width: 100, height: 1000, nodes: [b('top', 90), b('low', 500)] });
  f.host.frame(0);
  core.dispatch({ type: 'focus', key: 'top' }); // clipped by the bottom edge: 90..110 in 0..100
  f.host.frame(0);
  expect(f.host.stats().scrollY).toBe(10);
  core.dispatch({ type: 'focus', key: 'low' });
  f.host.frame(0);
  expect(f.host.stats().scrollY).toBe(460); // 500 + (20 - 100) / 2
  core.dispatch({ type: 'focus', key: 'top' });
  f.host.frame(0);
  expect(f.host.stats().scrollY).toBe(50); // 90 - 40: out of view, centred
});

test('a Select that opens below the viewport scrolls just enough to show its menu, keeping the Select visible; an already open one does not', async () => {
  const f = await setup({ height: 100 });
  const sel = (open: boolean, extra: SceneNode[] = []) => ({
    width: 100, height: 1000,
    nodes: [node('sel', { x: 0, y: 90, w: 50, h: 20 }, { primitive: 'Select', props: { open } }), ...extra],
  });
  const items = ['a', 'b'].map((k, i) => node(k, { x: 0, y: 112 + i * 20, w: 50, h: 20 }, { primitive: 'MenuItem' }));
  f.host.setScene(sel(false));
  f.host.frame(0);
  f.host.setScene(sel(true, items));
  f.host.frame(0);
  expect(f.host.stats().scrollY).toBe(52); // menu bottom 152 - 100 viewport; the Select top (90) is still in view
  f.canvas.dispatchEvent(wheel(-50));
  f.host.setScene(sel(true, items)); // still open: left where the user put it
  f.host.frame(0);
  expect(f.host.stats().scrollY).toBe(2);
  f.host.setScene(sel(false));
  f.host.setScene(sel(true, [node('a', { x: 0, y: 112, w: 50, h: 300 }, { primitive: 'MenuItem' })]));
  f.host.frame(0);
  expect(f.host.stats().scrollY).toBe(90); // a menu taller than the viewport: the Select's top wins
});

test('loadKit: bytes that are not a .riv (the runtime gives null) throw', async () => {
  const f = fakeRive();
  await expect(loadKit(f.rive, { riv: f.riv({ name: 'base', artboards: ['Button'] }), metrics }, { riv: new Uint8Array(3) })).rejects.toThrow('not a .riv');
});

test('a press on a slider does not send a change equal to its current value', async () => {
  const { events, core } = fakeCore();
  const { host, canvas } = await setup({ core }, interactive);
  host.setScene({ width: 300, height: 100, nodes: [node('s', { x: 20, y: 0, w: 200, h: 30 }, { primitive: 'Slider', role: 'slider', props: { value: 0.25 } })] });
  host.frame(0);
  canvas.dispatchEvent(ptr('pointerdown', 70, 10)); // 50 / 200 = 0.25
  canvas.dispatchEvent(ptr('pointermove', 120, 10));
  canvas.dispatchEvent(ptr('pointerup', 120, 10));
  expect(events.filter((e) => e.type === 'change').map((e) => (e as { value: number }).value)).toEqual([0.5]);
});

test('Core focus on a disabled Input (Tab in the mirror) does not bind the hidden text field', async () => {
  const { core } = fakeCore();
  const f = await setup({ core }, interactive); // the stand-in canvas has no document: binding would throw
  f.host.setScene({ width: 100, height: 100, nodes: [node('in', { x: 0, y: 0, w: 50, h: 20 }, { primitive: 'Input', role: 'input', props: { disabled: true, text: '' } })] });
  f.host.frame(0);
  core.dispatch({ type: 'focus', key: 'in' });
  expect(() => f.host.frame(0)).not.toThrow();
});

test('Core focus on a node cut by the viewport top scrolls it to its top; one taller than the view is centred even when partly in view', async () => {
  const { core } = fakeCore();
  const f = await setup({ core, height: 100 }, interactive);
  f.host.setScene({ width: 100, height: 1000, nodes: [
    node('cut', { x: 0, y: 190, w: 50, h: 20 }, { role: 'button' }),
    node('tall', { x: 0, y: 400, w: 50, h: 300 }, { role: 'button' }),
  ] });
  f.host.frame(0);
  f.canvas.dispatchEvent(wheel(200));
  f.host.frame(0);
  core.dispatch({ type: 'focus', key: 'cut' }); // 190..210 in 200..300: its top is cut off
  f.host.frame(0);
  expect(f.host.stats().scrollY).toBe(190);
  f.canvas.dispatchEvent(wheel(-190));
  f.canvas.dispatchEvent(wheel(350)); // 350..450: the tall node's top 50 px are in view
  f.host.frame(0);
  core.dispatch({ type: 'focus', key: 'tall' });
  f.host.frame(0);
  expect(f.host.stats().scrollY).toBe(500); // 400 + (300 - 100) / 2
});

test('Input caret in the VM counts characters of the drawn string: a longer replacement does not shift it', async () => {
  const metrics = { unitsPerEm: 1000, advances: { '-': 250, '>': 750, a: 500 }, fallback: 500, styles: { label: { size: 10, lineHeight: 12, firstLine: 12 } } };
  const f = fakeRive();
  const kit = await loadKit(f.rive, { riv: f.riv({ name: 'base', artboards: ['Input'], numbers: ['caret'] }), metrics });
  const host = createHost(f.canvas as unknown as HTMLCanvasElement, { rive: f.rive, kit, dpr: 1 });
  host.setScene({ width: 200, height: 40, nodes: [node('in', { x: 0, y: 0, w: 200, h: 40 }, { primitive: 'Input', props: { text: 'a → a', caret: 3 } })] });
  host.frame(0);
  expect(f.draws.at(-1)!.numbers).toEqual({ caret: 4 }); // "a ->" is 4 characters
});

test('a press swallowed by a Scrim blurs the Core focus', async () => {
  const { events, core } = fakeCore();
  const { host, canvas } = await setup({ core }, scrimKit);
  host.setScene(scrimScene({}));
  host.frame(0);
  canvas.dispatchEvent(ptr('pointerdown', 10, 60));
  canvas.dispatchEvent(ptr('pointerup', 10, 60)); // focus on 'ok'
  events.splice(0);
  canvas.dispatchEvent(ptr('pointerdown', 10, 10)); // the role-less Scrim
  expect(events).toEqual([{ type: 'dismiss' }, { type: 'blur', key: 'ok' }]);
});

test('reveal repeats on the scene a focus change causes, for a few frames only', async () => {
  const { events, core } = fakeCore();
  const { host } = await setup({ height: 200, core });
  const scene = (y: number, height: number): Scene => ({ width: 100, height, nodes: [node('f', { x: 0, y, w: 100, h: 40 }, { role: 'button' })] });
  host.setScene(scene(180, 1000)); // clipped by the bottom edge
  host.frame(0);
  core.dispatch({ type: 'focus', key: 'f' });
  host.frame(0);
  expect(host.stats().scrollY).toBe(20); // bottom at 220 -> view's bottom 200
  host.setScene(scene(204, 1500)); // moved 24 down, taller scene: shown whole again
  expect(host.stats().scrollY).toBe(44);
  for (let i = 0; i < 3; i++) host.frame(0); // the window closes
  host.setScene(scene(228, 1500));
  expect(host.stats().scrollY).toBe(44);
  expect(events).toEqual([{ type: 'focus', key: 'f' }]);
});

test('reducedMotion: no enter stagger, no spring (the rect jumps), VM reveal is 1; off, all three as before', async () => {
  const run = async (reducedMotion: boolean) => {
    const f = await setup({ reducedMotion }, { name: 'base', artboards: ['Button'], tokens: { enterStagger: 50, springStiffness: 170, springDamping: 26 }, numbers: ['reveal'] });
    f.host.setScene(staggered(3));
    f.host.frame(0);
    const entered = f.host.stats().drawn;
    f.host.setScene({ width: 100, height: 400, nodes: [node('n0', { x: 50, y: 0, w: 10, h: 10 })] });
    f.host.frame(1 / 60);
    return { entered, reveal: f.draws[0]!.numbers.reveal, tx: f.draws[0]!.tx };
  };
  expect(await run(true)).toEqual({ entered: 3, reveal: 1, tx: 50 });
  const normal = await run(false);
  expect(normal.entered).toBe(1);
  expect(normal.reveal).toBe(1); // b49.37: любой новый инстанс получает reveal=1
  expect(normal.tx).toBeLessThan(50);
});

test('reducedMotion: the SM is advanced past the enter animation before the first draw; off, only dt', async () => {
  const run = async (reducedMotion: boolean) => {
    const f = await setup({ reducedMotion }, { name: 'base', artboards: ['Button'], sm: 'listeners' });
    f.host.setScene(staggered(1));
    f.host.frame(1 / 60);
    return f.advances;
  };
  expect(await run(true)).toEqual([1, 1 / 60]);
  expect(await run(false)).toEqual([1 / 60]);
});

test('reducedMotion defaults to matchMedia(prefers-reduced-motion: reduce)', async () => {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(prefers-reduced-motion: reduce)' }));
  try {
    const f = await setup({}, { name: 'base', artboards: ['Button'], tokens: { enterStagger: 50 } });
    f.host.setScene(staggered(3));
    f.host.frame(0);
    expect(f.host.stats().drawn).toBe(3);
  } finally { vi.unstubAllGlobals(); }
});

test('Icon: the artboard gets the glyph of the icon name from the kit table; a kit without the artboard draws nothing, no error', async () => {
  const icons = { neutral: 'N', names: { house: 'H' } };
  const scene = (name: string): Scene => ({ width: 50, height: 50, nodes: [node('i', { x: 0, y: 0, w: 20, h: 20 }, { primitive: 'Icon', props: { name } })] });
  const f = fakeRive();
  const kit = await loadKit(f.rive, { riv: f.riv({ name: 'base', artboards: ['Icon'] }), metrics, icons });
  const host = createHost(f.canvas as unknown as HTMLCanvasElement, { rive: f.rive, kit, dpr: 1 });
  host.setScene(scene('house'));
  host.frame(0.016);
  expect(f.draws.map((d) => [d.from, d.label])).toEqual([['base/Icon', 'H']]);
  host.setScene(scene('nope'));
  host.frame(0.016);
  expect(f.draws.map((d) => d.label)).toEqual(['N']);

  // Fallback does not stand in for Icon
  const g = await setup({}, { name: 'base', artboards: ['Fallback'] });
  g.host.setScene(scene('house'));
  g.host.frame(0.016);
  expect(g.host.stats().instances).toBe(0);
  expect(g.draws).toEqual([]);
});

test('Input.selX/selW: the host measures the selection bar like caretX; a selection sends caretX 0; clearing it zeroes the bar', async () => {
  const metrics = { unitsPerEm: 1000, advances: {}, fallback: 500, styles: { label: { size: 10, lineHeight: 12, firstLine: 12 } } };
  const f = fakeRive();
  const kit = await loadKit(f.rive, { riv: f.riv({ name: 'base', artboards: ['Input'], numbers: ['caretX', 'selX', 'selW'] }), metrics });
  const host = createHost(f.canvas as unknown as HTMLCanvasElement, { rive: f.rive, kit, dpr: 1 });
  const show = (props: Record<string, string | number>) => {
    host.setScene({ width: 200, height: 40, nodes: [node('in', { x: 0, y: 0, w: 200, h: 40 }, { primitive: 'Input', props })] });
    host.frame(0);
    return f.draws.at(-1)!.numbers;
  };
  expect(show({ text: 'hello world', caret: 0, selectionEnd: 11 })).toEqual({ caretX: 0, selX: 0, selW: 55 }); // Ctrl+A
  expect(show({ text: 'hello world', caret: 6, selectionEnd: 11 })).toEqual({ caretX: 0, selX: 30, selW: 25 });
  expect(show({ text: 'hello world', caret: 6 })).toEqual({ caretX: 30, selX: 0, selW: 0 }); // selection gone
});

test('double click on the focused Input selects the word under the pointer: HostEvent input, then selX/selW in the VM', async () => {
  const metrics = { unitsPerEm: 1000, advances: {}, fallback: 500, styles: { label: { size: 10, lineHeight: 12, firstLine: 12 } } };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const doc: Record<string, any> = { activeElement: null, addEventListener() {}, removeEventListener() {}, body: { append() {} } };
  doc.createElement = () => {
    const el: Record<string, unknown> = {
      localName: 'input', dataset: {}, style: {}, value: '', selectionStart: 0, selectionEnd: 0,
      addEventListener() {}, setAttribute() {}, remove() {}, blur() {}, append() {},
      focus() { doc.activeElement = el; },
      setSelectionRange(a: number, b: number) { el.selectionStart = a; el.selectionEnd = b; },
    };
    return el;
  };
  const f = fakeRive();
  Object.assign(f.canvas, { ownerDocument: doc });
  const kit = await loadKit(f.rive, { riv: f.riv({ name: 'base', artboards: ['Input'], numbers: ['caretX', 'selX', 'selW'] }), metrics });
  const { events, core } = fakeCore();
  const host = createHost(f.canvas as unknown as HTMLCanvasElement, { rive: f.rive, kit, dpr: 1, core });
  const input = (props: Record<string, string | number>) => node('in', { x: 10, y: 0, w: 200, h: 40 }, { primitive: 'Input', role: 'input', props });
  host.setScene({ width: 300, height: 40, nodes: [input({ text: 'hello big world', caret: 15 })] });
  host.frame(0);
  core.dispatch({ type: 'focus', key: 'in' });
  host.frame(0);
  events.length = 0;
  f.canvas.dispatchEvent(Object.assign(new Event('dblclick'), { clientX: 100 + 10 + 8 + 37, clientY: 50 + 10, pointerId: 1, button: 0 })); // 8 px padding (default space) + 37 px: char 7, "big"
  expect(events).toEqual([{ type: 'input', key: 'in', value: 'hello big world', caret: 6, selectionEnd: 9 }]);
  host.setScene({ width: 300, height: 40, nodes: [input({ text: 'hello big world', caret: 6, selectionEnd: 9 })] });
  host.frame(0);
  expect(f.draws.at(-1)!.numbers).toEqual({ caretX: 0, selX: 30, selW: 15 });
  // a long one-line text: the kit scrolls it so the caret stands at the right edge
  events.length = 0;
  host.setScene({ width: 300, height: 40, nodes: [{ ...input({ text: 'hello big world', caret: 15 }), rect: { x: 10, y: 0, w: 50, h: 40 } }] });
  host.frame(0);
  // inner 34 px, caret at 75 px: scrolled by 41; pointer at inner x 20 → text x 61 → char 12 "world"
  f.canvas.dispatchEvent(Object.assign(new Event('dblclick'), { clientX: 100 + 10 + 8 + 20, clientY: 50 + 10, pointerId: 1, button: 0 }));
  expect(events).toEqual([{ type: 'input', key: 'in', value: 'hello big world', caret: 10, selectionEnd: 15 }]);
});

test('Input.selW across a newline: the bar covers the first line of the selection', async () => {
  const metrics = { unitsPerEm: 1000, advances: {}, fallback: 500, styles: { label: { size: 10, lineHeight: 12, firstLine: 12 } } };
  const f = fakeRive();
  const kit = await loadKit(f.rive, { riv: f.riv({ name: 'base', artboards: ['Input'], numbers: ['caretX', 'selX', 'selW'] }), metrics });
  const host = createHost(f.canvas as unknown as HTMLCanvasElement, { rive: f.rive, kit, dpr: 1 });
  host.setScene({ width: 200, height: 40, nodes: [node('in', { x: 0, y: 0, w: 200, h: 40 }, { primitive: 'Input', props: { text: 'abc\ncd', caret: 1, selectionEnd: 6 } })] });
  host.frame(0);
  expect(f.draws.at(-1)!.numbers).toMatchObject({ selX: 5, selW: 10 });
});

test('double click on the second line of a multiline Input selects the word on that line', async () => {
  const metrics = { unitsPerEm: 1000, advances: {}, fallback: 500, styles: { label: { size: 10, lineHeight: 12, firstLine: 12 } } };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const doc: Record<string, any> = { activeElement: null, addEventListener() {}, removeEventListener() {}, body: { append() {} } };
  doc.createElement = () => {
    const el: Record<string, unknown> = {
      localName: 'input', dataset: {}, style: {}, value: '', selectionStart: 0, selectionEnd: 0,
      addEventListener() {}, setAttribute() {}, remove() {}, blur() {}, append() {},
      focus() { doc.activeElement = el; },
      setSelectionRange(a: number, b: number) { el.selectionStart = a; el.selectionEnd = b; },
    };
    return el;
  };
  const f = fakeRive();
  Object.assign(f.canvas, { ownerDocument: doc });
  const kit = await loadKit(f.rive, { riv: f.riv({ name: 'base', artboards: ['Input'], numbers: ['caretX', 'selX', 'selW'] }), metrics });
  const { events, core } = fakeCore();
  const host = createHost(f.canvas as unknown as HTMLCanvasElement, { rive: f.rive, kit, dpr: 1, core });
  const text = 'hello world\nfoo bar';
  host.setScene({ width: 300, height: 60, nodes: [node('in', { x: 10, y: 0, w: 200, h: 40 }, { primitive: 'Input', role: 'input', props: { text, caret: 0 } })] });
  host.frame(0);
  core.dispatch({ type: 'focus', key: 'in' });
  host.frame(0);
  events.length = 0;
  // second line (y 12..24), 8 px padding + 22 px: char 4 of "foo bar" -> the word "bar" (chars 4..7 of the line)
  f.canvas.dispatchEvent(Object.assign(new Event('dblclick'), { clientX: 100 + 10 + 8 + 22, clientY: 50 + 18, pointerId: 1, button: 0 }));
  expect(events).toEqual([{ type: 'input', key: 'in', value: text, caret: 16, selectionEnd: 19 }]);
});

test('Input.selW is never negative: a selection across a newline measures 0', async () => {
  const metrics = { unitsPerEm: 1000, advances: {}, fallback: 500, styles: { label: { size: 10, lineHeight: 12, firstLine: 12 } } };
  const f = fakeRive();
  const kit = await loadKit(f.rive, { riv: f.riv({ name: 'base', artboards: ['Input'], numbers: ['caretX', 'selX', 'selW'] }), metrics });
  const host = createHost(f.canvas as unknown as HTMLCanvasElement, { rive: f.rive, kit, dpr: 1 });
  host.setScene({ width: 200, height: 40, nodes: [node('in', { x: 0, y: 0, w: 200, h: 40 }, { primitive: 'Input', props: { text: 'ab\ncd', caret: 2, selectionEnd: 4 } })] });
  host.frame(0);
  expect(f.draws.at(-1)!.numbers.selW).toBe(0);
});

// Stream telemetry (UPGRADE_PLAN 4.2.1, KIT.md): global VM `Stream`, trigger `patched` per node.
const streamScene = (phase: NonNullable<Scene['stream']>['phase'], nodes: SceneNode[] = []): Scene => ({ width: 100, height: 100, nodes, stream: { phase } });
const lastOf = (log: Record<string, string | number>[], k: string) => log.findLast((e) => k in e)?.[k];

test('Stream VM: a pause past the threshold is stalled and stalledMs counts; a new chunk is streaming again', async () => {
  const { host, streamLog } = await setup({}, { name: 'base', artboards: ['Button'], stream: true });
  host.setScene(streamScene('streaming'));
  host.frame(0.5);
  expect(lastOf(streamLog, 'phase')).toBe('streaming');
  host.frame(0.6); // 1.1 s since the chunk
  expect(lastOf(streamLog, 'phase')).toBe('stalled');
  expect(lastOf(streamLog, 'stalledMs')).toBeGreaterThan(1000);
  host.setScene(streamScene('streaming')); // a new scene = a new chunk
  host.frame(0.016);
  expect(lastOf(streamLog, 'phase')).toBe('streaming');
  expect(lastOf(streamLog, 'stalledMs')).toBeLessThan(100);
  host.setScene(streamScene('settled'));
  host.frame(5);
  expect(lastOf(streamLog, 'phase')).toBe('settled');
  expect(lastOf(streamLog, 'stalledMs')).toBe(0);
});

test('Stream VM: tokenRate grows with the flow and fades without it, 0..1', async () => {
  const { host, streamLog } = await setup({}, { name: 'base', artboards: ['Button'], stream: true });
  const rates = [];
  for (let k = 0; k < 20; k++) {
    host.setScene(streamScene('streaming'));
    host.frame(0.05); // 20 chunks/s
    rates.push(lastOf(streamLog, 'tokenRate') as number);
  }
  expect(rates[19]).toBeGreaterThan(rates[0]!);
  expect(rates[19]).toBeGreaterThan(0.7);
  expect(Math.max(...rates)).toBeLessThanOrEqual(1);
  host.frame(0.05);
  host.frame(1);
  expect(lastOf(streamLog, 'tokenRate') as number).toBeLessThan(0.05);
});

test('patched fires once on the front of justPatched; a kit without Stream or patched runs without errors', async () => {
  const mk = (justPatched: boolean) => streamScene('streaming', [node('a', { x: 0, y: 0, w: 10, h: 10 }, { justPatched })]);
  const { host, fired } = await setup({}, { name: 'base', artboards: ['Button'], patched: true, stream: true });
  host.setScene(mk(false));
  host.frame(0);
  host.setScene(mk(true));
  host.setScene(mk(true)); // the same node again: no second flash
  host.frame(0);
  expect(fired.filter((f) => f.startsWith('patched'))).toHaveLength(1);
  host.setScene(mk(false));
  host.setScene(mk(true));
  expect(fired.filter((f) => f.startsWith('patched'))).toHaveLength(2);
  const bare = await setup();
  bare.host.setScene(mk(false));
  bare.host.setScene(mk(true));
  bare.host.frame(0.1);
  expect(bare.fired.filter((f) => f.startsWith('patched'))).toHaveLength(0);
});

test('word reveal: a streaming Text shows whole words in step with time; settled, reduced motion and a Button show it all', async () => {
  const text = 'one two three four five six seven eight';
  const scene = (phase: NonNullable<Scene['stream']>['phase'], t = text) =>
    streamScene(phase, [node('t', { x: 0, y: 0, w: 90, h: 10 }, { primitive: 'Text', props: { text: t } })]);
  const file: FakeFile = { name: 'base', artboards: ['Text'], strings: ['text'] };
  const { host, draws } = await setup({ reducedMotion: false }, file);
  host.setScene(scene('streaming'));
  host.frame(0);
  expect(draws.at(-1)!.label).toBe('');
  host.frame(0.1); // 4 words at 40 words/s: half of the 8
  expect(draws.at(-1)!.label).toBe('one two three four');
  host.setScene(scene('streaming', `${text} nine ten`)); // grown: what is shown stays
  host.frame(0);
  expect(draws.at(-1)!.label).toBe('one two three four');
  host.setScene(scene('settled', `${text} nine ten`));
  host.frame(0.016);
  expect(draws.at(-1)!.label).toBe(`${text} nine ten`);
  host.setScene(scene('streaming', `${text} nine ten`)); // same text again: all there
  host.frame(0.016);
  expect(draws.at(-1)!.label).toBe(`${text} nine ten`);
  const reduced = await setup({ reducedMotion: true }, file);
  reduced.host.setScene(scene('streaming'));
  reduced.host.frame(0);
  expect(reduced.draws.at(-1)!.label).toBe(text);
});
