import { describe, expect, it } from 'vitest';
import { sceneProblems, type SceneNode } from '../../src/contracts/index';
import { fieldBox } from '../../src/modules/core/components/forms';
import { renderElement } from '../../src/modules/core/components/index';
import { createRuntime, type LibrarySpec } from '../../src/modules/core/runtime/index';
import type { VNode } from '../../src/modules/core/types';
import { createCore } from '../../src/index';
import spec from '../../spec/openui-library.json';
import { el, fakeCtx } from './fake-ctx';

const kids = (n: VNode) => n.children ?? [];
/** All nodes with a primitive: key is the owner/id chain from the root. */
function prims(n: VNode, path: string[] = [], out = new Map<string, VNode>()): Map<string, VNode> {
  const p = [...path, n.owner ?? '', n.id].filter(Boolean);
  if (n.primitive) out.set(p.join('/'), n);
  for (const c of kids(n)) prims(c, p, out);
  return out;
}
const all = (n: VNode, p: VNode['primitive']) => [...prims(n).values()].filter((x) => x.primitive === p);
const item = (typeName: string, props: Record<string, unknown>, id: string) => el(typeName, props, id);
const cbs = [item('CheckBoxItem', { label: 'A', description: 'da', name: 'a' }, 'i.a'), item('CheckBoxItem', { label: 'B', description: '', name: 'b', defaultChecked: true }, 'i.b')];
const rbs = [item('RadioItem', { label: 'X', description: 'dx', value: 'x' }, 'r.x'), item('RadioItem', { label: 'Y', description: 'dy', value: 'y' }, 'r.y')];
const chs = [item('ChipItem', { value: 'p', label: 'P' }, 'c.p'), item('ChipItem', { value: 'q', label: 'Q' }, 'c.q')];
const ocs = [item('OptionCard', { value: 'p', title: 'P', subtitle: 'sp' }, 'o.p'), item('OptionCard', { value: 'q', title: 'Q' }, 'o.q')];

describe('Label, TextArea, DatePicker', () => {
  it('Label renders as label-styled Text', () => {
    expect(renderElement(el('Label', { text: 'Name' }), fakeCtx().ctx)).toMatchObject({ primitive: 'Text', props: { text: 'Name', style: 'label', tone: 'neutral' }, text: { style: 'label', text: 'Name' } });
    expect(renderElement(el('Label', {}), fakeCtx().ctx).props!.text).toBe('');
  });
  it('TextArea: multiline, height rows * 3 (min 9), value and caret like Input', () => {
    const { ctx, fields } = fakeCtx();
    const e = el('TextArea', { name: 't', placeholder: 'Text', rows: 5, value: 'ab' });
    const n = renderElement(e, ctx);
    expect(n).toMatchObject({ primitive: 'Input', role: 'input', label: 'Text', style: { h: 15 }, props: { text: 'ab', caret: 2, multiline: true } });
    n.on!.input!('abc', 1);
    expect(fields.get('/t')).toBe('abc');
    expect(renderElement(e, ctx).props).toMatchObject({ text: 'abc', caret: 1, multiline: true });
    for (const rows of [undefined, 1, NaN, 'x']) expect(renderElement(el('TextArea', { name: 't', rows }), ctx).style).toEqual(fieldBox(9));
    expect(renderElement(el('TextArea', { name: 't', rows: 4 }), ctx).style).toEqual(fieldBox(12));
  });
  it('without name, no handlers are attached', () => {
    const { ctx } = fakeCtx();
    for (const t of ['TextArea', 'DatePicker']) expect(renderElement(el(t, {}), ctx).on).toBeUndefined();
  });
  it('DatePicker: single-line Input with date text', () => {
    const { ctx, fields } = fakeCtx();
    const n = renderElement(el('DatePicker', { name: 'd', value: '2026-12-16' }), ctx);
    expect(n).toMatchObject({ primitive: 'Input', role: 'input', label: 'd', props: { text: '2026-12-16', placeholder: 'YYYY-MM-DD', multiline: false } });
    n.on!.input!('2026-12-17', 10);
    expect(fields.get('/d')).toBe('2026-12-17');
    expect(renderElement(el('DatePicker', { name: 'e', value: ['a', 'b'] }), ctx).props!.text).toBe('');
  });
});

