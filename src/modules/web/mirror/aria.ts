import type { SceneNode } from '../../../contracts';

/** What the DOM mirror makes of an interactive node (SPEC §6.2): element tag, ARIA role and attributes. */
export interface Aria { tag: 'button' | 'div'; role: string; attrs: Record<string, string> }

const TOGGLE_ROLES: Record<string, string> = { checkbox: 'checkbox', radio: 'radio', switch: 'switch' };

/** `undefined` for a node without `role`: it has no element. MenuItem is `role: 'button'` in the scene and an `option` here. */
export function ariaOf(n: SceneNode): Aria | undefined {
  if (!n.role) return undefined;
  const p = n.props;
  const label = n.label ?? (typeof p.label === 'string' ? p.label : typeof p.text === 'string' ? p.text : '');
  const attrs: Record<string, string> = { 'aria-label': label };
  if (p.disabled === true) attrs['aria-disabled'] = 'true';
  if (n.primitive === 'MenuItem') {
    attrs['aria-selected'] = String(p.selected === true);
    return { tag: 'div', role: 'option', attrs };
  }
  switch (n.role) {
    case 'tab':
      attrs['aria-selected'] = String(p.selected === true);
      return { tag: 'button', role: 'tab', attrs };
    case 'toggle':
      attrs['aria-checked'] = String(p.checked === true);
      return { tag: 'button', role: TOGGLE_ROLES[String(p.kind)] ?? 'checkbox', attrs };
    case 'slider':
      Object.assign(attrs, { 'aria-valuemin': '0', 'aria-valuemax': '1', 'aria-valuenow': String(Number(p.value) || 0) });
      return { tag: 'div', role: 'slider', attrs };
    case 'select':
      attrs['aria-haspopup'] = 'listbox';
      return { tag: 'button', role: 'combobox', attrs };
    case 'input': // a stop in the Tab order: the host's hidden <input> is the one text field (input/text.ts)
      return { tag: 'div', role: 'textbox', attrs };
    default:
      return { tag: 'button', role: 'button', attrs };
  }
}

/** Slider step for the arrow keys (the value is 0..1). */
export const SLIDER_STEP = 0.05;
