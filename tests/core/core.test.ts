import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sceneProblems, type LibrarySpec, type Scene } from '../../src/contracts/index';
import { createCore as fromIndex } from '../../src/index';
import { stubKit } from '../../src/modules/core/layout/index';
import type { ComponentFn, Ctx, El } from '../../src/modules/core/types';
import { createCore } from '../../src/modules/core/index';

const T1 = [
  '$sel = "a"',
  'root = Stack([head, TextContent($sel), md, btns, note, Chart([1, 2])])',
  'head = Card([CardHeader("Order", "test"), TextContent("Line with «quotes» and \\"escaping\\"")])',
  'md = MarkDownRenderer("# Heading **bold** and text")',
  'note = Separator()',
  'btns = Buttons([save, pick])',
  'save = Button("Save", @ToAssistant("Save order"))',
  'pick = Button("Pick B", @Set($sel, "b"))',
  '',
].join('\n');

const FORM = [
  '$q = "init"',
  'root = Stack([Input("q", "bound", "text", null, $q), Form("f", Buttons([Button("Send", @ToAssistant("send"))]), [FormControl("E", Input("email", "inform", "text"))]), Input("email", "loose", "text"), Input("other", "o2", "text")])',
  '',
].join('\n');

const cut = (s: string, sizes: number[]) => {
  const out: string[] = [];
  for (let i = 0, k = 0; i < s.length; k++) { const n = sizes[k % sizes.length]!; out.push(s.slice(i, i + n)); i += n; }
  return out;
};
const byLabel = (s: Scene, label: string) => s.nodes.find((n) => n.label === label)!;
const input = (c: ReturnType<typeof createCore>, label: string) => byLabel(c.layout(400), label);
const done = (program = T1) => { const c = createCore(); c.reset(program); return c; };
const click = (c: ReturnType<typeof createCore>, label: string) => c.dispatch({ type: 'click', key: byLabel(c.layout(400), label).key });
const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
const fixtureLib = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../conformance/fixtures/1.0/library.json'), 'utf8')) as LibrarySpec;

