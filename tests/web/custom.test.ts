// The host's `Custom` node on the real Rive runtime (Node: no canvas, so the renderer and `draw` are stubs; the state
// machine, view model and pointer path are the runtime's own). Rating.riv: a press on star N writes `rating` = N.
import { readFileSync } from 'node:fs';
import type { File, RiveCanvas, ViewModelInstance } from '@rive-app/webgl2-advanced';
import { expect, test } from 'vitest';
import { RATING } from '../../kits/kitgen/components';
import type { HostEvent, Scene, SceneNode } from '../../src/contracts';
import { createHost, CustomRegistry, loadKit } from '../../src/modules/web';
import { riveNode } from '../kits/rive-node';

const bytes = (p: string) => new Uint8Array(readFileSync(new URL(p, import.meta.url)));
const metrics = JSON.parse(readFileSync(new URL('../../kits/blueprint.metrics.json', import.meta.url), 'utf8'));

async function setup(opts: { focused?: string; reducedMotion?: boolean } = {}, riv = 'Rating.riv', name = 'Rating', onEvent?: (host: ReturnType<typeof createHost>) => void, preload = true) {
  const real = await riveNode();
  const events: HostEvent[] = [];
  const vmis: ViewModelInstance[] = [];
  const reported: { name: string; properties?: Record<string, number | string | boolean> }[] = [];
  const queue: typeof reported = []; // events of the next advances, one per advance
  let draws = 0;
  // Only what cannot run in Node is replaced: the renderer, `draw`, and (to inject a Rive Event, the builder cannot make
  // one) the event list of a state machine; the .riv is loaded and run by the real runtime.
  const rive = new Proxy(real, {
    get: (t, k) => {
      if (k === 'makeRenderer') return () => ({ clear() {}, flush() {}, save() {}, restore() {}, transform() {}, delete() {} });
      if (k === 'requestAnimationFrame') return () => 1; // time only through host.frame(dt)
      if (k === 'cancelAnimationFrame') return () => {};
      if (k === 'StateMachineInstance') {
        return function (def: never, ab: never) {
          const sm = new t.StateMachineInstance(def, ab);
          const advance = sm.advance.bind(sm); // like the runtime: events live until the next advance
          return Object.assign(sm, { advance: (dt: number) => { reported.length = 0; reported.push(...queue.splice(0, 1)); return advance(dt); }, reportedEventCount: () => reported.length, reportedEventAt: (i: number) => reported[i] });
        };
      }
      return Reflect.get(t, k);
    },
  }) as RiveCanvas;
  const raw = await real.load(bytes(`../../kits/components/${riv}`));
  const file = new Proxy(raw, {
    get: (t, k) => {
      const v = Reflect.get(t, k);
      if (k === 'artboardByName') return (n: string) => Object.assign(t.artboardByName(n), { draw: () => draws++ });
      if (k === 'defaultArtboardViewModel') {
        return (ab: unknown) => {
          const vm = t.defaultArtboardViewModel(ab as never);
          return new Proxy(vm, { get: (vt, vk) => (vk === 'instance' ? () => { const i = vt.instance(); vmis.push(i); return i; } : Reflect.get(vt, vk) as unknown) });
        };
      }
      return typeof v === 'function' ? v.bind(t) : v;
    },
  }) as File;
  const registry = new CustomRegistry();
  if (preload) registry.add(file, { name });
  const kit = await loadKit(rive, { riv: bytes('../../kits/blueprint.riv'), metrics });
  const canvas = Object.assign(new EventTarget(), { width: 0, height: 0, style: {}, getBoundingClientRect: () => ({ left: 0, top: 0 }), setPointerCapture() {} });
  const host: ReturnType<typeof createHost> = createHost(canvas as unknown as HTMLCanvasElement, { rive, kit, dpr: 1, custom: registry, reducedMotion: opts.reducedMotion, core: { dispatch: (e) => { events.push(e); onEvent?.(host); }, focusedKey: () => opts.focused ?? null } });
  const pointer = (type: string, x: number, y: number) => canvas.dispatchEvent(Object.assign(new Event(type), { clientX: x, clientY: y, pointerId: 1, button: 0 }));
  return { host, events, vmis, reported, emit: (e: (typeof reported)[number]) => queue.push(e), pointer, registry, file, draws: () => draws };
}

const W = RATING.width * 2, H = RATING.height * 2; // the artboard at scale 2
const custom = (rect = { x: 0, y: 0, w: W, h: H }, props: SceneNode['props'] = { rating: 0, label: 'Q' }, component = 'Rating'): Scene =>
  ({ width: W, height: H, nodes: [{ key: 'r', primitive: 'Custom', rect, z: 0, props, custom: { component, artboard: component } }] });

test('a press on a Rating star, scaled by Fit.contain into a larger rect, becomes vmChange', async () => {
  const { host, events, pointer, draws } = await setup();
  host.setScene(custom()); // artboard in a rect twice its size: scale 2
  host.frame(0.016);
  expect(draws()).toBe(1);
  const [x, y] = RATING.centers[2]!;
  pointer('pointerdown', x * 2, y * 2);
  pointer('pointerup', x * 2, y * 2);
  host.frame(0.016);
  expect(events).toEqual([{ type: 'dismiss' }, { type: 'vmChange', key: 'r', prop: 'rating', value: 3 }]);
  host.frame(0.016);
  expect(events).toHaveLength(2); // once per change, no focus / click events for a node without a role
});

test('a press on a Custom node closes menus and blurs the focused field like a press on empty canvas', async () => {
  const { host, events, pointer } = await setup({ focused: 'f' });
  host.setScene(custom());
  host.frame(0.016);
  pointer('pointerdown', 5, 5);
  expect(events.slice(0, 2)).toEqual([{ type: 'dismiss' }, { type: 'blur', key: 'f' }]);
});