describe('Slider', () => {
  const sl = (props: Record<string, unknown>) => el('Slider', { name: 's', variant: 'continuous', min: 0, max: 200, ...props }, 'sl');
  it('value maps min..max -> 0..1; change maps back', () => {
    const { ctx, fields } = fakeCtx();
    const n = renderElement(sl({ value: 50, label: 'L' }), ctx);
    expect(n).toMatchObject({ primitive: 'Slider', role: 'slider', label: 'L', style: { h: 4 }, props: { value: 0.25, label: 'L' } });
    n.on!.change!(0.5);
    expect(fields.get('/s')).toEqual([100]);
    expect(renderElement(sl({ value: 50 }), ctx).props!.value).toBe(0.5);
    renderElement(sl({ min: 10, max: 20 }), ctx).on!.change!(0.5);
    expect(fields.get('/s')).toEqual([15]);
    renderElement(sl({}), ctx).on!.change!(7); // out of 0..1 clamped to bounds
    expect(fields.get('/s')).toEqual([200]);
    renderElement(sl({}), ctx).on!.change!(-1);
    expect(fields.get('/s')).toEqual([0]);
  });
  it('label || name: falls back to name for mirror label; toFixed(10) trims float noise', () => {
    const { ctx, fields } = fakeCtx();
    expect(renderElement(sl({}), ctx)).toMatchObject({ label: 's', props: { label: '' } });
    expect(renderElement(sl({ label: 'L' }), ctx).label).toBe('L');
    renderElement(sl({ max: 1 }), ctx).on!.change!(1 / 3);
    expect(fields.get('/s')).toEqual([0.3]); // without rounding would be 0.3333333333333333
  });
  it('discrete snaps to step, continuous does not snap to step', () => {
    const { ctx, fields } = fakeCtx();
    renderElement(sl({ variant: 'discrete', max: 10, step: 3 }), ctx).on!.change!(0.5);
    expect(fields.get('/s')).toEqual([6]);
    renderElement(sl({ variant: 'discrete', max: 10, step: 3 }), ctx).on!.change!(1);
    expect(fields.get('/s')).toEqual([9]); // stays at nearest step within bounds
    renderElement(sl({ variant: 'discrete', max: 10, step: 4 }), ctx).on!.change!(1);
    expect(fields.get('/s')).toEqual([10]); // rounding up does not exceed max
    renderElement(sl({ max: 10, step: 3 }), ctx).on!.change!(0.55);
    expect(fields.get('/s')).toEqual([6]); // continuous: no step snap, but decimal precision follows step (0)
    renderElement(sl({ max: 1 }), ctx).on!.change!(0.3);
    expect(fields.get('/s')).toEqual([0.3]);
  });
  it('[number] value, defaultValue, non-numeric, min = max, step 0, out-of-range value: no NaN', () => {
    const { ctx, fields } = fakeCtx();
    expect(renderElement(sl({ value: [100] }), ctx).props!.value).toBe(0.5);
    expect(renderElement(sl({ defaultValue: [50] }), ctx).props!.value).toBe(0.25);
    expect(renderElement(sl({ value: '100' }), ctx).props!.value).toBe(0.5);
    for (const value of [undefined, 'x', NaN, Infinity, {}, null, [], ['y']]) expect(renderElement(sl({ value }), ctx).props!.value).toBe(0);
    expect(renderElement(sl({ min: 10, max: 20, value: 15 }), ctx).props!.value).toBe(0.5);
    expect(renderElement(sl({ value: 999 }), ctx).props!.value).toBe(1);
    expect(renderElement(sl({ value: -5 }), ctx).props!.value).toBe(0);
    const flat = renderElement(sl({ min: 5, max: 5, value: 5, variant: 'discrete', step: 0 }), ctx);
    expect(flat.props!.value).toBe(0);
    flat.on!.change!(0.7);
    expect(fields.get('/s')).toEqual([5]);
    flat.on!.change!(NaN);
    flat.on!.change!('x');
    expect(fields.get('/s')).toEqual([5]);
    expect(renderElement(sl({ min: 9, max: 1 }), ctx).props!.value).toBe(0);
    expect(renderElement(sl({ min: undefined, max: undefined, variant: 'discr' }), ctx).props).toEqual({ value: 0, label: '', min: 0, max: 0, step: 0 });
    expect(renderElement(sl({ variant: 'constructor', step: 3, max: 10 }), ctx).on!.change!(0.5)).toBeUndefined();
    expect(fields.get('/s')).toEqual([5]);
  });
  it('number and [number] yield the same value; range renders first and preserves remaining entries on write', () => {
    const { ctx, fields } = fakeCtx();
    expect(renderElement(sl({ value: 50 }), ctx).props).toEqual(renderElement(sl({ value: [50] }), ctx).props);
    renderElement(sl({ value: [50, 150] }), ctx).on!.change!(0.5);
    expect(fields.get('/s')).toEqual([100, 150]);
  });
  it('continuous slider rounds written value to step decimals (default 1 decimal) instead of raw float', () => {
    const { ctx, fields } = fakeCtx();
    renderElement(sl({ max: 10 }), ctx).on!.change!(0.424547200831);
    expect(fields.get('/s')).toEqual([4.2]);
    renderElement(sl({ max: 10, step: 0.25 }), ctx).on!.change!(0.424547200831);
    expect(fields.get('/s')).toEqual([4.25]);
    renderElement(sl({ max: 10, step: 1 }), ctx).on!.change!(0.424547200831);
    expect(fields.get('/s')).toEqual([4]);
  });
  it('without name, no handler is attached', () => {
    expect(renderElement(el('Slider', { min: 0, max: 1 }), fakeCtx().ctx).on).toBeUndefined();
  });
});

