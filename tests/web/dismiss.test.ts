import { expect, test, vi } from 'vitest';
import type { HostEvent, SceneNode } from '../../src/contracts';
import { createMirror } from '../../src/modules/web/mirror';
import { createTextField } from '../../src/modules/web/input/text';

// A just-enough DOM: elements keep their handlers, nothing else is looked at.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type El = Record<string, any>;
function fakeEl(doc: El, tag: string): El {
  const h: Record<string, ((e: unknown) => void)[]> = {};
  const el: El = {
    localName: tag, tagName: tag.toUpperCase(), ownerDocument: doc, dataset: {}, style: {}, children: [], firstChild: null, nextSibling: null,
    addEventListener: (t: string, f: (e: unknown) => void) => (h[t] ??= []).push(f),
    removeEventListener() {}, setAttribute() {}, removeAttribute() {}, focus() {}, blur() {}, remove() {}, setSelectionRange() {},
    append(c: El) { el.children.push(c); }, insertBefore(c: El) { el.children.push(c); }, contains: () => false,
    fire: (t: string, e: unknown) => { for (const f of h[t] ?? []) f(e); },
  };
  return el;
}
const fakeDoc = () => {
  const doc: El = { body: null, activeElement: null, defaultView: {}, addEventListener() {}, removeEventListener() {}, createElement: (t: string) => fakeEl(doc, t) };
  doc.body = fakeEl(doc, 'body');
  return doc;
};
const key = (k: string) => ({ key: k, preventDefault() {}, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false });
const input: SceneNode = { key: 'in', primitive: 'Input', rect: { x: 0, y: 0, w: 10, h: 10 }, z: 0, role: 'input', props: { text: '' } };

test('Escape in the hidden text field sends dismiss', () => {
  const doc = fakeDoc();
  const events: HostEvent[] = [];
  const field = createTextField(doc as unknown as Document, (e) => events.push(e), () => 'in', doc as unknown as ParentNode);
  field.sync(input, { x: 0, y: 0, w: 10, h: 10 });
  const el = doc.body.children[0];
  el.fire('keydown', key('Escape'));
  expect(events).toEqual([{ type: 'dismiss' }]);
});

test('Escape in a DOM mirror element sends dismiss, other keys do not', () => {
  const doc = fakeDoc();
  const events: HostEvent[] = [];
  const container = fakeEl(doc, 'div');
  container.getBoundingClientRect = () => ({});
  const mirror = createMirror(container as unknown as HTMLElement, { dispatch: (e) => events.push(e), focusedKey: () => null });
  mirror.setScene({ width: 10, height: 10, nodes: [{ ...input, key: 'b', primitive: 'Button', role: 'button', props: { label: 'b' } }] });
  const el = container.children[0].children[0];
  el.onkeydown(key('a'));
  expect(events).toEqual([]);
  el.onblur({ relatedTarget: null }); // blur is just blur: Tab sends it before the next focus
  expect(events).toEqual([{ type: 'blur', key: 'b' }]);
  events.splice(0);
  el.onkeydown(key('Escape'));
  expect(events).toEqual([{ type: 'dismiss' }]);
});

test('text field blur: another host\'s field with the same key is a blur; the Tab pass and the own mirror element are not', () => {
  const doc = fakeDoc();
  const events: HostEvent[] = [];
  const field = createTextField(doc as unknown as Document, (e) => events.push(e), () => 'in', doc as unknown as ParentNode);
  field.sync(input, { x: 0, y: 0, w: 10, h: 10 });
  const el = doc.body.children[0];
  const to = (localName: string, k?: string) => ({ relatedTarget: { localName, dataset: { key: k } } });
  el.fire('blur', to('input', 'in'));
  expect(events).toEqual([{ type: 'blur', key: 'in' }]);
  events.splice(0);
  el.fire('blur', to('div', 'in'));
  el.fire('blur', to('div', 'other'));
  expect(events).toEqual([{ type: 'blur', key: 'in' }]); // only the one to another key
});

test('Tab pass: the blur it causes is not sent; a Tab the page prevents gives the field its focus back', () => {
  vi.useFakeTimers();
  vi.stubGlobal('CSS', { escape: (s: string) => s });
  const doc = fakeDoc();
  const events: HostEvent[] = [];
  const mirror = fakeEl(doc, 'div');
  const scope = { querySelectorAll: () => [mirror], addEventListener() {}, removeEventListener() {} };
  const field = createTextField(doc as unknown as Document, (e) => events.push(e), () => 'in', scope as unknown as ParentNode);
  field.sync(input, { x: 0, y: 0, w: 10, h: 10 });
  const el = doc.body.children[0];
  let refocused = 0;
  el.focus = () => { refocused++; doc.activeElement = el; };
  mirror.focus = () => { doc.activeElement = mirror; el.fire('blur', { relatedTarget: { localName: 'x-host', dataset: {} } }); };
  const tab = (defaultPrevented: boolean) => el.fire('keydown', { key: 'Tab', defaultPrevented });
  refocused = 0;
  tab(false);
  vi.runAllTimers();
  expect(events).toEqual([]); // shadow-root retargeting: no spurious blur
  expect(refocused).toBe(0);
  tab(true);
  vi.runAllTimers();
  expect(refocused).toBe(1);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('open Modal (Scrim with a role): Tab stays on nodes above the Scrim and wraps; page nodes lose their Tab stop', () => {
  const doc = fakeDoc();
  const container = fakeEl(doc, 'div');
  container.getBoundingClientRect = () => ({});
  const mirror = createMirror(container as unknown as HTMLElement, { dispatch() {}, focusedKey: () => null });
  const n = (k: string, z: number, primitive: SceneNode['primitive'] = 'Button'): SceneNode => ({ ...input, key: k, primitive, role: 'button', z, props: { label: k } });
  const scene = (nodes: SceneNode[]) => mirror.setScene({ width: 10, height: 10, nodes });
  scene([n('page', 0), n('scrim', 5, 'Scrim'), n('a', 6), n('b', 6)]);
  const els = Object.fromEntries(container.children[0].children.map((e: El) => [e.dataset.key, e]));
  const focused: string[] = [];
  for (const e of Object.values(els)) e.focus = () => focused.push(e.dataset.key);
  expect([els.page.tabIndex, els.scrim.tabIndex, els.a.tabIndex]).toEqual([-1, -1, 0]);
  const tab = (k: string, shiftKey = false) => { let stopped = false; els[k].onkeydown({ ...key('Tab'), shiftKey, preventDefault: () => { stopped = true; } }); return stopped; };
  expect(tab('b')).toBe(true); // last: wraps to the first
  expect(tab('a', true)).toBe(true); // first, Shift: wraps to the last
  expect(tab('a')).toBe(false); // in between: the browser moves on
  expect(focused).toEqual(['a', 'b']);
  scene([n('page', 0), n('a', 6)]); // Modal closed
  expect(els.page.tabIndex).toBe(0);
  expect(tab('page')).toBe(false);
});
