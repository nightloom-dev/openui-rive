import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { HostEvent, LibrarySpec, Scene } from '../../src/contracts/index';
import { createCore } from '../../src/index';
import { fixtureRegistry } from '../../src/modules/core/components/fixtures';
import { registry } from '../../src/modules/core/components/index';
import type { ComponentFn, Ctx, El, VNode } from '../../src/modules/core/types';
import { el, fakeCtx } from './fake-ctx';

// "Boom" button throws on click; "Nest" button invokes a nested dispatch via nest
let nest: (() => void) | undefined;
vi.mock('../../src/modules/core/components/index', async (orig) => {
  const m = await orig<typeof import('../../src/modules/core/components/index')>();
  return {
    ...m,
    renderElement: (e: El, ctx: Ctx, comps: Record<string, ComponentFn>) => {
      const n = m.renderElement(e, ctx, comps);
      const label = e.typeName === 'Button' ? e.props.label : undefined;
      if (label === 'Boom') return { ...n, on: { click: () => { throw new Error('boom'); } } };
      if (label === 'Nest') return { ...n, on: { click: () => nest?.() } };
      return n;
    },
  };
});

const LIB = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../conformance/fixtures/1.0/library.json'), 'utf8')) as LibrarySpec;
const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
const keyOf = (s: Scene, label: string) => s.nodes.find((n) => n.label === label)!.key;
const SEND = 'Buttons([Button("Send", @ToAssistant("go"))])';
const CONTACT = (b = SEND) => `root = Form("contact", ${b}, [FormControl("Email", Input("email", "em", "text"))])\n`;

/** Fresh core with program, typed input in `em`, and dispatched event; returns captured host actions. */
function run(program: string, ev: (s: Scene) => HostEvent, opts: Parameters<typeof createCore>[0] = {}, typed = 'a@b.co') {
  const c = createCore(opts);
  const got: unknown[] = [];
  c.onHostAction((a) => got.push(a));
  c.reset(program);
  if (typed) c.dispatch({ type: 'input', key: keyOf(c.layout(400), 'em'), value: typed, caret: typed.length });
  c.dispatch(ev(c.layout(400)));
  return { c, got };
}
const submit = (s: Scene): HostEvent => ({ type: 'submit', key: keyOf(s, 'em') });
const clickOf = (label: string) => (s: Scene): HostEvent => ({ type: 'click', key: keyOf(s, label) });

describe('submit', () => {
  it('Form: Input submit equals clicking submit button (same onHostAction with form context)', () => {
    const a = run(CONTACT(), submit);
    const b = run(CONTACT(), clickOf('Send'));
    expect(a.got).toHaveLength(1);
    expect(a.got).toEqual(b.got);
  });
  it('picks first button with an action; ignores forms without buttons/actions', () => {
    const two = CONTACT('Buttons([Button("Cancel"), Button("Send", @ToAssistant("go")), Button("Other", @ToAssistant("x"))])');
    expect(run(two, submit).got).toEqual(run(two, clickOf('Send')).got);
    for (const p of [CONTACT('Buttons([])'), CONTACT('Buttons([Button("Cancel")])'), 'root = Form("contact", Buttons([]), [FormControl("E", Input("email", "em", "text"))])\n']) {
      const { got, c } = run(p, submit);
      expect(got).toEqual([]);
      expect(c.errors()).toEqual([]);
    }
  });
  it('Input outside Form is ignored; nested Form picks innermost; sibling Forms stay isolated', () => {
    const out = run('root = Stack([Input("email", "em", "text"), Form("f", Buttons([Button("S", @ToAssistant("out"))]), [])])\n', submit);
    expect(out.got).toEqual([]);
    expect(out.c.errors()).toEqual([]);
    expect(out.c.layout(400).nodes.find((n) => n.primitive === 'Input')).toBeDefined();
    const nested = 'root = Form("outer", Buttons([Button("O", @ToAssistant("outer"))]), [Form("inner", Buttons([Button("I", @ToAssistant("inner"))]), [Input("email", "em", "text")])])\n';
    expect(run(nested, submit).got).toEqual(run(nested, clickOf('I')).got);
    const two = 'root = Stack([Form("a", Buttons([Button("A", @ToAssistant("fa"))]), [Input("x", "xa", "text")]), Form("b", Buttons([Button("B", @ToAssistant("fb"))]), [Input("x", "em", "text")])])\n';
    const r = run(two, submit);
    expect(JSON.stringify(r.got)).toContain('fb');
    expect(JSON.stringify(r.got)).not.toContain('fa');
    expect(r.got).toHaveLength(1);
  });
  it('TextArea, Select, Slider, and unknown key are ignored; DatePicker submits', () => {
    const p = (f: string) => `root = Form("f", Buttons([Button("Go", @ToAssistant("go"))]), [${f}])\n`;
    const ev = (label: string) => (s: Scene): HostEvent => ({ type: 'submit', key: keyOf(s, label) });
    expect(run(p('TextArea("ta", "tl")'), (s) => ({ type: 'submit', key: s.nodes.find((n) => n.props.multiline === true)!.key }), {}, '').got).toEqual([]);
    expect(run(p('Select("sl", [SelectItem("1", "One")], "Pick")'), (s) => ({ type: 'submit', key: s.nodes.find((n) => n.primitive === 'Select')!.key }), {}, '').got).toEqual([]);
    expect(run(p('Slider("s", "continuous", 0, 9, 1, [1], "L")'), (s) => ({ type: 'submit', key: s.nodes.find((n) => n.primitive === 'Slider')!.key }), {}, '').got).toEqual([]);
    expect(run(p('Input("e", "em", "text")'), () => ({ type: 'submit', key: 'no/such' }), {}, '').got).toEqual([]);
    expect(run(p('DatePicker("dp", "single")'), ev('dp'), {}, '').got).toHaveLength(1);
  });
  it('@Set, @OpenUrl, @Run(mutation) behave identically to button click', async () => {
    const set = '$x = 0\nroot = Form("f", Buttons([Button("Go", @Set($x, 5))]), [Input("e", "em", "text")])\n';
    expect(run(set, submit, {}, '').c.state()).toMatchObject({ $x: 5 });
    const url = 'root = Form("f", Buttons([Button("Go", @OpenUrl("https://x.y"))]), [Input("e", "em", "text")])\n';
    expect(run(url, submit, {}, '').got).toEqual(run(url, clickOf('Go'), {}, '').got);
    expect(run(url, submit, {}, '').got).toEqual([{ action: 'OpenUrl', args: ['https://x.y'], event: expect.objectContaining({ type: 'open_url', params: { url: 'https://x.y' } }) }]);
    const tool = vi.fn(async () => ({ ok: 1 }));
    const mut = 'm = Mutation("save", {})\nroot = Form("f", Buttons([Button("Go", @Run(m))]), [Input("e", "em", "text")])\n';
    run(mut, submit, { tools: { save: tool } }, '');
    await flush();
    expect(tool).toHaveBeenCalledTimes(1);
  });
  it('fixture library: Input submit equals Button click', () => {
    const p = 'root = Stack([f])\nf = Form("contact", [email, cancel, send])\nemail = Input("email", "em")\ncancel = Button("Cancel")\nsend = Button("Send", @ToAssistant("go"))\n';
    const opts = { library: LIB };
    const a = run(p, (s) => ({ type: 'submit', key: s.nodes.find((n) => n.primitive === 'Input')!.key }), opts);
    const b = run(p, clickOf('Send'), opts);
    expect(a.got).toHaveLength(1);
    expect(a.got).toEqual(b.got);
  });
});

