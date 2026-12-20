import { expect, test } from 'vitest';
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
