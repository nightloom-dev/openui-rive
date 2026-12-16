// Host logic on a stand-in Rive runtime: time only through host.frame(dt), no rAF. Pixels are checked in e2e
// (e2e/ac-9.spec.ts, e2e/ac-19.spec.ts); here — what the host asks the runtime to do. The kit is loaded by the real
// `loadKit` from stand-in files.
import type { File, RiveCanvas } from '@rive-app/webgl2-advanced';
import { expect, test } from 'vitest';
import type { KitTokens, Scene, SceneNode } from '../../src/contracts';
import { createHost, loadKit, type HostOptions } from '../../src/modules/web';

interface Draw { from: string; label: string; w: number; h: number; tx: number; ty: number; clip: number[] | null }

/** A stand-in .riv: `artboards` (each with a VM that has `label` and, if `triggers`, `enter` and `exit`) and `tokens`. */
interface FakeFile { name: string; artboards: string[]; triggers?: boolean; tokens?: Partial<KitTokens> }

function fakeRive() {
  const draws: Draw[] = [];
  let deleted = 0;
  const state = { tx: 0, ty: 0, clip: null as number[] | null };
  const renderer = {
    clear: () => draws.splice(0),
    flush() {},
    save() {},
    restore() {},
    transform: (m: { tx: number; ty: number }) => Object.assign(state, { tx: m.tx, ty: m.ty }),
    saveClipRect: (...r: number[]) => (state.clip = r),
    restoreClipRect: () => (state.clip = null),
    delete() {},
  };
  const files = new Map<Uint8Array, unknown>();
  const file = ({ name: fileName, artboards, triggers = true, tokens = {} }: FakeFile) => {
    const props = [{ name: 'label', type: 'string' }, ...(triggers ? ['enter', 'exit'].map((name) => ({ name, type: 'trigger' })) : [])];
    const artboard = (name: string) => {
      const ab = {
        name, width: 0, height: 0, label: '',
        stateMachineCount: () => 0,
        advance() {},
        draw: () => draws.push({ from: `${fileName}/${name}`, label: ab.label, w: ab.width, h: ab.height, tx: state.tx, ty: state.ty, clip: state.clip }),
        bindViewModelInstance() {},
        delete: () => deleted++,
      };
      return ab;
    };
    let bound: ReturnType<typeof artboard>;
    const t = tokens as Record<string, number>;
    return {
      artboardCount: () => artboards.length,
      artboardByIndex: (i: number) => artboard(artboards[i]!),
      artboardByName: (name: string) => (bound = artboard(name)),
      defaultArtboardViewModel: () => ({
        getProperties: () => props,
        instance: () => {
          const ab = bound;
          return { string: () => ({ set value(v: string) { ab.label = v; } }), trigger: () => ({ trigger() {} }), unref() {} };
        },
      }),
      viewModelByName: (n: string) => (n === 'Tokens' ? { defaultInstance: () => ({ number: (k: string) => (k in t ? { value: t[k] } : null), unref() {} }) } : null),
      unref() {},
    };
  };
  class Mat2D { xx = 1; xy = 0; yx = 0; yy = 1; tx = 0; ty = 0; delete() {} }
  const rive = {
    makeRenderer: () => renderer, Mat2D, requestAnimationFrame: () => 1, cancelAnimationFrame() {},
    load: async (riv: Uint8Array) => files.get(riv) as File,
  } as unknown as RiveCanvas;
  /** Bytes that the stand-in `rive.load` turns into this file. */
  const riv = (f: FakeFile) => {
    const bytes = new Uint8Array(1);
    files.set(bytes, file(f));
    return bytes;
  };
  const canvas = Object.assign(new EventTarget(), { width: 0, height: 0, style: {} });
  return { rive, riv, canvas, draws, deleted: () => deleted };
}

const metrics = { unitsPerEm: 1000, advances: {}, fallback: 500, styles: {} };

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

test('kit without enter/exit triggers: a removed node is destroyed at once, not after exitMs', async () => {
  for (const triggers of [true, false]) {
    const { host, deleted } = await setup({}, { name: 'base', artboards: ['Button'], triggers });
    host.setScene({ width: 100, height: 100, nodes: [node('a', { x: 0, y: 0, w: 10, h: 10 }), node('b', { x: 0, y: 20, w: 10, h: 10 })] });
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
  expect(kit.first).toMatchObject({ tx: 15, w: 31 / 1.5 });
  expect(kit.path[0]).toBeGreaterThan(15);
  expect(kit.path[0]).toBeLessThan(15 + 30); // glides, does not jump the 300 device px
  expect(kit.path.every(Number.isInteger)).toBe(true);
  expect(kit.last).toMatchObject({ tx: 315, w: 31 / 1.5 });
  const stiff = await at({ springStiffness: 600, springDamping: 49 }); // read from the kit's Tokens by loadKit
  expect(stiff.path[5]).toBeGreaterThan(kit.path[5]! + 20);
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