describe('dispatch notifications and focus', () => {
  it('single onChange per state-changing or no-op dispatch', () => {
    const c = createCore();
    c.reset('$x = 0\nroot = Stack([Button("Go", @Set($x, 1)), Button("Nop")])\n');
    const s = c.layout(400);
    const wake = vi.fn();
    c.onChange(wake);
    c.dispatch({ type: 'click', key: keyOf(s, 'Go') });
    expect(wake).toHaveBeenCalledTimes(1);
    c.dispatch({ type: 'click', key: keyOf(c.layout(400), 'Nop') });
    expect(wake).toHaveBeenCalledTimes(2);
  });
  it('input event fires one onChange', () => {
    const c = createCore();
    c.reset(CONTACT());
    const k = keyOf(c.layout(400), 'em');
    const wake = vi.fn();
    c.onChange(wake);
    c.dispatch({ type: 'input', key: k, value: 'a', caret: 1 });
    expect(wake).toHaveBeenCalledTimes(1);
  });
  it('focus: unknown key ignored; removed node clears focus; input and stream keep focus', () => {
    const c = createCore();
    c.dispatch({ type: 'focus', key: 'x' }); // no scene yet
    expect(c.focusedKey()).toBeNull();
    c.reset(CONTACT());
    c.dispatch({ type: 'focus', key: 'no/such' });
    expect(c.focusedKey()).toBeNull();
    const k = keyOf(c.layout(400), 'em');
    c.dispatch({ type: 'focus', key: k });
    c.dispatch({ type: 'input', key: k, value: 'a', caret: 1 });
    expect(c.focusedKey()).toBe(k);
    c.applyPatch('root = Form("contact", Buttons([Button("Send", @ToAssistant("go"))]), [])\n', true);
    c.layout(400);
    expect(c.focusedKey()).toBeNull();
  });
});

const tree = (n: VNode): VNode[] => [n, ...(n.children ?? []).flatMap(tree)];
const act = { action: 'ToAssistant' };

