import { describe, expect, it } from 'vitest';
import { registry, renderElement } from '../../src/modules/core/components/index';
import type { Ctx, El, VNode } from '../../src/modules/core/types';
import { el, fakeCtx } from './fake-ctx';

const kids = (n: VNode) => n.children ?? [];
/** Карта путь → примитив по всему дереву. */
function prims(n: VNode, path = ''): Record<string, string> {
  const p = [path, n.id].filter(Boolean).join('/');
  return Object.assign(n.primitive ? { [p]: n.primitive } : {}, ...kids(n).map((c) => prims(c, p)));
}
const items = [el('SelectItem', { value: 'a', label: 'Alpha' }, 'i1'), el('SelectItem', { value: 'b', label: 'Beta' }, 'i2')];

describe('Input', () => {
  it('дерево, значение из поля, каретка из local; on.input пишет оба', () => {
    const { ctx, fields } = fakeCtx();
    const e = el('Input', { name: 'q', placeholder: 'Search', value: 'ab' });
    const n = renderElement(e, ctx);
    expect(n).toMatchObject({ primitive: 'Input', role: 'input', label: 'Search', style: { h: 5 }, props: { text: 'ab', placeholder: 'Search', caret: 2, invalid: false, multiline: false } });
    n.on!.input!('abcd', 1);
    expect(fields.get('/q')).toBe('abcd');
    expect(renderElement(e, ctx).props).toMatchObject({ text: 'abcd', caret: 1 });
    expect(renderElement(el('Input', { name: 'n' }), ctx)).toMatchObject({ label: 'n', props: { text: '', caret: 0 } });
  });
  it('каретка зажимается в 0..длина текста', () => {
    const { ctx } = fakeCtx();
    const e = el('Input', { name: 'q', value: 'ab' });
    renderElement(e, ctx).on!.input!('ab', 99);
    expect(renderElement(e, ctx).props!.caret).toBe(2);
    renderElement(e, ctx).on!.input!('ab', -3);
    expect(renderElement(e, ctx).props!.caret).toBe(0);
    renderElement(e, ctx).on!.input!('ab', NaN);
    expect(renderElement(e, ctx).props!.caret).toBe(2);
  });
  it('password маскирует по длине, каретка по длине', () => {
    const { ctx } = fakeCtx();
    const e = el('Input', { name: 'p', type: 'password', value: 'abc' });
    renderElement(e, ctx).on!.input!('abcd', 3);
    expect(renderElement(e, ctx).props).toMatchObject({ text: '••••', caret: 3 });
    expect(renderElement(el('Input', { name: 'p2', type: 'passw', value: 'abc' }), ctx).props!.text).toBe('abc');
  });
  it('число → строка, null/мусор → пустая строка', () => {
    const { ctx } = fakeCtx();
    for (const [value, text] of [[5, '5'], [null, ''], [undefined, ''], [{}, ''], [[], '']] as const)
      expect(renderElement(el('Input', { name: 'q', value, placeholder: 5, type: 3 }), ctx).props).toMatchObject({ text, placeholder: '' });
    expect(renderElement(el('Input', {}), ctx).props!.text).toBe('');
  });
});

describe('Select', () => {
  const e = el('Select', { name: 's', items, placeholder: 'Pick' }, 'sel');
  it('закрыт: один Select с placeholder; клик открывает, MenuItem на каждый item', () => {
    const { ctx } = fakeCtx();
    const n = renderElement(e, ctx);
    expect(prims(n)).toEqual({ select: 'Select' });
    expect(kids(n)[0]!).toMatchObject({ role: 'select', props: { label: 'Pick', open: false } });
    kids(n)[0]!.on!.click!();
    const open = renderElement(e, ctx);
    expect(kids(open)[0]!.props).toMatchObject({ label: 'Pick', open: true });
    expect(prims(open)).toEqual({ select: 'Select', item0: 'MenuItem', item1: 'MenuItem' });
    expect(kids(open).slice(1).map((c) => [c.role, c.props])).toEqual([['button', { label: 'Alpha', selected: false }], ['button', { label: 'Beta', selected: false }]]);
    kids(open)[0]!.on!.click!();
    expect(kids(renderElement(e, ctx))).toHaveLength(1);
  });
  it('выбор пункта пишет значение, закрывает, label и selected меняются', () => {
    const { ctx, fields } = fakeCtx();
    renderElement(e, ctx).children![0]!.on!.click!();
    kids(renderElement(e, ctx))[2]!.on!.click!();
    expect(fields.get('/s')).toBe('b');
    const after = renderElement(e, ctx);
    expect(kids(after)).toHaveLength(1);
    expect(kids(after)[0]!.props).toMatchObject({ label: 'Beta', open: false });
    kids(after)[0]!.on!.click!();
    expect(kids(renderElement(e, ctx)).slice(1).map((c) => c.props!.selected)).toEqual([false, true]);
  });
  it('мусорные items не бросают; fallback нет', () => {
    const { ctx } = fakeCtx();
    for (const v of [undefined, null, 'x', 5, {}, [1, null, 'a', { typeName: 5 }]]) {
      const n = renderElement(el('Select', { name: 's', items: v }), ctx);
      expect(prims(n)).toEqual({ select: 'Select' });
      expect(kids(n)[0]!.props).toEqual({ label: '', open: false });
    }
  });
  it('local не делится между компонентами (ключ включает componentId)', () => {
    const { ctx } = fakeCtx();
    const other = el('Select', { name: 't', items }, 'other');
    renderElement(e, ctx).children![0]!.on!.click!();
    expect(kids(renderElement(e, ctx))[0]!.props!.open).toBe(true);
    expect(kids(renderElement(other, ctx))[0]!.props!.open).toBe(false);
  });
  it('SelectItem: MenuItem без обработчика', () => {
    const n = renderElement(items[0]!, fakeCtx().ctx);
    expect(n).toMatchObject({ primitive: 'MenuItem', props: { label: 'Alpha', selected: false } });
    expect(n.on).toBeUndefined();
  });
});

describe('Form / FormControl', () => {
  it('пять компонентов в registry', () => {
    for (const k of ['Form', 'FormControl', 'Input', 'Select', 'SelectItem']) expect(registry).toHaveProperty(k);
  });
  it('Form: column gap 2, поля затем кнопки, formName у потомков, Fallback нет', () => {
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
  it('пути стабильны, когда поля и hint приходят позже', () => {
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
  it('FormControl: label, input, hint со стилями; мусор не бросает', () => {
    const { ctx } = fakeCtx();
    const n = renderElement(el('FormControl', { label: 'L', input: el('Input', { name: 'q' }), hint: 'H' }), ctx);
    expect(kids(n).map((c) => c.id)).toEqual(['label', 'input', 'hint']);
    expect(kids(n)[0]!).toMatchObject({ props: { text: 'L', style: 'label', tone: 'neutral' }, text: { style: 'label', text: 'L' } });
    expect(kids(n)[2]!).toMatchObject({ props: { text: 'H', style: 'caption', tone: 'neutral' } });
    for (const name of ['Form', 'FormControl']) expect(kids(renderElement(el(name, { name: 3, label: 5, hint: 1, input: 'x', fields: 4, buttons: [null, { typeName: 5 }] }), ctx))).toEqual([]);
  });
});
