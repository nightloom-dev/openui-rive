// <openui-rive> on minimal DOM stand-ins: it mounts on connect (default kit and runtime are stand-ins here), streams `src`,
// sends host actions as `action` events, and destroys on disconnect.
import { expect, test, vi } from 'vitest';
import { fakeRive } from './fake-rive';

const f = fakeRive();
const riv = f.riv({ name: 'k', artboards: ['Text', 'Button', 'Fallback'] });
vi.mock('@rive-app/webgl2-advanced', () => ({ default: () => Promise.resolve(f.rive) }));
vi.mock('../../src/kit-default', () => ({ defaultKit: async () => ({ riv, metrics: { unitsPerEm: 1000, advances: {}, fallback: 500, styles: {} } }) }));

class Fake extends EventTarget {
  attrs = new Map<string, string>();
  children: unknown[] = [];
  style = { display: '' };
  ownerDocument = { createElement: () => f.canvas };
  getAttribute = (n: string) => this.attrs.get(n) ?? null;
  append = (c: unknown) => this.children.push(c);
  replaceChildren = () => (this.children = []);
}
Object.assign(globalThis, { getComputedStyle: () => ({ display: 'inline' }), HTMLElement: Fake, CustomEvent: class extends Event { detail: unknown; constructor(t: string, i: { detail: unknown }) { super(t); this.detail = i.detail; } } });
let Ctor: (new () => Fake & Record<string, any>) | undefined; // eslint-disable-line @typescript-eslint/no-explicit-any
Object.assign(globalThis, { customElements: { get: () => undefined, define: (_: string, c: typeof Ctor) => (Ctor = c) } });

test('connect mounts, src is streamed, disconnect destroys', async () => {
  const real = fetch; // yoga loads its wasm through fetch too
  vi.stubGlobal('fetch', (u: string, ...r: unknown[]) => (u === '/answer.txt' ? new Response('root = Stack([a])\na = TextContent("hi")\n') : (real as (...a: unknown[]) => unknown)(u, ...r)));
  await import('../../src/web');
  const el = new Ctor!();
  el.attrs.set('src', '/answer.txt');
  el.connectedCallback();
  expect(el.children).toHaveLength(1);
  const ui = await el.ui;
  await vi.waitFor(() => expect(ui.host.stats().instances).toBeGreaterThan(0));
  const before = f.deleted();
  el.disconnectedCallback();
  await vi.waitFor(() => expect(f.deleted()).toBeGreaterThan(before));
  expect(el.ui).toBeUndefined();
});

test('element keeps a display set by user CSS', async () => {
  const real = globalThis.getComputedStyle;
  Object.assign(globalThis, { getComputedStyle: () => ({ display: 'flex' }) });
  vi.stubGlobal('fetch', () => new Response('root = Stack([a])\na = TextContent("hi")\n'));
  await import('../../src/web');
  const el = new Ctor!();
  el.connectedCallback();
  expect(el.style.display).toBe('');
  el.disconnectedCallback();
  Object.assign(globalThis, { getComputedStyle: real });
});

test('element is block by default, and a disconnect before mount resolves raises no error', async () => {
  vi.stubGlobal('fetch', () => new Response('root = Stack([a])\na = TextContent("hi")\n'));
  await import('../../src/web');
  const el = new Ctor!();
  el.attrs.set('src', '/answer.txt');
  const errors: unknown[] = [];
  el.addEventListener('error', (e) => errors.push(e));
  el.connectedCallback();
  expect(el.style.display).toBe('block');
  const ui = el.ui;
  el.disconnectedCallback();
  await ui;
  await new Promise((r) => setTimeout(r, 20));
  expect(errors).toEqual([]);
});