describe('CheckBoxGroup / SwitchGroup', () => {
  const cg = (t = 'CheckBoxGroup', props: Record<string, unknown> = {}) => el(t, { name: 'g', items: cbs, ...props }, 'grp');
  it('tree: Toggle per item, caption Text for description underneath; kind matches group', () => {
    const { ctx } = fakeCtx();
    for (const [t, kind] of [['CheckBoxGroup', 'checkbox'], ['SwitchGroup', 'switch']]) {
      const n = renderElement(cg(t), ctx);
      expect(n.owner).toBe('grp');
      expect([...prims(n).keys()]).toEqual(['grp/i.a/t', 'grp/i.a/d', 'grp/i.b/t']);
      expect(all(n, 'Toggle').map((x) => x.props)).toEqual([{ checked: false, kind, label: 'A' }, { checked: true, kind, label: 'B' }]);
      expect(all(n, 'Toggle')[0]).toMatchObject({ role: 'toggle', label: 'A' });
      expect(all(n, 'Text')[0]).toMatchObject({ props: { text: 'da', style: 'caption', tone: 'neutral' } });
    }
  });
  it('click writes Record<string, boolean> by name, defaultChecked preserved, second click unchecks', () => {
    const { ctx, fields } = fakeCtx();
    all(renderElement(cg(), ctx), 'Toggle')[0]!.on!.click!();
    expect(fields.get('/g')).toEqual({ a: true, b: true });
    all(renderElement(cg(), ctx), 'Toggle')[1]!.on!.click!();
    expect(fields.get('/g')).toEqual({ a: true, b: false });
    expect(all(renderElement(cg(), ctx), 'Toggle').map((x) => x.props!.checked)).toEqual([true, false]);
    all(renderElement(cg(), ctx), 'Toggle')[0]!.on!.change!(true); // already checked: change(true) is a no-op
    expect(fields.get('/g')).toEqual({ a: true, b: false });
    all(renderElement(cg(), ctx), 'Toggle')[0]!.on!.change!(false);
    expect(fields.get('/g')).toEqual({ a: false, b: false });
  });
  it('field value overrides defaultChecked; malformed field value does not throw', () => {
    const { ctx } = fakeCtx();
    expect(all(renderElement(cg('CheckBoxGroup', { value: { b: false } }), ctx), 'Toggle').map((x) => x.props!.checked)).toEqual([false, false]);
    const proto = [item('CheckBoxItem', { label: 'P', name: 'constructor', defaultChecked: true }, 'p')];
    expect(all(renderElement(cg('CheckBoxGroup', { items: proto }), ctx), 'Toggle')[0]!.props!.checked).toBe(true); // key 'constructor' is not read from prototype
    for (const value of [null, 5, 'x', [], [true]]) expect(all(renderElement(cg('CheckBoxGroup', { value }), ctx), 'Toggle').map((x) => x.props!.checked)).toEqual([false, true]);
  });
  it('missing group or item name yields no handlers', () => {
    const { ctx } = fakeCtx();
    expect(all(renderElement(cg('CheckBoxGroup', { name: '' }), ctx), 'Toggle').map((x) => x.on)).toEqual([undefined, undefined]);
    expect(all(renderElement(el('CheckBoxGroup', { name: 'g', items: [item('CheckBoxItem', { label: 'A' }, 'i.a')] }), ctx), 'Toggle')[0]!.on).toBeUndefined();
  });
  it('incomplete item without name does not write empty key when clicking another item', () => {
    const { ctx, fields } = fakeCtx();
    const half = [item('CheckBoxItem', { label: 'H' }, 'h'), cbs[0]!];
    all(renderElement(cg('CheckBoxGroup', { items: half }), ctx), 'Toggle')[1]!.on!.click!();
    expect(fields.get('/g')).toEqual({ a: true });
  });
  it('item disabled propagates to Toggle (props.disabled), omitted otherwise', () => {
    const { ctx } = fakeCtx();
    const g = renderElement(cg('CheckBoxGroup', { items: [item('CheckBoxItem', { label: 'A', name: 'a', disabled: true }, 'a'), cbs[1]] }), ctx);
    expect(all(g, 'Toggle').map((x) => x.props!.disabled)).toEqual([true, undefined]);
    const c = renderElement(el('Chips', { name: 'c', items: [item('ChipItem', { value: 'p', label: 'P', disabled: true }, 'p'), chs[1]] }), ctx);
    expect(all(c, 'Tag').map((x) => 'disabled' in x.props!)).toEqual([false, false]); // Tag is non-interactive: disabled is not part of its props
    expect(all(c, 'Tag').map((x) => x.on === undefined)).toEqual([true, false]);
    expect(all(c, 'Tag').map((x) => x.role)).toEqual([undefined, 'button']); // disabled chip is not a button
  });
  it('incomplete data: undefined, non-array, or non-element items do not throw', () => {
    const { ctx } = fakeCtx();
    for (const items of [undefined, null, 'x', 5, {}, [], [undefined, 'x', 3, null, {}]]) {
      const n = renderElement(cg('SwitchGroup', { items }), ctx);
      expect(n.primitive).toBeUndefined();
      expect(kids(n)).toEqual([]);
    }
    const n = renderElement(el('SwitchGroup', { name: 'g', items: [item('SwitchItem', { name: 'z' }, 'z'), item('SwitchItem', { name: 'z', label: 5, description: 7 }, 'z')] }), ctx);
    expect(all(n, 'Toggle').map((x) => x.label)).toEqual(['z', 'z']);
  });
  it('item id uses componentId rather than index; duplicates get occurrence suffix; fallback to index without componentId', () => {
    const { ctx } = fakeCtx();
    const a = { ...cbs[0]!, componentId: 'same' };
    const keys = (items: unknown[]) => [...prims(renderElement(cg('CheckBoxGroup', { items }), ctx)).keys()].filter((k) => k.endsWith('/t'));
    expect(keys([a, cbs[1]])).toEqual(['grp/same/t', 'grp/i.b/t']);
    expect(keys([cbs[1], a])).toEqual(['grp/i.b/t', 'grp/same/t']); // order changed — keys stay the same
    expect(keys([a, a])).toEqual(['grp/same/t', 'grp/same~2/t']);
    expect(keys([cbs[1], a, a])).toEqual(['grp/i.b/t', 'grp/same/t', 'grp/same~2/t']); // position does not affect duplicate suffix
    expect(keys([{ typeName: 'CheckBoxItem', props: { name: 'n', label: 'N' } }])).toEqual(['grp/0/t']);
  });
});

