import { describe, expect, it } from 'vitest';
import { sceneProblems } from '../../src/contracts/index';
import { registry, renderElement } from '../../src/modules/core/components/index';
import { layoutScene, stubKit } from '../../src/modules/core/layout/index';
import { createRuntime, type LibrarySpec } from '../../src/modules/core/runtime/index';
import spec from '../../spec/openui-library.json';
import type { Ctx, El, VNode } from '../../src/modules/core/types';
import { el, fakeCtx } from './fake-ctx';

const kids = (n: VNode) => n.children ?? [];
/** Map of path -> primitive across the entire tree. */
function prims(n: VNode, path = ''): Record<string, string> {
  const p = [path, n.id].filter(Boolean).join('/');
  return Object.assign(n.primitive ? { [p]: n.primitive } : {}, ...kids(n).map((c) => prims(c, p)));
}
/** Nodes with a primitive: path is the owner/id chain from the root. */
function flat(n: VNode, path: string[] = []): [string, VNode][] {
  const p = [...path, n.owner ?? '', n.id].filter(Boolean);
  return [...(n.primitive ? [[p.join('/'), n] as [string, VNode]] : []), ...kids(n).flatMap((c) => flat(c, p))];
}
const items = [el('SelectItem', { value: 'a', label: 'Alpha' }, 'i1'), el('SelectItem', { value: 'b', label: 'Beta' }, 'i2')];

describe('Input', () => {
  it('tree, value from field, caret from local; on.input writes both', () => {
    const { ctx, fields } = fakeCtx();
    const e = el('Input', { name: 'q', placeholder: 'Search', value: 'ab' });
    const n = renderElement(e, ctx);
    expect(n).toMatchObject({ primitive: 'Input', role: 'input', label: 'Search', style: { h: 5 }, props: { text: 'ab', placeholder: 'Search', caret: 2, invalid: false, multiline: false } });
    n.on!.input!('abcd', 1);
    expect(fields.get('/q')).toBe('abcd');
    expect(renderElement(e, ctx).props).toMatchObject({ text: 'abcd', caret: 1 });
    expect(renderElement(el('Input', { name: 'n' }), ctx)).toMatchObject({ label: 'n', props: { text: '', caret: 0 } });
  });
  it('caret is clamped to 0..text length', () => {
    const { ctx } = fakeCtx();
    const e = el('Input', { name: 'q', value: 'ab' });
    renderElement(e, ctx).on!.input!('ab', 99);
    expect(renderElement(e, ctx).props!.caret).toBe(2);
    renderElement(e, ctx).on!.input!('ab', -3);
    expect(renderElement(e, ctx).props!.caret).toBe(0);
    renderElement(e, ctx).on!.input!('ab', NaN);
    expect(renderElement(e, ctx).props!.caret).toBe(2);
  });
  it('password masks by length, caret follows length', () => {
    const { ctx } = fakeCtx();
    const e = el('Input', { name: 'p', type: 'password', value: 'abc' });
    renderElement(e, ctx).on!.input!('abcd', 3);
    expect(renderElement(e, ctx).props).toMatchObject({ text: '••••', caret: 3 });
    expect(renderElement(el('Input', { name: 'p2', type: 'passw', value: 'abc' }), ctx).props!.text).toBe('abc');
  });
  it('number -> string, null/malformed -> empty string', () => {
    const { ctx } = fakeCtx();
    for (const [value, text] of [[5, '5'], [null, ''], [undefined, ''], [{}, ''], [[], '']] as const)
      expect(renderElement(el('Input', { name: 'q', value, placeholder: 5, type: 3 }), ctx).props).toMatchObject({ text, placeholder: '' });
    expect(renderElement(el('Input', {}), ctx).props!.text).toBe('');
  });
});