describe('submit: form context and boundaries', () => {
  it('white-box: button action receives formName for both main and fixture registries', () => {
    const send = el('Button', { label: 'Send', action: act }, 'send');
    const inp = el('Input', { name: 'email' }, 'inp');
    const main = el('Form', { name: 'contact', buttons: [el('Buttons', { buttons: [send] }, 'bs')], fields: [el('FormControl', { input: inp }, 'fc')] }, 'f');
    const fix = el('Form', { name: 'contact', children: [inp, send] }, 'f');
    for (const [form, comps] of [[main, registry], [fix, fixtureRegistry]] as const) {
      const { ctx, calls } = fakeCtx({ components: comps });
      const n = comps.Form!(form, ctx);
      tree(n).find((x) => x.primitive === 'Input')!.on!.submit!();
      expect(calls).toHaveLength(1);
      expect(calls[0]).toMatchObject({ prop: 'action', label: 'Send', formName: 'contact' });
    }
  });
  it('real core: submit triggers the same tool calls and state changes as click', async () => {
    const p = '$x = ""\nm = Mutation("save", {v: $x})\nroot = Form("f", Buttons([Button("Go", Action([@Run(m), @Set($done, 1)]))]), [Input("e", "em", "text", null, $x)])\n$done = 0\n';
    const out: unknown[][] = [];
    for (const ev of [submit, clickOf('Go')]) {
      const tool = vi.fn(async (a: unknown) => a);
      const r = run(p, ev, { tools: { save: tool } });
      await flush();
      out.push([tool.mock.calls, r.c.state()]);
    }
    expect((out[0]![0] as unknown[]).length).toBe(1);
    expect(out[0]).toEqual(out[1]);
  });
  it('button inside fields is not the submit button; buttons slot wins', () => {
    const f = (b: string) => `root = Form("f", Buttons([${b}]), [FormControl("E", Input("e", "em", "text")), Buttons([Button("Inner", @ToAssistant("inner"))])])\n`;
    expect(run(f('Button("Cancel")'), submit).got).toEqual([]);
    const r = run(f('Button("Send", @ToAssistant("go"))'), submit);
    expect(r.got).toEqual(run(f('Button("Send", @ToAssistant("go"))'), clickOf('Send')).got);
    expect(JSON.stringify(r.got)).not.toContain('inner');
  });
  it('fixtures: nested forms submit their own enclosing form button', () => {
    const p = 'root = Stack([o])\no = Form("outer", [oi, i, ob])\noi = Input("a", "oi")\ni = Form("inner", [ii, ib])\nii = Input("b", "ii")\nib = Button("IB", @ToAssistant("inner"))\nob = Button("OB", @ToAssistant("outer"))\n';
    const opts = { library: LIB };
    for (const [label, want] of [['oi', 'outer'], ['ii', 'inner']] as [string, string][]) {
      const r = run(p, (s) => ({ type: 'submit', key: keyOf(s, label) }), opts, '');
      expect(JSON.stringify(r.got)).toContain(want);
      expect(r.got).toHaveLength(1);
    }
  });
});

describe('submit: char-by-char stream', () => {
  const P = 'root = Form("contact", btns, [FormControl("Email", Input("email", "em", "text"))])\nbtns = Buttons([Button("Send", @ToAssistant("go"))])\n';
  it('focus persists at every step; submit before action arrives is ignored, after works', () => {
    const c = createCore();
    const got: unknown[] = [];
    c.onHostAction((a) => got.push(a));
    const act0 = P.indexOf('@ToAssistant');
    let k: string | undefined;
    for (let i = 1; i <= P.length; i++) {
      c.push(P.charAt(i - 1));
      const s = c.layout(400);
      const node = s.nodes.find((n) => n.primitive === 'Input');
      if (!k && node) { k = node.key; c.dispatch({ type: 'focus', key: k }); }
      if (k) {
        expect(c.focusedKey(), `step ${i}`).toBe(k);
        if (i < act0) { c.dispatch({ type: 'submit', key: k }); expect(got, `step ${i}`).toEqual([]); }
      }
    }
    expect(k).toBeDefined();
    c.end();
    c.dispatch({ type: 'submit', key: k! });
    expect(got).toHaveLength(1);
    expect(c.focusedKey()).toBe(k);
  });
});

describe('dispatch: exceptions and reentrancy', () => {
  const prog = 'root = Stack([Button("Boom", @ToAssistant("x")), Button("Nest", @ToAssistant("y"))])\n';
  it('throwing handler rethrows while still notifying onChange and resetting busy flag', () => {
    const c = createCore();
    c.reset(prog);
    const s = c.layout(400);
    const wake = vi.fn();
    c.onChange(wake);
    expect(() => c.dispatch({ type: 'click', key: keyOf(s, 'Boom') })).toThrow('boom');
    expect(wake).toHaveBeenCalledTimes(1);
    c.push(' ');
    expect(wake).toHaveBeenCalledTimes(2);
    expect(() => c.dispatch({ type: 'click', key: keyOf(s, 'Boom') })).toThrow('boom');
    expect(wake).toHaveBeenCalledTimes(3);
  });
  it('nested dispatch inside handler emits a single notification for the outer dispatch', () => {
    const c = createCore();
    c.reset(prog);
    const s = c.layout(400);
    nest = () => c.dispatch({ type: 'blur', key: 'x' });
    const wake = vi.fn();
    c.onChange(wake);
    c.dispatch({ type: 'click', key: keyOf(s, 'Nest') });
    nest = undefined;
    expect(wake).toHaveBeenCalledTimes(1);
  });
});