describe('RadioGroup', () => {
  const rg = (props: Record<string, unknown> = {}) => el('RadioGroup', { name: 'r', items: rbs, ...props }, 'rg');
  it('radio Toggle; single selection; value matches selected item', () => {
    const { ctx, fields } = fakeCtx();
    expect(all(renderElement(rg(), ctx), 'Toggle').map((x) => x.props)).toEqual([{ checked: false, kind: 'radio', label: 'X' }, { checked: false, kind: 'radio', label: 'Y' }]);
    all(renderElement(rg(), ctx), 'Toggle')[1]!.on!.click!();
    expect(fields.get('/r')).toBe('y');
    expect(all(renderElement(rg(), ctx), 'Toggle').map((x) => x.props!.checked)).toEqual([false, true]);
    all(renderElement(rg(), ctx), 'Toggle')[0]!.on!.click!();
    expect(fields.get('/r')).toBe('x');
    expect(all(renderElement(rg(), ctx), 'Toggle').map((x) => x.props!.checked)).toEqual([true, false]);
    all(renderElement(rg(), ctx), 'Toggle')[0]!.on!.click!(); // clicking already selected radio does not deselect
    expect(fields.get('/r')).toBe('x');
  });
  it('defaultValue applies while field is empty; value wins; item without value has no handler', () => {
    const { ctx } = fakeCtx();
    expect(all(renderElement(rg({ defaultValue: 'y' }), ctx), 'Toggle').map((x) => x.props!.checked)).toEqual([false, true]);
    expect(all(renderElement(rg({ defaultValue: 'y', value: 'x' }), ctx), 'Toggle').map((x) => x.props!.checked)).toEqual([true, false]);
    expect(all(renderElement(rg({ items: [item('RadioItem', { label: 'X' }, 'r.x')] }), ctx), 'Toggle')[0]!.on).toBeUndefined();
    expect(kids(renderElement(rg({ items: undefined }), ctx))).toEqual([]);
  });
});