// Test Slider override to exercise the change -> on.change routing path
vi.mock('../../src/modules/core/components/index', async (orig) => {
  const m = await orig<typeof import('../../src/modules/core/components/index')>();
  const Slider: ComponentFn = (el, ctx) => {
    const f = ctx.field(el, String(el.props.name));
    return { id: '', primitive: 'Slider', role: 'slider', props: { value: String(f.value) }, on: { change: (v) => f.set(v) } };
  };
  // Separator excluded intentionally so the Fallback test (in spec, missing from registry) stays independent of implemented components
  const registry = Object.fromEntries(Object.entries(m.registry).filter(([k]) => k !== 'Separator'));
  return { ...m, renderElement: (el: El, ctx: Ctx) => m.renderElement(el, ctx, { ...registry, Slider }) };
});

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('createCore', () => {
  it('exported from both module index and package index', () => {
    expect(fromIndex).toBe(createCore);
  });

  it('T1 chunked: scenes stay valid, keys stay stable, final matches reset(full)', () => {
    // chunk sizes 1 and 7 split mid-line and mid-string-literal
    for (const sizes of [[1], [7], [3, 11, 2], [40]]) {
      const c = createCore({ ghosts: false }); // Ghost -> node replacement with same prefix is tested in ghosts.test.ts
      const seen = new Map<string, string>();
      for (const chunk of cut(T1, sizes)) {
        c.push(chunk);
        const scene = c.layout(400);
        expect(sceneProblems(scene)).toEqual([]);
        for (const [k, p] of seen) expect(scene.nodes.find((n) => n.key === k)?.primitive, `${k} disappeared/changed`).toBe(p);
        for (const n of scene.nodes) if (!seen.has(n.key)) seen.set(n.key, n.primitive);
      }
      c.end();
      expect(c.layout(400)).toEqual(done().layout(400));
    }
  });

  it('errors(): empty before end(), unknown-component after, returns copy; reset clears; junk/truncation never throw', () => {
    const c = createCore();
    c.push(T1);
    c.layout(400);
    expect(c.errors()).toEqual([]);
    c.end();
    expect(c.errors().map((e) => e.code)).toContain('unknown-component');
    expect(c.errors()).not.toBe(c.errors());
    expect(c.layout(400).nodes.some((n) => n.primitive === 'Fallback')).toBe(true);
    c.reset('root = Stack([TextContent("ok")])\n');
    expect(c.errors()).toEqual([]);
    for (const junk of ['}{ ))) ===', 'root = Stack([Text("cutoff', '\u0000\uD800 root =', '']) {
      const j = createCore();
      j.push(junk);
      expect(() => j.layout(300)).not.toThrow();
      j.end();
      expect(sceneProblems(j.layout(300))).toEqual([]);
      expect(() => j.errors()).not.toThrow();
    }
  });

  it('click: @Set updates state() and scene; ToAssistant, OpenUrl, custom, and action-less buttons behave correctly', () => {
    const c = createCore({ library: fixtureLib });
    c.reset('root = Stack([copy, Button("One")])\ncopy = Button("Copy", @CopyToClipboard("hello"))\n');
    const custom = vi.fn();
    c.onHostAction(custom);
    click(c, 'Copy');
    click(c, 'One'); // no action: emits nothing
    expect(custom.mock.calls).toEqual([[{ action: 'CopyToClipboard', args: [{ text: 'hello' }], event: expect.objectContaining({ type: 'CopyToClipboard', params: { text: 'hello' }, humanFriendlyMessage: '' }) }]]);

    const d = createCore();
    d.reset(T1 + 'docs = Button("Docs", @OpenUrl("https://example.com"))\nmore = Stack([docs, Button("Plain")])\n');
    d.push('');
    const host = vi.fn();
    d.onHostAction(host);
    const before = d.layout(400);
    const wake = vi.fn();
    d.onChange(wake);
    d.dispatch({ type: 'click', key: byLabel(before, 'Pick B').key });
    expect(d.state().$sel).toBe('b');
    expect(wake).toHaveBeenCalled();
    const after = d.layout(400);
    expect(after).not.toBe(before);
    expect(JSON.stringify(after)).not.toEqual(JSON.stringify(before));
    click(d, 'Save');
    expect(host.mock.calls).toEqual([[{ action: 'ToAssistant', args: ['Save order', undefined], event: expect.objectContaining({ type: 'continue_conversation', humanFriendlyMessage: 'Save order' }) }]]);
    const o = createCore();
    o.reset('root = Stack([Button("Docs", @OpenUrl("https://example.com"))])\n');
    o.onHostAction(host);
    click(o, 'Docs');
    expect(host).toHaveBeenLastCalledWith({ action: 'OpenUrl', args: ['https://example.com'], event: expect.objectContaining({ type: 'open_url', params: { url: 'https://example.com' }, humanFriendlyMessage: '' }) });
  });

  it('setKit updates rects; unchanged layout returns cached object; onChange is synchronous', () => {
    const c = done();
    const a = c.layout(400);
    expect(c.layout(400)).toBe(a);
    expect(c.layout(300)).not.toBe(a);
    const wake = vi.fn(() => void c.layout(400)); // listener re-layouts immediately
    c.onChange(wake);
    c.setKit(stubKit({ space: 12, textScale: 1.5 }));
    expect(wake).toHaveBeenCalledTimes(1);
    const b = c.layout(400);
    expect(b.nodes.map((n) => n.rect)).not.toEqual(a.nodes.map((n) => n.rect));
    expect(c.layout(400)).toBe(b);
    c.push(' ');
    expect(wake).toHaveBeenCalledTimes(2);
  });

  it('onChange: single call per push with no recursion if listener calls layout(); end() and unsubscribe', () => {
    const c = createCore();
    let depth = 0, max = 0, calls = 0;
    const off = c.onChange(() => { calls++; max = Math.max(max, ++depth); c.layout(400); depth--; });
    c.push('$x = "a"\n');
    expect(calls).toBe(1);
    c.push('root = Stack([TextContent($x)])\n');
    c.end();
    expect(calls).toBe(3);
    expect(max).toBe(1);
    off();
    c.push(' ');
    expect(calls).toBe(3);
  });

  it('Input: selectionEnd from input HostEvent propagates to props; omitted behaves as before', () => {
    const c = createCore();
    c.reset('root = Stack([Input("p", "P", "text", null, "hello world")])\n');
    const key = input(c, 'P').key;
    expect(input(c, 'P').props).not.toHaveProperty('selectionEnd');
    c.dispatch({ type: 'input', key, value: 'hello world', caret: 2, selectionEnd: 5 });
    expect(input(c, 'P').props).toMatchObject({ caret: 2, selectionEnd: 5 });
    c.dispatch({ type: 'input', key, value: 'hello', caret: 2, selectionEnd: 50 });
    expect(input(c, 'P').props.selectionEnd).toBe(5); // clamped to text length
    c.dispatch({ type: 'input', key, value: 'hello', caret: 3 });
    expect(input(c, 'P').props).not.toHaveProperty('selectionEnd');
    expect(input(c, 'P').props.caret).toBe(3);
  });

  it('Ctx.local: keyed by componentId, survives re-renders and setKit, cleared by reset()', () => {
    const c = createCore();
    const prog = '$p = "init"\n$r = "init"\nroot = Stack([Input("p", "P", "text", null, $p), Input("r", "R", "text", null, $r)])\n';
    c.reset(prog);
    expect(input(c, 'P').props.caret).toBe(4);
    c.dispatch({ type: 'input', key: input(c, 'P').key, value: 'zz', caret: 1 });
    c.setKit(stubKit({ space: 4 }));
    expect(input(c, 'P').props).toMatchObject({ text: 'zz', caret: 1 });
    expect(input(c, 'R').props.caret).toBe(4); // different componentId has its own state
    c.reset(prog);
    expect(input(c, 'P').props).toMatchObject({ text: 'init', caret: 4 });
  });

  it('Ctx.local: Select retains open state across re-renders', () => {
    const c = createCore();
    c.reset('root = Stack([Select("s", [SelectItem("One", "1")], "pick")])\n');
    c.dispatch({ type: 'click', key: byLabel(c.layout(400), 'pick').key });
    c.setKit(stubKit({ space: 3 }));
    expect(c.layout(400).nodes.some((n) => n.primitive === 'MenuItem')).toBe(true);
  });

  it('Ctx.field: $binding; form field is scoped to its form, same-named input outside is unaffected', () => {
    const c = createCore();
    c.reset(FORM);
    c.dispatch({ type: 'input', key: input(c, 'bound').key, value: 'zz', caret: 2 });
    expect(c.state().$q).toBe('zz');
    const wake = vi.fn();
    c.onChange(wake);
    c.dispatch({ type: 'input', key: input(c, 'inform').key, value: 'a@b', caret: 3 });
    expect(wake).toHaveBeenCalled();
    expect(input(c, 'inform').props.text).toBe('a@b');
    expect(input(c, 'loose').props.text).toBe('');
    expect(input(c, 'o2').props.text).toBe('');
  });

  it('Ctx.children: single element prop (FormControl.input, Form.buttons); non-elements skipped', () => {
    const c = createCore();
    c.reset('root = Stack([Form("f", Buttons([Button("Go", @ToAssistant("go"))]), [FormControl("L", Input("e", "em", "text"))]), "str", 5, null])\n');
    const s = c.layout(400);
    expect(sceneProblems(s)).toEqual([]);
    expect(byLabel(s, 'Go')).toBeDefined();
    expect(byLabel(s, 'em')).toBeDefined();
  });

  it('push triggers onChange; unsubscribe works', () => {
    const c = createCore();
    const wake = vi.fn();
    const off = c.onChange(wake);
    c.push('root = Stack([])');
    expect(wake).toHaveBeenCalledTimes(1);
    off();
    c.push(' ');
    expect(wake).toHaveBeenCalledTimes(1);
  });

  it('focus/blur update focusedKey and notify onChange; unknown keys do not throw', () => {
    const c = done();
    const key = byLabel(c.layout(400), 'Save').key;
    const wake = vi.fn();
    c.onChange(wake);
    c.dispatch({ type: 'focus', key });
    expect(c.focusedKey()).toBe(key);
    expect(wake).toHaveBeenCalledTimes(1);
    c.dispatch({ type: 'blur', key });
    expect(c.focusedKey()).toBeNull();
    c.dispatch({ type: 'focus', key });
    c.dispatch({ type: 'blur', key: 'other' });
    expect(c.focusedKey()).toBe(key); // blur on a different key does not clear focus
    c.reset(T1);
    expect(c.focusedKey()).toBeNull();
    for (const type of ['click', 'focus', 'blur'] as const) expect(() => c.dispatch({ type, key: 'no/such' })).not.toThrow();
    expect(() => c.dispatch({ type: 'input', key: 'none', value: 'x', caret: 0 })).not.toThrow();
    expect(() => c.dispatch({ type: 'change', key: 'none', value: 1 })).not.toThrow();
  });

  it('Select: clicking an item writes its value to $binding', () => {
    const c = createCore();
    c.reset('$v = "1"\nroot = Stack([Select("s", [SelectItem("1", "One"), SelectItem("2", "Two")], "pick", null, $v)])\n');
    click(c, 'One'); // open
    click(c, 'Two');
    expect(c.state().$v).toBe('2');
  });

  it('change event reaches node on.change handler', () => {
    const c = createCore();
    c.reset('$v = [1]\nroot = Stack([Slider("s", "continuous", 0, 9, 1, [1], "L", null, $v)])\n');
    const key = c.layout(400).nodes.find((n) => n.primitive === 'Slider')!.key;
    c.dispatch({ type: 'change', key, value: 7 });
    expect(c.state().$v).toBe(7);
  });

  it('applyPatch: buffers until done then merges statements; onChange fires; subsequent push is not lost', () => {
    const c = done('root = Stack([TextContent("a")])\n');
    const before = c.layout(400);
    const wake = vi.fn();
    c.onChange(wake);
    c.applyPatch('root = Stack([TextContent("b")', false);
    expect(wake).toHaveBeenCalledTimes(1); // phase transitions settled -> streaming
    expect(c.layout(400).nodes).toEqual(before.nodes);
    c.applyPatch('])\n', true);
    expect(wake).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(c.layout(400))).toContain('"b"');
    // text ended with "\n": next line does not merge into previous
    const d = createCore();
    d.push('root = Stack([a, c])\na = TextContent("A")\n');
    d.applyPatch('b = TextContent("B")', true);
    d.push('c = TextContent("C")\n');
    d.end();
    expect(d.layout(400).nodes.map((n) => n.props.text)).toEqual(['A', 'C']);
    // text ended mid-statement: subsequent push continues the line
    const e = createCore();
    e.push('root = Stack([a])\na = TextCon');
    e.applyPatch('', true);
    e.push('tent("A")\n');
    e.end();
    expect(e.layout(400).nodes.map((n) => n.props.text)).toEqual(['A']);
  });

  it('action failure: [] before end(), runtime-error after, notifies onChange, reset clears', async () => {
    const c = createCore();
    c.push('root = Stack([Button("Go", "x")])\n');
    const wake = vi.fn();
    c.onChange(wake);
    c.dispatch({ type: 'click', key: byLabel(c.layout(400), 'Go').key });
    wake.mockClear();
    await flush();
    expect(wake).toHaveBeenCalled();
    expect(c.errors()).toEqual([]);
    c.end();
    expect(c.errors().map((e) => e.code)).toEqual(['runtime-error']);
    c.reset('root = Stack([TextContent("ok")])\n');
    expect(c.errors()).toEqual([]);
  });

  it('reset: old program handlers are inaccessible before layout()', () => {
    const c = createCore();
    c.reset('root = Stack([Button("Save", @ToAssistant("old"))])\n');
    const key = byLabel(c.layout(400), 'Save').key;
    const host = vi.fn();
    c.onHostAction(host);
    c.reset('root = Stack([Button("Save", @ToAssistant("new"))])\n');
    c.dispatch({ type: 'click', key });
    expect(host).not.toHaveBeenCalled();
  });

  it('listener error does not block other listeners or become a program error', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const unhandled: unknown[] = [];
    const onUnh = (e: unknown) => unhandled.push(e);
    process.on('unhandledRejection', onUnh);
    try {
      const c = done();
      const key = byLabel(c.layout(400), 'Pick B').key;
      const save = byLabel(c.layout(400), 'Save').key;
      const good = vi.fn();
      const goodHost = vi.fn();
      c.onChange(() => { throw new Error('sub'); });
      c.onChange(good);
      c.onHostAction(() => { throw new Error('host'); });
      c.onHostAction(goodHost);
      c.push('\n');
      expect(good).toHaveBeenCalledTimes(1);
      good.mockClear();
      expect(() => c.dispatch({ type: 'click', key })).not.toThrow();
      await flush();
      expect(c.state().$sel).toBe('b');
      expect(good).toHaveBeenCalled();
      c.dispatch({ type: 'click', key: save });
      await flush();
      expect(goodHost).toHaveBeenCalledTimes(1);
      c.end();
      expect(c.errors().map((e) => e.code)).not.toContain('runtime-error');
      expect(unhandled).toEqual([]);
      expect(spy).toHaveBeenCalled();
    } finally {
      process.off('unhandledRejection', onUnh);
    }
  });

  it('reset disposes old runtime: Query timers and late responses do not trigger onChange or tool calls', async () => {
    vi.useFakeTimers();
    let release!: (v: unknown) => void;
    const calls = vi.fn();
    const c = createCore({ tools: {
      slow: () => new Promise((r) => { release = r; }),
      tick: async () => (calls(), { n: 1 }),
    } });
    c.reset('$r = Query("slow", {}, {v: "def"})\n$t = Query("tick", {}, {n: 0}, 1)\nroot = Stack([TextContent(r.v)])\n');
    c.layout(400);
    await vi.advanceTimersByTimeAsync(2500);
    const before = calls.mock.calls.length;
    expect(before).toBeGreaterThan(1);
    c.reset();
    c.layout(400);
    const wake = vi.fn();
    c.onChange(wake);
    release({ v: 'late' });
    await vi.advanceTimersByTimeAsync(5000);
    expect(wake).not.toHaveBeenCalled();
    expect(calls.mock.calls.length).toBe(before);
  });

  it('query error: errors() after end() re-renders and reports it; empty before end()', async () => {
    const boom = { boom: async () => { throw new Error('failed'); } };
    const c = createCore({ tools: boom });
    c.push('$r = Query("boom", {}, {})\nroot = Stack([TextContent("x")])\n');
    c.layout(400);
    await flush();
    c.layout(400);
    expect(c.errors()).toEqual([]);
    c.end();
    await vi.waitFor(() => expect(c.errors().map((e) => e.code)).toContain('tool-error'));
  });

  it('Core implements the interface', () => {
    expect(createCore().layout(100)).toEqual({ width: 100, height: 0, nodes: [], stream: { phase: 'idle' } });
  });
});
