import { expect, test } from 'vitest';
import type { HostEvent, SceneNode } from '../../src/contracts';
import { createTextField } from '../../src/modules/web/input/text';

// A just-enough DOM with a text field that keeps value and selection like a browser's.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type El = Record<string, any>;
function fakeEl(doc: El): El {
  const h: Record<string, ((e: unknown) => void)[]> = {};
  const el: El = {
    localName: 'input', dataset: {}, style: {}, value: '', selectionStart: 0, selectionEnd: 0,
    addEventListener: (t: string, f: (e: unknown) => void) => (h[t] ??= []).push(f),
    setAttribute() {}, remove() {}, blur() {}, append() {},
    focus() { doc.activeElement = el; },
    setSelectionRange(a: number, b: number) { el.selectionStart = a; el.selectionEnd = b; },
    fire: (t: string, e: unknown = {}) => { for (const f of h[t] ?? []) f(e); },
  };
  return el;
}
function setup(props: SceneNode['props']) {
  const doc: El = { activeElement: null, addEventListener() {}, removeEventListener() {}, createElement: () => fakeEl(doc) };
  doc.body = { append() {} };
  const events: HostEvent[] = [];
  const created: El[] = [];
  doc.createElement = () => { const e = fakeEl(doc); created.push(e); return e; };
  const field = createTextField(doc as unknown as Document, (e) => events.push(e), () => 'in', doc as unknown as ParentNode);
  const node = (p: SceneNode['props']): SceneNode => ({ key: 'in', primitive: 'Input', rect: { x: 0, y: 0, w: 10, h: 10 }, z: 0, role: 'input', props: p });
  field.sync(node(props), { x: 0, y: 0, w: 10, h: 10 });
  return { field, events, el: created[0]!, node };
}

test('a selection in the field goes to Core as caret and selectionEnd; a collapsed one has no selectionEnd', () => {
  const { el, events } = setup({ text: 'hello world', caret: 11 });
  el.setSelectionRange(0, 11); // Ctrl+A
  el.fire('input');
  expect(events).toEqual([{ type: 'input', key: 'in', value: 'hello world', caret: 0, selectionEnd: 11 }]);
  events.length = 0;
  el.setSelectionRange(3, 5); // Shift+ArrowLeft twice from 5 would be 3..5
  el.fire('input');
  expect(events).toEqual([{ type: 'input', key: 'in', value: 'hello world', caret: 3, selectionEnd: 5 }]);
  events.length = 0;
  el.setSelectionRange(3, 3);
  el.fire('input');
  expect(events).toEqual([{ type: 'input', key: 'in', value: 'hello world', caret: 3 }]);
});

test('write keeps the selection Core sends instead of collapsing it', () => {
  const { el } = setup({ text: 'hello world', caret: 2, selectionEnd: 7 });
  expect([el.selectionStart, el.selectionEnd]).toEqual([2, 7]);
});

test('double click selects the word at the index and reports it; between words nothing', () => {
  const { field, el, events } = setup({ text: 'hello big world', caret: 15 });
  expect(field.selectWord(7)).toBe(true);
  expect([el.selectionStart, el.selectionEnd]).toEqual([6, 9]);
  expect(events).toEqual([{ type: 'input', key: 'in', value: 'hello big world', caret: 6, selectionEnd: 9 }]);
  field.sync(null, null);
  expect(field.selectWord(1)).toBe(false);
});