describe('Chips / OptionCards', () => {
  it('Chips multiple (default): array of values; Tag has button role, selected uses accent tone', () => {
    const { ctx, fields } = fakeCtx();
    const e = el('Chips', { name: 'c', items: chs }, 'ch');
    const n = renderElement(e, ctx);
    expect(n.style).toMatchObject({ dir: 'row', wrap: true });
    expect(all(n, 'Tag')[0]).toMatchObject({ role: 'button', label: 'P', props: { label: 'P', tone: 'neutral' }, text: { style: 'Tag', text: 'P' }, style: { pad: [0.5, 1], self: 'start' } });
    all(n, 'Tag')[0]!.on!.click!();
    all(renderElement(e, ctx), 'Tag')[1]!.on!.click!();
    expect(fields.get('/c')).toEqual(['p', 'q']);
    expect(all(renderElement(e, ctx), 'Tag').map((x) => x.props!.tone)).toEqual(['accent', 'accent']);
    all(renderElement(e, ctx), 'Tag')[0]!.on!.click!();
    expect(fields.get('/c')).toEqual(['q']);
  });
  it('Chips single: string value; defaultValue; disabled/empty value lack handler; incomplete "sing" uses default', () => {
    const { ctx, fields } = fakeCtx();
    const e = el('Chips', { name: 'c', type: 'single', items: chs, defaultValue: 'q' }, 'ch');
    expect(all(renderElement(e, ctx), 'Tag').map((x) => x.props!.tone)).toEqual(['neutral', 'accent']);
    all(renderElement(e, ctx), 'Tag')[0]!.on!.click!();
    expect(fields.get('/c')).toBe('p');
    expect(all(renderElement(e, ctx), 'Tag').map((x) => x.props!.tone)).toEqual(['accent', 'neutral']);
    const odd = [item('ChipItem', { value: 'p', label: 'P', disabled: true }, 'a'), item('ChipItem', { label: 'N' }, 'b')];
    expect(all(renderElement(el('Chips', { name: 'c', items: odd }), ctx), 'Tag').map((x) => x.on)).toEqual([undefined, undefined]);
    for (const type of ['sing', 'constructor']) {
      all(renderElement(el('Chips', { name: `k${type}`, type, items: chs }), ctx), 'Tag')[0]!.on!.click!();
      expect(fields.get(`/k${type}`)).toEqual(['p']);
    }
    all(renderElement(el('OptionCards', { name: 'kc', type: 'constructor', items: ocs }), ctx), 'Toggle')[0]!.on!.click!();
    expect(fields.get('/kc')).toBe('p'); // unknown type falls back to default (single -> string)
    expect(kids(renderElement(el('Chips', { name: 'c' }), ctx))).toEqual([]);
    expect(all(renderElement(el('Chips', { name: 'z', items: chs, defaultValue: 5 }), ctx), 'Tag').map((x) => x.props!.tone)).toEqual(['neutral', 'neutral']);
  });
  it('OptionCards single (default): inset Surface + Text + radio Toggle; click writes value', () => {
    const { ctx, fields } = fakeCtx();
    const e = el('OptionCards', { name: 'o', items: ocs }, 'oc');
    const n = renderElement(e, ctx);
    expect([...prims(n).keys()]).toEqual(['oc/o.p', 'oc/o.p/title', 'oc/o.p/sub', 'oc/o.p/t', 'oc/o.q', 'oc/o.q/title', 'oc/o.q/t']);
    expect(all(n, 'Surface')[0]!.props).toEqual({ variant: 'inset', tone: 'neutral' });
    expect(all(n, 'Toggle').map((x) => x.props)).toEqual([{ checked: false, kind: 'radio', label: '' }, { checked: false, kind: 'radio', label: '' }]);
    expect(all(n, 'Toggle').map((x) => x.label)).toEqual(['P', 'Q']); // label rendered once as Text; title used for accessibility label
    all(n, 'Toggle')[1]!.on!.click!();
    expect(fields.get('/o')).toBe('q');
    const after = renderElement(e, ctx);
    expect(all(after, 'Toggle').map((x) => x.props!.checked)).toEqual([false, true]);
    expect(all(after, 'Surface').map((x) => x.props!.tone)).toEqual(['neutral', 'accent']);
  });
  it('OptionCards multiple: array value, checkbox Toggle', () => {
    const { ctx, fields } = fakeCtx();
    const e = el('OptionCards', { name: 'o', type: 'multiple', items: ocs, defaultValue: ['p'] }, 'oc');
    expect(all(renderElement(e, ctx), 'Toggle').map((x) => [x.props!.kind, x.props!.checked])).toEqual([['checkbox', true], ['checkbox', false]]);
    all(renderElement(e, ctx), 'Toggle')[1]!.on!.click!();
    expect(fields.get('/o')).toEqual(['p', 'q']);
  });
});

