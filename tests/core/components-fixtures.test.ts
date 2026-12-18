import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { sceneProblems, type CoreOptions, type LibrarySpec, type Scene } from '../../src/contracts/index';
import { createCore } from '../../src/index';
import { fixtureRegistry, registry, registryFor } from '../../src/modules/core/components/index';
import type { VNode } from '../../src/modules/core/types';
import { fakeCtx } from './fake-ctx';
import spec from '../../spec/openui-library.json';

const ROOT = path.resolve(import.meta.dirname, '../conformance/fixtures/1.0');
const LIB = JSON.parse(fs.readFileSync(path.join(ROOT, 'library.json'), 'utf8')) as LibrarySpec;
const nodes = (s: Scene, key: string) => s.nodes.filter((n) => n.key === key || n.key.startsWith(`${key}/`));
const one = (s: Scene, key: string) => s.nodes.find((n) => n.key === key)!;

const ALL = [
  '$x = 0', '$name = ""',
  'root = Stack([card, row, m, tg, tr, tt, form, btn, share, act, both, tb], "column")',
  'card = Card("Title", [Text("Body")])',
  'row = Stack([Text("a"), Text("b", "heading")], "row")',
  'm = Metric("Count", 12.5)', 'tg = Tag("ok", "green")', 'tr = Tag("bad", "red")', 'tt = Tag("meh", "gray")',
  'form = Form("contact", [inp, sel])',
  'inp = Input("email", "you@x", $name, {required: true})',
  'sel = Select("size", [SelectItem("s", "Small"), SelectItem("m", "Medium")])',
  'btn = Button("Go", @Set($x, 1), "secondary")',
  'share = Button("Share", null, null, @CopyToClipboard("link"))',
  'act = Button("X", @ToAssistant("act"), null, @CopyToClipboard("shr"))',
  'both = Button("Both", Action([@Set($x, 2), @ToAssistant("hi")]))',
  'tb = Table([Col("N", ["a", "b"]), Col("Q", [1, 2])])', '',
].join('\n');

const make = (opts: Omit<CoreOptions, 'library'> = {}) => { const c = createCore({ library: LIB, ...opts }); c.reset(ALL); return c; };

