// `mount` (openui-rive/web) on the stand-in Rive runtime: what reaches Core and the host, streams, hot-swap, destroy.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { afterEach, expect, test, vi } from 'vitest';
import { mount, RIVE_VERSION, type MountOptions } from '../../src/web';
import { fakeRive, type FakeFile } from './fake-rive';

const metrics = { unitsPerEm: 1000, advances: {}, fallback: 500, styles: {} };
const kitFile: FakeFile = { name: 'k', artboards: ['Text', 'Button', 'Fallback'] };
const PROGRAM = 'root = Stack([a, b])\na = TextContent("Héllo, café 😀 ✓")\nb = Button("Go", Action([@ToAssistant("hi")]))\n';
const bytes = new TextEncoder().encode(PROGRAM);

async function setup(over: Partial<MountOptions> = {}) {
  const f = fakeRive();
  const ui = await mount(f.canvas as unknown as HTMLCanvasElement, { rive: f.rive, kit: { riv: f.riv(kitFile), metrics }, mirror: false, ...over });
  return { ...f, ui };
}
const texts = (ui: { core: { layout(w: number): { nodes: { props: Record<string, unknown> }[] } } }) => JSON.stringify(ui.core.layout(720).nodes);

test('mount builds Core and the host; feed and end reach the scene', async () => {
  const { ui } = await setup();
  ui.feed(PROGRAM);
  ui.end();
  expect(ui.core.layout(720).nodes.length).toBeGreaterThan(1);
  expect(ui.host.stats()).toMatchObject({ created: ui.core.layout(720).nodes.length });
  ui.destroy();
});

test('a stream cut anywhere, inside a multi-byte character or an emoji, gives the text of a whole one', async () => {
  const { ui } = await setup();
  await ui.stream(new ReadableStream({ start: (c) => (c.enqueue(bytes), c.close()) }));
  const whole = texts(ui);
  expect(whole).toContain('Héllo, café 😀 ✓');
  for (let i = 1; i < bytes.length; i++) {
    await ui.stream(new ReadableStream<Uint8Array>({ start: (c) => (c.enqueue(bytes.slice(0, i)), c.enqueue(bytes.slice(i)), c.close()) }));
    expect(texts(ui), `cut at ${i}`).toBe(whole);
  }
  ui.destroy();
});

test('stream takes an AsyncIterable of strings, and a Response', async () => {
  const { ui } = await setup();
  await ui.stream(new Response(bytes));
  const whole = texts(ui);
  await ui.stream((async function* () { yield PROGRAM.slice(0, 20); yield PROGRAM.slice(20); })());
  expect(texts(ui)).toBe(whole);
  ui.destroy();
});

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

test('a second stream cancels the first: its promise resolves, its source is cancelled, its text is dropped', async () => {
  vi.useFakeTimers();
  const { ui } = await setup();
  let cancelled = false;
  let first!: ReadableStreamDefaultController<string>;
  const one = ui.stream(new ReadableStream<string>({ start: (c) => { first = c; c.enqueue('root = Stack([x])\n'); }, cancel: () => { cancelled = true; } }));
  await vi.advanceTimersByTimeAsync(0); // let the first stream read its chunk
  await ui.stream(new ReadableStream({ start: (c) => (c.enqueue(PROGRAM), c.close()) }));
  await one;
  expect(cancelled).toBe(true);
  expect(() => first.enqueue('a = 1')).toThrow();
  expect(texts(ui)).toContain('Héllo');
  ui.destroy();
});

test('a second stream resolves the first even when its AsyncIterable source hangs, and return()s the iterator', async () => {
  const { ui } = await setup();
  let returned = false;
  const hung: AsyncIterable<string> = {
    [Symbol.asyncIterator]: () => ({
      next: () => new Promise<IteratorResult<string>>(() => {}),
      return: async () => { returned = true; return { done: true as const, value: undefined }; },
    }),
  };
  const one = ui.stream(hung);
  await ui.stream(new ReadableStream({ start: (c) => (c.enqueue(PROGRAM), c.close()) }));
  await one; // hangs forever without the abort race
  expect(returned).toBe(true);
  ui.destroy();
});

test('destroy stops the host and frees the kit; later changes draw nothing', async () => {
  vi.useFakeTimers();
  const { ui, deleted } = await setup();
  await ui.stream(new Response(bytes));
  const before = deleted();
  ui.destroy();
  expect(deleted()).toBeGreaterThan(before); // artboards of the instances
  const created = ui.host.stats().created;
  ui.feed('c = TextContent("late")');
  await vi.advanceTimersByTimeAsync(100); // a frame would have run by now
  expect(ui.host.stats().created).toBe(created);
  ui.destroy(); // twice is fine
});

test('setKit swaps the kit and keeps the scene', async () => {
  const f = fakeRive();
  const ui = await mount(f.canvas as unknown as HTMLCanvasElement, { rive: f.rive, kit: { riv: f.riv(kitFile), metrics }, mirror: false });
  await ui.stream(new Response(bytes));
  const before = texts(ui);
  const instances = ui.host.stats().instances;
  await ui.setKit({ riv: f.riv({ ...kitFile, name: 'alt' }), metrics });
  expect(texts(ui)).toBe(before);
  expect(ui.host.stats().instances).toBe(instances);
  vi.stubGlobal('window', { devicePixelRatio: 1 });
  f.draws.splice(0);
  ui.host.frame(0);
  expect(f.draws.length).toBeGreaterThan(0);
  expect(f.draws.every((d) => d.from.startsWith('alt/'))).toBe(true);
  ui.destroy();
});

test('onAction gets the action of a clicked button', async () => {
  const onAction = vi.fn();
  const { ui } = await setup({ onAction });
  await ui.stream(new Response(bytes));
  const button = ui.core.layout(720).nodes.find((n) => n.primitive === 'Button')!;
  ui.core.dispatch({ type: 'click', key: button.key });
  expect(onAction).toHaveBeenCalledWith(expect.objectContaining({ action: 'ToAssistant', args: expect.arrayContaining(['hi']) }));
  ui.destroy();
});

test('the wasm URL constant is the version of the installed runtime', () => {
  const pkg = JSON.parse(readFileSync(createRequire(import.meta.url).resolve('@rive-app/webgl2-advanced/package.json'), 'utf8')) as { version: string };
  expect(RIVE_VERSION).toBe(pkg.version);
});