describe('standalone *Item (no Fallback)', () => {
  it('render with the same logic, selection stored in ctx.local', () => {
    const { ctx, fields } = fakeCtx();
    const cases: [string, Record<string, unknown>, string, string][] = [
      ['CheckBoxItem', { label: 'A', description: 'd', name: 'a' }, 'Toggle', 'checkbox'],
      ['SwitchItem', { label: 'A', name: 'a' }, 'Toggle', 'switch'],
      ['RadioItem', { label: 'A', description: 'd', value: 'a' }, 'Toggle', 'radio'],
      ['ChipItem', { value: 'a', label: 'A' }, 'Tag', ''],
      ['OptionCard', { value: 'a', title: 'A' }, 'Toggle', 'radio'],
    ];
    for (const [t, props, prim, kind] of cases) {
      const e = el(t, props, `x-${t}`);
      const n = renderElement(e, ctx);
      expect(all(n, 'Fallback'), t).toEqual([]);
      const target = () => all(renderElement(e, ctx), prim as 'Toggle')[0]!;
      if (kind) expect(target().props!.kind).toBe(kind);
      target().on!.click!();
      expect(prim === 'Tag' ? target().props!.tone : target().props!.checked, t).toBe(prim === 'Tag' ? 'accent' : true);
    }
    expect(fields.size).toBe(0);
    const dc = createCore(); // standalone disabled items do not respond
    dc.reset('root = Stack([ChipItem("s", "Solo", null, true), OptionCard("o", "SoloCard", null, null, true)])\n');
    const before = JSON.stringify(dc.layout(400));
    for (const n of dc.layout(400).nodes) dc.dispatch({ type: 'click', key: n.key });
    expect(JSON.stringify(dc.layout(400))).toBe(before);
    const dn = renderElement(el('OptionCard', { value: 'o', title: 'T', disabled: true }, 'dis'), ctx);
    expect(all(dn, 'Toggle')[0]!.on).toBeUndefined();
    const dt = all(renderElement(el('ChipItem', { value: 'o', label: 'T', disabled: true }, 'dis2'), ctx), 'Tag')[0]!;
    expect([dt.on, dt.role]).toEqual([undefined, undefined]);
    for (const [t, props, prim] of cases) { // second click unchecks; change(bool) sets explicitly rather than toggling
      const e = el(t, props, `y-${t}`);
      const target = () => all(renderElement(e, ctx), prim as 'Toggle')[0]!;
      const on = () => (prim === 'Tag' ? target().props!.tone === 'accent' : target().props!.checked);
      target().on!.click!(); target().on!.click!();
      expect(on(), t).toBe(false);
      target().on!.change!(true); target().on!.change!(true);
      expect(on(), t).toBe(true);
      target().on!.change!(false);
      expect(on(), t).toBe(false);
    }
    expect(renderElement(el('SwitchItem', { name: 'a', defaultChecked: true }), ctx).children![0]!.props!.checked).toBe(true);
    expect(renderElement(el('CheckBoxItem', {}), ctx).children![0]!.on).toBeUndefined();
  });
});

const GROUPS = (v = '') =>
  'root = Stack([f])\n' +
  `f = Form("f", bs, [sl, cb, rg, sw, ch, oc, ta, dp, lb])\nbs = Buttons([Button("Go")])\nsl = Slider("s", "discrete", 0, 10, 2, [4], "Vol")\n` +
  'cb = CheckBoxGroup("c", [c1, c2, c3], null, $cv)\nc1 = CheckBoxItem("A", "da", "a")\nc3 = CheckBoxItem("C", "dc", "cc")\nc2 = CheckBoxItem("B", "db", "b", true)\n' +
  'rg = RadioGroup("r", [r1, r2], "y", null, $rv)\nr1 = RadioItem("X", "dx", "x")\nr2 = RadioItem("Y", "dy", "y")\n' +
  'sw = SwitchGroup("w", [SwitchItem("S1", "d1", "s1"), SwitchItem("S2", "d2", "s2")], "card", $wv)\n' +
  'ch = Chips("ch", "multiple", [ChipItem("p", "P"), ChipItem("q", "Q")])\n' +
  'oc = OptionCards("oc", "single", [OptionCard("p", "Pt", "sub"), OptionCard("q", "Qt")])\n' +
  'ta = TextArea("ta", "Notes", 4, null, $tv)\ndp = DatePicker("dp", "single")\nlb = Label("Hello")\n' + v;