describe('fixtureRegistry: 12 components', () => {
  for (const ghosts of [false, undefined]) {
    it(`scene without Fallback or problems (ghosts: ${ghosts})`, () => {
      const s = make({ ghosts }).layout(800);
      expect(sceneProblems(s)).toEqual([]);
      expect(s.nodes.some((n) => n.primitive === 'Fallback')).toBe(false);
      expect(s.nodes.filter((n) => n.primitive && (n.rect.w <= 0 || n.rect.h <= 0))).toEqual([]);
    });
  }
  it('primitives and props', () => {
    expect(Object.keys(fixtureRegistry).sort()).toEqual(Object.keys(LIB.components).sort());
    const s = make().layout(800);
    expect(one(s, 'card').primitive).toBe('Surface');
    expect(one(s, 'card/title').props).toMatchObject({ text: 'Title', style: 'h3' });
    expect(s.nodes.find((n) => n.props.text === 'Body')!.key.startsWith('card.')).toBe(true);
    expect(s.nodes.find((n) => n.props.text === 'b')!.props.style).toBe('h2');
    expect(s.nodes.find((n) => n.props.text === 'a')!.props.style).toBe('body');
    const ys = ['a', 'b'].map((t) => s.nodes.find((n) => n.props.text === t)!.rect.y);
    expect(ys[0]).toBe(ys[1]); // direction row
    expect(one(s, 'm/label').props.text).toBe('Count');
    expect(one(s, 'm/value')).toMatchObject({ primitive: 'Number', props: { value: 12.5, decimals: 1 } });
    const dec = (v: string) => { const c = createCore({ library: LIB }); c.reset(`root = Metric("m", ${v})`); return one(c.layout(400), 'root/value').props.decimals; };
    expect([dec('7'), dec('1.5e-7')]).toEqual([0, 0]);
    expect([one(s, 'tg'), one(s, 'tr'), one(s, 'tt')].map((n) => [n.primitive, n.props.tone])).toEqual([['Tag', 'positive'], ['Tag', 'negative'], ['Tag', 'neutral']]);
    expect(one(s, 'btn')).toMatchObject({ primitive: 'Button', role: 'button', props: { label: 'Go', variant: 'secondary' } });
    expect(one(s, 'inp')).toMatchObject({ primitive: 'Input', props: { placeholder: 'you@x' } });
    expect(one(s, 'sel/select').primitive).toBe('Select');
    expect(nodes(s, 'tb').length).toBeGreaterThan(3);
  });
  it('incomplete and mismatched streaming values do not crash, props have no NaN/undefined', () => {
    const ctx = fakeCtx({ components: fixtureRegistry }).ctx;
    const bad: unknown[] = ['constructor', 'seco', undefined, null, NaN, 5, {}, [1, 'x', null]];
    for (const [typeName, f] of Object.entries(fixtureRegistry)) {
      for (const v of bad) {
        const node = f({ typeName, componentId: 'x', props: { text: v, label: v, title: v, name: v, color: v, variant: v, direction: v, value: v, children: v, items: v, columns: v, data: v, action: v, share: v } }, ctx);
        const walk = (n: VNode): void => {
          for (const x of Object.values(n.props ?? {})) expect(typeof x === 'number' ? Number.isFinite(x) : x !== undefined).toBe(true);
          n.children?.forEach(walk);
        };
        walk(node);
      }
    }
    for (const v of ['constructor', undefined]) {
      expect(fixtureRegistry.Tag!({ typeName: 'Tag', props: { text: 't', color: v } }, ctx).props!.tone).toBe('neutral');
      expect(fixtureRegistry.Text!({ typeName: 'Text', props: { text: 't', variant: v } }, ctx).props!.style).toBe('body');
    }
    const m = fixtureRegistry.Metric!({ typeName: 'Metric', props: { label: 'm', value: 'abc' } }, ctx);
    expect(m.children!.find((c) => c.primitive === 'Number')!.props!.value).toBe(0);
  });
});

describe('interaction', () => {
  it('Button click: @Set, @ToAssistant, share (@CopyToClipboard), and action takes precedence over share', () => {
    const c = make();
    const events: unknown[] = [];
    c.onHostAction((a) => events.push(a));
    c.layout(800);
    c.dispatch({ type: 'click', key: 'btn' });
    expect(c.state()).toMatchObject({ $x: 1 });
    c.dispatch({ type: 'click', key: 'share' });
    expect(events).toEqual([{ action: 'CopyToClipboard', args: [{ text: 'link' }], event: expect.objectContaining({ type: 'CopyToClipboard', params: { text: 'link' } }) }]);
    events.length = 0;
    c.dispatch({ type: 'click', key: 'act' });
    expect(events.map((e) => (e as { action: string }).action)).toEqual(['ToAssistant']); // both specified: only action runs, exactly one event
    events.length = 0;
    c.dispatch({ type: 'click', key: 'both' });
    expect(c.state()).toMatchObject({ $x: 2 });
    expect(events.at(-1)).toMatchObject({ action: 'ToAssistant' });
  });
  it('Input writes $binding and form field, Select picks an item', () => {
    const c = make();
    c.layout(800);
    c.dispatch({ type: 'input', key: 'inp', value: 'a@b.co', caret: 6 });
    expect(c.state()).toMatchObject({ $name: 'a@b.co' });
    expect(one(c.layout(800), 'inp').props).toMatchObject({ text: 'a@b.co', caret: 6 });
    const plain = createCore({ library: LIB });
    plain.reset('root = Stack([f])\nf = Form("contact", [email, send])\nemail = Input("email", "e")\nsend = Button("Send", @ToAssistant("go"))\n');
    plain.layout(800);
    plain.dispatch({ type: 'input', key: 'email', value: 'x@y', caret: 3 }); // without $binding: stored as form field
    expect(one(plain.layout(800), 'email').props).toMatchObject({ text: 'x@y', caret: 3 });
    const { ctx, fields } = fakeCtx({ components: fixtureRegistry });
    const f = fixtureRegistry.Form!({ typeName: 'Form', props: { name: 'contact', children: [{ typeName: 'Input', props: { name: 'email' } }] } }, ctx);
    f.children![0]!.on!.input!('q', 1);
    expect([...fields]).toEqual([['contact/email', 'q']]); // Form: children rendered inside within(name)
    c.dispatch({ type: 'click', key: 'sel/select' });
    const open = c.layout(800);
    const item = open.nodes.find((n) => n.primitive === 'MenuItem' && n.props.label === 'Medium')!;
    c.dispatch({ type: 'click', key: item.key });
    expect(one(c.layout(800), 'sel/select').props.label).toBe('Medium');
  });
});