describe('Select', () => {
  const e = el('Select', { name: 's', items, placeholder: 'Pick' }, 'sel');
  it('closed: single Select with placeholder; click opens with a MenuItem per item', () => {
    const { ctx } = fakeCtx();
    const n = renderElement(e, ctx);
    expect(prims(n)).toEqual({ select: 'Select' });
    expect(kids(n)[0]!).toMatchObject({ role: 'select', props: { label: 'Pick', open: false } });
    kids(n)[0]!.on!.click!();
    const open = renderElement(e, ctx);
    expect(kids(open)[0]!.props).toMatchObject({ label: 'Pick', open: true });
    expect(prims(open)).toEqual({ select: 'Select', 'i:i1': 'MenuItem', 'i:i2': 'MenuItem' });
    expect(kids(kids(open)[1]!).map((c) => [c.role, c.props])).toEqual([['button', { label: 'Alpha', selected: false }], ['button', { label: 'Beta', selected: false }]]);
    kids(open)[0]!.on!.click!();
    expect(kids(renderElement(e, ctx))).toHaveLength(1);
  });
  it('geometry: Select height is 5, menu items use MenuItem text style', () => {
    const { ctx } = fakeCtx();
    const n = renderElement(e, ctx);
    expect(kids(n)[0]!.style).toEqual({ h: 5, pad: [0, '21px'] });
    kids(n)[0]!.on!.click!();
    expect(kids(kids(renderElement(e, ctx))[1]!).map((c) => c.text)).toEqual([{ style: 'MenuItem', text: 'Alpha' }, { style: 'MenuItem', text: 'Beta' }]);
  });
  it('menu accepts only SelectItem: other elements in items are skipped', () => {
    const { ctx } = fakeCtx();
    const sel = el('Select', { name: 's', items: [items[0], el('Button', { label: 'Bee' }, 'b')] }, 'sel2');
    renderElement(sel, ctx).children![0]!.on!.click!();
    expect(kids(kids(renderElement(sel, ctx))[1]!).map((c) => c.label)).toEqual(['Alpha']);
  });
  it('selecting an item writes value, closes menu, updates label and selected', () => {
    const { ctx, fields } = fakeCtx();
    renderElement(e, ctx).children![0]!.on!.click!();
    kids(kids(renderElement(e, ctx))[1]!)[1]!.on!.click!();
    expect(fields.get('/s')).toBe('b');
    const after = renderElement(e, ctx);
    expect(kids(after)).toHaveLength(1);
    expect(kids(after)[0]!.props).toMatchObject({ label: 'Beta', open: false });
    kids(after)[0]!.on!.click!();
    expect(kids(kids(renderElement(e, ctx))[1]!).map((c) => c.props!.selected)).toEqual([false, true]);
  });
  it('malformed items do not throw; no Fallback', () => {
    const { ctx } = fakeCtx();
    for (const v of [undefined, null, 'x', 5, {}, [1, null, 'a', { typeName: 5 }]]) {
      const n = renderElement(el('Select', { name: 's', items: v }), ctx);
      expect(prims(n)).toEqual({ select: 'Select' });
      expect(kids(n)[0]!.props).toEqual({ label: '', open: false, invalid: false });
    }
  });
  it('local state is not shared across components (key includes componentId)', () => {
    const { ctx } = fakeCtx();
    const other = el('Select', { name: 't', items }, 'other');
    renderElement(e, ctx).children![0]!.on!.click!();
    expect(kids(renderElement(e, ctx))[0]!.props!.open).toBe(true);
    expect(kids(renderElement(other, ctx))[0]!.props!.open).toBe(false);
  });
  it('SelectItem: MenuItem without handler', () => {
    const n = renderElement(items[0]!, fakeCtx().ctx);
    expect(n).toMatchObject({ primitive: 'MenuItem', props: { label: 'Alpha', selected: false } });
    expect(n.on).toBeUndefined();
  });
});

describe('Select: stream with forward references', () => {
  const src = 'root = Select("s", [a, b, c, d], "Pick")\nd = SelectItem("4", "Delta")\nb = SelectItem("2", "Beta")\nc = SelectItem("3", "Gamma")\na = SelectItem("1", "Alpha")\n';
  it('item path never disappears, changes primitive, or changes label; scene stays valid', () => {
    const rt = createRuntime({ spec: spec as unknown as LibrarySpec, onAction() {} });
    const { ctx, locals } = fakeCtx({ streaming: true });
    locals.set('root/open', true);
    let prev: [string, VNode][] = [];
    for (let i = 1; i <= src.length; i++) {
      const { root } = rt.draw(src.slice(0, i), true);
      if (!root) continue;
      const tree = renderElement(root, ctx);
      const cur = new Map(flat(tree));
      for (const [k, n] of prev) {
        expect(cur.get(k)?.primitive, `${k} @${i}`).toBe(n.primitive);
        if (n.primitive === 'MenuItem') expect(cur.get(k)!.props!.label, `${k} @${i}`).toSatisfy((l: string) => l.startsWith(n.props!.label as string));
      }
      expect(sceneProblems(layoutScene(tree, 400, stubKit()).scene), `@${i}`).toEqual([]);
      prev = [...cur];
    }
    expect(prev.filter(([, n]) => n.primitive === 'MenuItem').map(([k]) => k).sort()).toEqual(['root/i:a', 'root/i:b', 'root/i:c', 'root/i:d']);
    rt.dispose();
  });
});

