// Host logic on a stand-in Rive runtime: time only through host.frame(dt), no rAF. Pixels are checked in e2e
// (e2e/ac-9.spec.ts, e2e/ac-19.spec.ts); here — what the host asks the runtime to do.
import type { File, RiveCanvas } from '@rive-app/webgl2-advanced';
import { expect, test } from 'vitest';
import type { Scene, SceneNode } from '../../src/contracts';
import { createHost, type HostOptions } from '../../src/modules/web';

interface Draw { label: string; w: number; h: number; tx: number; ty: number; clip: number[] | null }

/** Runtime with one `Button` artboard whose VM has `label` and, if `triggers`, `enter` and `exit`. */
function fakeRive(triggers: boolean) {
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
  const props = [{ name: 'label', type: 'string' }, ...(triggers ? ['enter', 'exit'].map((name) => ({ name, type: 'trigger' })) : [])];
  const artboard = () => {
    const ab = {
      name: 'Button', width: 0, height: 0, label: '',
      stateMachineCount: () => 0,
      advance() {},
      draw: () => draws.push({ label: ab.label, w: ab.width, h: ab.height, tx: state.tx, ty: state.ty, clip: state.clip }),
      bindViewModelInstance() {},
      delete: () => deleted++,
    };
    return ab;
  };
  let bound: ReturnType<typeof artboard>;
  const file = {
    artboardCount: () => 1,
    artboardByIndex: artboard,
    artboardByName: () => (bound = artboard()),
    defaultArtboardViewModel: () => ({
      getProperties: () => props,
      instance: () => {
        const ab = bound;
        return { string: () => ({ set value(v: string) { ab.label = v; } }), trigger: () => ({ trigger() {} }), unref() {} };
      },
    }),
  };
  class Mat2D { xx = 1; xy = 0; yx = 0; yy = 1; tx = 0; ty = 0; delete() {} }
  const rive = { makeRenderer: () => renderer, Mat2D, requestAnimationFrame: () => 1, cancelAnimationFrame() {} };
  const canvas = Object.assign(new EventTarget(), { width: 0, height: 0, style: {} });
  return { rive: rive as unknown as RiveCanvas, file: file as unknown as File, canvas, draws, deleted: () => deleted };
}

const node = (key: string, rect: SceneNode['rect'], over: Partial<SceneNode> = {}): SceneNode =>
  ({ key, primitive: 'Button', rect, z: 0, props: { label: key }, ...over });

function setup(triggers = true, opts: Partial<HostOptions> = {}) {
  const f = fakeRive(triggers);
  const host = createHost(f.canvas as unknown as HTMLCanvasElement, { rive: f.rive, file: f.file, dpr: 1, ...opts });
  return { ...f, host };
}

test('kit without enter/exit triggers: a removed node is destroyed at once, not after exitMs', () => {
  for (const triggers of [true, false]) {
    const { host, deleted } = setup(triggers);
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

test('rect spring with the kit tokens, time only through frame(dt); artboard sized to the snapped rect', () => {
  const at = (tokens?: HostOptions['tokens']) => {
    const { host, draws } = setup(true, { tokens, dpr: 1.5 });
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
  const kit = at();
  // enters at its rect, no glide; both edges snapped: x0 = round(15.45) = 15, x1 = round(45.6) = 46
  expect(kit.first).toMatchObject({ tx: 15, w: 31 / 1.5 });
  expect(kit.path[0]).toBeGreaterThan(15);
  expect(kit.path[0]).toBeLessThan(15 + 30); // glides, does not jump the 300 device px
  expect(kit.path.every(Number.isInteger)).toBe(true);
  expect(kit.last).toMatchObject({ tx: 315, w: 31 / 1.5 });
  const stiff = at({ springStiffness: 600, springDamping: 49 });
  expect(stiff.path[5]).toBeGreaterThan(kit.path[5]! + 20);
});

const column = (n: number, clip?: SceneNode['clip']): Scene => ({
  width: 100,
  height: n * 50,
  nodes: Array.from({ length: n }, (_, i) => node(`n${i}`, { x: 0, y: i * 50, w: 100, h: 40 }, clip ? { clip } : {})),
});
const wheel = (deltaY: number, deltaMode = 0) => Object.assign(new Event('wheel', { cancelable: true }), { deltaY, deltaMode });
const touch = (type: string, clientY: number) => Object.assign(new Event(type, { cancelable: true }), { touches: [{ clientY }] });

test('scroll: wheel and touch move the scene within its height; only visible nodes are drawn', () => {
  const { host, canvas, draws } = setup(true, { height: 200 });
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

test('a scene that fits does not take the wheel from the page', () => {
  const { host, canvas } = setup(true, { height: 2000 });
  host.setScene(column(20));
  host.frame(0);
  const e = wheel(300);
  canvas.dispatchEvent(e);
  expect(e.defaultPrevented).toBe(false);
  host.frame(0);
  expect(host.stats()).toMatchObject({ scrollY: 0, drawn: 20 });
});

test('clip: drawn inside a clip rect in device px that scrolls with the scene; nodes outside their clip are not drawn', () => {
  const { host, canvas, draws } = setup(true, { height: 200, dpr: 2 });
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
