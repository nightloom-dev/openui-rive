import { expect, test } from 'vitest';
import type { SceneNode } from '../../src/contracts';
import { ariaOf } from '../../src/modules/web/mirror/aria';

const node = (primitive: SceneNode['primitive'], role: SceneNode['role'], props: SceneNode['props'] = {}, label?: string): SceneNode =>
  ({ key: 'k', primitive, rect: { x: 0, y: 0, w: 1, h: 1 }, z: 0, props, role, ...(label ? { label } : {}) });

test('no role: no element', () => expect(ariaOf(node('Text', undefined))).toBeUndefined());

test('label: node.label, then props.label, then props.text', () => {
  expect(ariaOf(node('Button', 'button', { label: 'B' }, 'L'))!.attrs['aria-label']).toBe('L');
  expect(ariaOf(node('Button', 'button', { label: 'B' }))!.attrs['aria-label']).toBe('B');
  expect(ariaOf(node('Input', 'input', { text: 'T' }))!.attrs['aria-label']).toBe('T');
});

test('MenuItem (scene role button) is an option with aria-selected', () => {
  const a = ariaOf(node('MenuItem', 'button', { label: 'x', selected: true }))!;
  expect([a.role, a.attrs['aria-selected']]).toEqual(['option', 'true']);
});

test('state attributes by role', () => {
  expect(ariaOf(node('Toggle', 'toggle', { checked: true, kind: 'switch' }))).toMatchObject({ role: 'switch', attrs: { 'aria-checked': 'true' } });
  expect(ariaOf(node('Toggle', 'toggle', { checked: false }))).toMatchObject({ role: 'checkbox', attrs: { 'aria-checked': 'false' } });
  expect(ariaOf(node('Slider', 'slider', { value: 0.4 }))).toMatchObject({ role: 'slider', attrs: { 'aria-valuenow': '0.4', 'aria-valuemax': '1' } });
  expect(ariaOf(node('Tab', 'tab', { selected: true }))).toMatchObject({ role: 'tab', attrs: { 'aria-selected': 'true' } });
  expect(ariaOf(node('Select', 'select'))!.role).toBe('combobox');
  expect(ariaOf(node('Input', 'input'))).toMatchObject({ tag: 'div', role: 'textbox' }); // the text field is the host's
  expect(ariaOf(node('Button', 'button', { disabled: true }))!.attrs['aria-disabled']).toBe('true');
});