describe('Select: duplicate item', () => {
  it('occurrence suffix: forward-ref item before duplicate preserves its path', () => {
    const { ctx, locals } = fakeCtx();
    locals.set('sel/open', true);
    const [a, x] = [el('SelectItem', { value: 'a', label: 'A' }, 'a'), el('SelectItem', { value: 'x', label: 'X' }, 'x')];
    const paths = (list: unknown[]) => Object.keys(prims(renderElement(el('Select', { name: 's', items: list }, 'sel'), ctx)));
    const before = paths([a, a]), after = paths([x, a, a]);
    expect(before).toEqual(['select', 'i:a', 'i:a~2']);
    for (const p of before) expect(after).toContain(p);
  });
});

describe('Form / FormControl', () => {
  it('five components registered in registry', () => {
    for (const k of ['Form', 'FormControl', 'Input', 'Select', 'SelectItem']) expect(registry).toHaveProperty(k);
  });
  it('Form: column gap 2, fields then buttons, formName passed to descendants, no Fallback', () => {
    const seen: (string | undefined)[] = [];
    const probe = { ...registry, Input: (e: El, c: Ctx) => (seen.push(c.formName), registry.Input!(e, c)) };
    const { ctx, fields } = fakeCtx({ components: probe });
    const buttons = el('Buttons', { buttons: [el('Button', { label: 'Go' }, 'b1')] }, 'bs');
    const input = el('Input', { name: 'q' }, 'in');
    const form = el('Form', { name: 'f', buttons, fields: [el('FormControl', { label: 'Q', input, hint: 'h' }, 'fc')] }, 'form');
    const n = renderElement(form, ctx);
    expect(n.style).toEqual({ dir: 'column', gap: 2 });
    expect(kids(n).map((c) => c.id)).toEqual(['fields', 'buttons']);
    expect(seen).toEqual(['f']);
    expect(ctx.formName).toBeUndefined();
    expect(JSON.stringify(n)).not.toContain('Fallback');
    kids(kids(kids(kids(n)[0]!)[0]!)[1]!)[0]!.on!.input!('x', 1);
    expect(fields.get('f/q')).toBe('x');
  });
  it('paths stay stable when fields and hint arrive later', () => {
    const { ctx } = fakeCtx();
    const buttons = el('Buttons', { buttons: [el('Button', { label: 'Go' }, 'b1')] }, 'bs');
    const input = el('Input', { name: 'q' }, 'in');
    const frames = [
      el('Form', { name: 'f', buttons }, 'form'),
      el('Form', { name: 'f', buttons, fields: [el('FormControl', { label: 'Q' }, 'fc')] }, 'form'),
      el('Form', { name: 'f', buttons, fields: [el('FormControl', { label: 'Q', input }, 'fc')] }, 'form'),
      el('Form', { name: 'f', buttons, fields: [el('FormControl', { label: 'Q', input, hint: 'h' }, 'fc')] }, 'form'),
    ];
    const maps = frames.map((f) => prims(renderElement(f, ctx)));
    for (let i = 1; i < maps.length; i++) expect(maps[i]!).toMatchObject(maps[i - 1]!);
    expect(maps[3]!).toEqual({ 'buttons/0/0': 'Button', 'fields/0/label': 'Text', 'fields/0/input/0': 'Input', 'fields/0/hint': 'Text' });
  });
  it('FormControl: styled label, input, hint; malformed props do not throw', () => {
    const { ctx } = fakeCtx();
    const n = renderElement(el('FormControl', { label: 'L', input: el('Input', { name: 'q' }), hint: 'H' }), ctx);
    expect(kids(n).map((c) => c.id)).toEqual(['label', 'input', 'hint']);
    expect(kids(n)[0]!).toMatchObject({ props: { text: 'L', style: 'label', tone: 'neutral' }, text: { style: 'label', text: 'L' } });
    expect(kids(n)[2]!).toMatchObject({ props: { text: 'H', style: 'caption', tone: 'neutral' } });
    for (const name of ['Form', 'FormControl']) expect(kids(renderElement(el(name, { name: 3, label: 5, hint: 1, input: 'x', fields: 4, buttons: [null, { typeName: 5 }] }), ctx))).toEqual([]);
  });
});