describe('through real createCore and layout', () => {
  const core = () => { const c = createCore(); c.reset('$cv = {}\n$rv = ""\n$wv = {}\n$tv = ""\n' + GROUPS()); return c; };
  const find = (c: ReturnType<typeof createCore>, pred: (n: SceneNode) => boolean) =>
    c.layout(400).nodes.find((n) => pred(n))!;
  const toggle = (c: ReturnType<typeof createCore>, label: string) => find(c, (n) => n.primitive === 'Toggle' && n.label === label);

  it('scene is valid, all primitive nodes have non-zero rect, no Fallback', () => {
    const c = core();
    const scene = c.layout(400);
    expect(sceneProblems(scene)).toEqual([]);
    expect(scene.nodes.some((n) => n.primitive === 'Fallback')).toBe(false);
    for (const n of scene.nodes) expect(n.rect.w > 0 && n.rect.h > 0, `${n.key} ${n.primitive}`).toBe(true);
    const prim = (p: string) => scene.nodes.filter((n) => n.primitive === p).length;
    expect([prim('Slider'), prim('Toggle'), prim('Tag'), prim('Input')]).toEqual([1, 3 + 2 + 2 + 2, 2, 2]);
    expect(scene.nodes.filter((n) => n.primitive === 'Toggle').map((n) => n.props.kind)).toEqual(['checkbox', 'checkbox', 'checkbox', 'radio', 'radio', 'switch', 'switch', 'radio', 'radio']);
    expect(find(c, (n) => n.primitive === 'Input' && n.props.multiline === true).rect.h).toBe(4 * 3 * 8);
  });
  it('CheckBoxGroup writes Record<string, boolean> to $binding, preserving defaultChecked', () => {
    const c = core();
    expect(toggle(c, 'B').props.checked).toBe(true);
    c.dispatch({ type: 'click', key: toggle(c, 'A').key });
    expect(c.state().$cv).toEqual({ a: true, b: true, cc: false });
    c.dispatch({ type: 'click', key: toggle(c, 'B').key });
    expect(c.state().$cv).toEqual({ a: true, b: false, cc: false });
    expect(toggle(c, 'B').props.checked).toBe(false);
  });
  it('RadioGroup writes value; SwitchGroup writes Record', () => {
    const c = core();
    expect(toggle(c, 'Y').props.checked).toBe(true); // defaultValue
    c.dispatch({ type: 'click', key: toggle(c, 'X').key });
    expect(c.state().$rv).toBe('x');
    expect([toggle(c, 'X').props.checked, toggle(c, 'Y').props.checked]).toEqual([true, false]);
    c.dispatch({ type: 'change', key: toggle(c, 'S2').key, value: true });
    expect(c.state().$wv).toEqual({ s1: false, s2: true });
  });
  it('Slider: change with min 0, max 10, step 2 rounds to step and reflects in next layout', () => {
    const c = core();
    const key = find(c, (n) => n.primitive === 'Slider').key;
    expect(find(c, (n) => n.primitive === 'Slider').props.value).toBe(0.4); // defaultValue [4]
    c.dispatch({ type: 'change', key, value: 0.55 });
    expect(find(c, (n) => n.primitive === 'Slider').props.value).toBe(0.6);
    const free = createCore();
    free.reset('$v = [20]\nroot = Stack([Slider("s", "continuous", 0, 200, 1, [20], "L", null, $v)])\n');
    free.dispatch({ type: 'change', key: free.layout(400).nodes.find((n) => n.primitive === 'Slider')!.key, value: 0.5 });
    expect(free.state().$v).toEqual([100]);
  });
  it('Chips and OptionCards update form fields and reflect in next layout', () => {
    const c = core();
    c.dispatch({ type: 'click', key: find(c, (n) => n.label === 'P').key });
    c.dispatch({ type: 'click', key: find(c, (n) => n.label === 'Q').key });
    expect(c.layout(400).nodes.filter((n) => n.primitive === 'Tag').map((n) => n.props.tone)).toEqual(['accent', 'accent']);
    c.dispatch({ type: 'click', key: toggle(c, 'Qt').key });
    expect([toggle(c, 'Pt').props.checked, toggle(c, 'Qt').props.checked]).toEqual([false, true]);
  });
  it('TextArea: input and caret; DatePicker writes string', () => {
    const c = core();
    const key = find(c, (n) => n.primitive === 'Input' && n.props.multiline === true).key;
    c.dispatch({ type: 'input', key, value: 'hello', caret: 2 });
    expect(c.state().$tv).toBe('hello');
    expect(find(c, (n) => n.key === key).props).toMatchObject({ text: 'hello', caret: 2, multiline: true });
    const dp = find(c, (n) => n.primitive === 'Input' && n.props.multiline === false).key;
    c.dispatch({ type: 'input', key: dp, value: '2026-12-16', caret: 10 });
    expect(find(c, (n) => n.key === dp).props.text).toBe('2026-12-16');
  });
  it('Slider routes change -> on.change without mocks: 0..1 value maps to field units', () => {
    const c = createCore();
    c.reset('$v = [1]\nroot = Stack([Slider("s", "continuous", 0, 9, 1, [1], "L", null, $v)])\n');
    c.dispatch({ type: 'change', key: c.layout(400).nodes.find((n) => n.primitive === 'Slider')!.key, value: 7 / 9 });
    expect(c.state().$v).toEqual([expect.closeTo(7)]);
    const g = createCore(); // unbound: stored as form field
    g.reset('root = Stack([f])\nf = Form("f", bs, [Slider("s", "continuous", 0, 200, 1, [20], "L")])\nbs = Buttons([Button("Go")])\n');
    g.dispatch({ type: 'change', key: g.layout(400).nodes.find((n) => n.primitive === 'Slider')!.key, value: 0.5 });
    expect(g.layout(400).nodes.find((n) => n.primitive === 'Slider')!.props.value).toBe(0.5);
  });
});