test('Fit.contain: a wide rect centres the artboard, a press in the empty side misses', async () => {
  const { host, events, pointer } = await setup();
  host.setScene(custom({ x: 0, y: 0, w: W + 120, h: H })); // scale 2, 60 px margin each side
  host.frame(0.016);
  const [x, y] = RATING.centers[3]!;
  pointer('pointerdown', 10, y * 2); // margin
  pointer('pointerup', 10, y * 2);
  host.frame(0.016);
  expect(events.filter((e) => e.type === 'vmChange')).toEqual([]);
  pointer('pointerdown', 60 + x * 2, y * 2);
  pointer('pointerup', 60 + x * 2, y * 2);
  host.frame(0.016);
  expect(events).toContainEqual({ type: 'vmChange', key: 'r', prop: 'rating', value: 4 });
});

test('a value written from Core is not echoed back as vmChange, a later press still is', async () => {
  const { host, events, pointer } = await setup();
  host.setScene(custom());
  host.frame(0.016);
  host.setScene(custom(undefined, { rating: 2, label: 'Q' }));
  host.frame(0.016);
  host.frame(0.016);
  expect(events).toEqual([]);
  const [x, y] = RATING.centers[4]!;
  pointer('pointerdown', x * 2, y * 2);
  pointer('pointerup', x * 2, y * 2);
  host.frame(0.016);
  expect(events).toEqual([{ type: 'dismiss' }, { type: 'vmChange', key: 'r', prop: 'rating', value: 5 }]);
});

test('a Rive Event of the state machine becomes vmEvent with its properties', async () => {
  const { host, events, emit } = await setup();
  host.setScene(custom());
  host.frame(0.016);
  emit({ name: 'rated', properties: { stars: 3 } });
  host.frame(0.016);
  host.frame(0.016);
  expect(events).toEqual([{ type: 'vmEvent', key: 'r', event: 'rated', payload: { stars: 3 } }]);
});

test('a synchronous Core reaction to vmEvent (setScene) cannot delete instances the frame is still drawing', async () => {
  const { host, events, emit, draws } = await setup({}, 'Rating.riv', 'Rating', (h) => h.setScene({ width: W, height: H, nodes: [] }));
  const two = (): Scene => ({ width: W, height: H, nodes: ['r', 's'].map((key) => ({ ...custom().nodes[0]!, key })) });
  host.setScene(two());
  host.frame(0.016);
  const before = draws();
  emit({ name: 'rated' });
  emit({ name: 'rated' }); // one per node
  expect(() => host.frame(0.016)).not.toThrow();
  expect(draws() - before).toBe(2); // both drawn before the first event reached Core
  expect(events.map((e) => e.type === 'vmEvent' && e.key)).toEqual(['r', 's']);
});

test('reducedMotion: a Rive Event in the first frame of a Custom is not lost to the enter advance', async () => {
  const { host, events, emit } = await setup({ reducedMotion: true });
  host.setScene(custom());
  emit({ name: 'rated' });
  host.frame(0.016);
  expect(events).toEqual([{ type: 'vmEvent', key: 'r', event: 'rated' }]);
});

test('a view model trigger fired inside the file becomes vmEvent; the host itself fires none', async () => {
  const { host, events, vmis } = await setup({}, '../blueprint.riv', 'Button'); // its VM has the triggers enter and exit
  host.setScene(custom(undefined, { label: 'x' }, 'Button'));
  host.frame(0.016);
  host.frame(0.016);
  expect(events).toEqual([]);
  vmis[0]!.trigger('exit').trigger();
  host.frame(0.016);
  expect(events).toEqual([{ type: 'vmEvent', key: 'r', event: 'exit' }]);
  host.frame(0.016);
  expect(events).toHaveLength(1);
});

test('a Custom node whose component has no file in the registry: nothing drawn, no error', async () => {
  const { host, draws } = await setup();
  host.setScene(custom(undefined, {}, 'Missing'));
  host.frame(0.016);
  expect(host.stats()).toMatchObject({ instances: 0, drawn: 0 });
  expect(draws()).toBe(0);
});

test('a file re-added under the same name: the node gets a new instance and the types of the new entry', async () => {
  const { host, registry, file, vmis } = await setup();
  host.setScene(custom());
  host.frame(0.016);
  const before = vmis.length;
  const created = host.stats().created;
  host.setScene(custom());
  expect(host.stats().created).toBe(created); // same entry: kept
  registry.add(file, { name: 'Rating' });
  host.setScene(custom());
  expect(host.stats().created).toBe(created + 1);
  expect(host.stats().instances).toBe(1);
  expect(vmis.length).toBe(before + 1);
});

test('refreshCustom: a node that appeared before its component was added gets an instance; a replaced file is re-instanced', async () => {
  const { host, registry, file, draws } = await setup({}, 'Rating.riv', 'Rating', undefined, false);
  host.setScene(custom());
  host.refreshCustom();
  expect(host.stats().instances).toBe(0); // still unknown
  registry.add(file, { name: 'Rating' });
  host.refreshCustom();
  expect(host.stats()).toMatchObject({ instances: 1, created: 1 });
  host.frame(0.016);
  expect(draws()).toBeGreaterThan(0);
  host.refreshCustom();
  expect(host.stats().created).toBe(1); // nothing changed: no new instance
  registry.add(file, { name: 'Rating' }); // replaced entry
  host.refreshCustom();
  expect(host.stats()).toMatchObject({ instances: 1, created: 2 });
});