/** Stream stability: once a node with a primitive appears, it never disappears or changes primitive (a ghost may be replaced by content). */
function checkStream(program: string) {
  const c = createCore({ library: LIB });
  const seen = new Map<string, string>();
  for (const ch of program) {
    c.push(ch);
    const s = c.layout(400);
    expect(sceneProblems(s)).toEqual([]);
    for (const [k, p] of seen) {
      const n = s.nodes.find((x) => x.key === k);
      if (n) expect(n.primitive, `${k} changed primitive`).toBe(p);
      else expect(k, `${k} disappeared`).toMatch(/~ghost/);
    }
    for (const n of s.nodes) if (!seen.has(n.key)) seen.set(n.key, n.primitive!);
  }
}

describe('fixture cases', () => {
  const cases = fs.readdirSync(ROOT, { withFileTypes: true }).filter((d) => d.isDirectory())
    .flatMap((a) => fs.readdirSync(path.join(ROOT, a.name)).map((n) => path.join(ROOT, a.name, n)))
    .filter((d) => fs.statSync(d).isDirectory());
  const withInput = cases.filter((d) => fs.existsSync(path.join(d, 'input.oui')));
  it('fixtures found', () => expect(withInput.length).toBeGreaterThan(40));
  for (const d of withInput) {
    const name = path.relative(ROOT, d);
    it(`${name}: layout without throws, problems, or Fallback`, () => {
      const program = fs.readFileSync(path.join(d, 'input.oui'), 'utf8');
      const c = createCore({ library: LIB });
      c.reset(program);
      const s = c.layout(800);
      expect(sceneProblems(s)).toEqual([]);
      expect(s.nodes.filter((n) => n.primitive === 'Fallback').map((n) => n.props.text)).toEqual([]); // all 12 components are implemented: Fallback never appears in fixture cases
    });
  }
  for (const d of cases.filter((x) => x.includes('streaming'))) {
    it(`${path.relative(ROOT, d)}: char-by-char stream stability`, () => {
      checkStream((JSON.parse(fs.readFileSync(path.join(d, 'chunks.json'), 'utf8')) as string[]).join(''));
    });
  }
});

describe('registry selection', () => {
  it('non-Stack root renders with fixture registry (entry/006: Card with title)', () => {
    const c = createCore({ library: LIB });
    c.reset(fs.readFileSync(path.join(ROOT, 'entry/006-ternary-root-multiline/input.oui'), 'utf8'));
    expect(one(c.layout(400), 'lightPage/title').props.text).toBe('Light');
  });
  it('registryFor: selects by library spec id', () => {
    expect(registryFor(LIB)).toBe(fixtureRegistry);
    expect(registryFor(spec)).toBe(registry);
    expect(registryFor({ id: 'other' })).toBe(registry);
  });
  it('default and openui-library.json use the main registry', () => {
    for (const c of [createCore(), createCore({ library: spec })]) {
      c.reset('root = Stack([Card([TextContent("in")], "sunk")])');
      const s = c.layout(400);
      expect(s.nodes.find((n) => n.key === 'root.0')).toMatchObject({ primitive: 'Surface', props: { variant: 'inset' } });
      expect(s.nodes.some((n) => n.primitive === 'Fallback')).toBe(false);
    }
  });
});