describe('char-by-char stream', () => {
  const src = 'root = Stack([f])\n' + GROUPS().split('\n').slice(1).join('\n');
  it('primitive node paths never disappear or change primitive; mid-stream selection persists', () => {
    const rt = createRuntime({ spec: spec as unknown as LibrarySpec, onAction() {} });
    const { ctx, fields } = fakeCtx({ streaming: true });
    let prev = new Map<string, VNode>();
    let clicked = false;
    const at = src.indexOf('c2 = ') + 'c2 = CheckBoxItem("B", "db", "b", true)\n'.length;
    const rAt = src.indexOf('r2 = ') + 'r2 = RadioItem("Y", "dy", "y")\n'.length;
    for (let i = 1; i <= src.length; i++) {
      const { root } = rt.draw(src.slice(0, i), true);
      if (!root) continue;
      const vn = renderElement(root, ctx);
      const cur = prims(vn);
      for (const [k, n] of prev) expect(cur.get(k)?.primitive, `${k} @${i}`).toBe(n.primitive);
      for (const n of cur.values()) for (const v of Object.values(n.props ?? {})) expect(typeof v === 'number' ? Number.isFinite(v) : v !== undefined).toBe(true);
      if (i === at) { all(vn, 'Toggle').find((t) => t.label === 'C')!.on!.click!(); clicked = true; }
      if (i === rAt) all(vn, 'Toggle').find((t) => t.label === 'X')!.on!.click!();
      prev = cur;
    }
    expect(clicked).toBe(true);
    const final = renderElement(rt.draw(src, false).root!, ctx);
    const on = (label: string) => all(final, 'Toggle').find((t) => t.label === label)!.props!.checked;
    // selection happened after c2 (defined after c3) resolved; field f/c written, defaultChecked B preserved
    expect([on('A'), on('B'), on('C'), on('X'), on('Y')]).toEqual([false, true, true, true, false]);
    expect(fields.get('f/c')).toMatchObject({ cc: true });
    // item order is A, B, C per array, ids use componentId and do not shift as refs resolve
    expect(all(final, 'Toggle').slice(0, 3).map((t) => t.label)).toEqual(['A', 'B', 'C']);
    rt.dispose();
  });

  it('duplicate item [x, a, a]: keys do not disappear when x resolves', () => {
    const prog = 'root = Stack([cb])\ncb = CheckBoxGroup("c", [x, a, a])\na = CheckBoxItem("A", "", "a")\nx = CheckBoxItem("X", "", "x")\n';
    const rt = createRuntime({ spec: spec as unknown as LibrarySpec, onAction() {} });
    const { ctx } = fakeCtx({ streaming: true });
    let prev = new Map<string, VNode>();
    for (let i = 1; i <= prog.length; i++) {
      const { root } = rt.draw(prog.slice(0, i), true);
      if (!root) continue;
      const cur = prims(renderElement(root, ctx));
      for (const [k, n] of prev) expect(cur.get(k)?.primitive, `${k} @${i}`).toBe(n.primitive);
      prev = cur;
    }
    expect([...prev.keys()].filter((k) => k.endsWith('/t'))).toEqual(['root/cb/0/x/t', 'root/cb/0/a/t', 'root/cb/0/a~2/t']);
    rt.dispose();
  });
});

describe('Toggle with long label at width 320', () => {
  it('height grows with label length, description sits below Toggle', () => {
    const at = (label: string) => {
      const c = createCore();
      c.reset(`root = Stack([CheckBoxGroup("c", [CheckBoxItem("${label}", "desc", "a")])])\n`);
      const nodes = c.layout(320).nodes;
      expect(sceneProblems(c.layout(320))).toEqual([]);
      return { t: nodes.find((n) => n.primitive === 'Toggle')!, d: nodes.find((n) => n.props.text === 'desc')! };
    };
    const short = at('Short');
    const long = at('word '.repeat(40));
    expect(long.t.rect.h).toBeGreaterThan(short.t.rect.h);
    expect(long.d.rect.y).toBeGreaterThanOrEqual(long.t.rect.y + long.t.rect.h);
  });

  it('Toggle: short label has height 3 units; row streaming produces no zero-sized rect', () => {
    const c = createCore();
    c.reset('root = Stack([CheckBoxItem("A", "", "a")])\n');
    expect(c.layout(400).nodes.find((n) => n.primitive === 'Toggle')!.rect.h).toBe(24);
    const prog = 'root = Stack([a, b, c], "row")\na = CheckBoxItem("Agree", "", "a")\nb = RadioItem("R", "d", "r")\nc = SwitchItem(null, null, "s")\n';
    const s = createCore();
    for (const ch of prog) {
      s.push(ch);
      const scene = s.layout(400);
      expect(sceneProblems(scene)).toEqual([]);
      for (const n of scene.nodes) expect(n.rect.w > 0 && n.rect.h > 0, `${n.key} ${JSON.stringify(n.rect)} @${s.layout(400).nodes.length}`).toBe(true);
    }
  });
});
