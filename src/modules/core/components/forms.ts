import type { ComponentFn, Len, VNode, VStyle } from '../types';
import { elsOf, firstClick, keysOf, str, textLeaf } from './render';

// Field box: in a row, `w: '100%'` + `shrink: 1` splits remaining space evenly (buttons stay unshrunk) down to `minW`;
// in a column, `100%` stretches to full width (in a wrapping row it claims a full line).
export const fieldBox = (h?: Len): VStyle => ({ ...(h !== undefined && { h }), w: '100%', minW: 8, shrink: 1 });
const wrap = (id: string, style: VNode['style'], children: VNode[]): VNode[] => (children.length ? [{ id, style, children }] : []);

// Keep fixed wrapper IDs ('fields'/'buttons' and 'label'/'input'/'hint') so streaming arguments arriving in any order keep stable keys.
export const Form: ComponentFn = (el, ctx) => {
  const inner = ctx.within(str(el.props.name), () => go?.()); // buttons render after inner, so resolve submit lazily
  const fields = inner.children(el, 'fields');
  const buttons = inner.children(el, 'buttons');
  const go = firstClick(buttons);
  return { id: '', style: { dir: 'column', gap: 2 }, children: [...wrap('fields', { dir: 'column', gap: 2 }, fields), ...wrap('buttons', undefined, buttons)] };
};

export const FormControl: ComponentFn = (el, ctx) => {
  const { label, hint } = el.props;
  const inputs = ctx.children(el, 'input');
  const found = (ns: VNode[]): string | undefined => { for (const n of ns) { const e = n.error ?? (n.children && found(n.children)); if (e) return e; } };
  const error = found(inputs);
  return {
    id: '', style: { dir: 'column', gap: 1 },
    children: [
      ...(typeof label === 'string' ? [textLeaf('label', 'label', label)] : []),
      ...wrap('input', undefined, inputs),
      ...(typeof hint === 'string' ? [textLeaf('hint', 'caption', hint)] : []),
      ...(error ? [((n) => ({ ...n, props: { ...n.props, tone: 'negative' } }))(textLeaf('error', 'caption', error))] : []),
    ],
  };
};

export const Input: ComponentFn = (el, ctx) => {
  const name = str(el.props.name);
  const field = ctx.field(el, name);
  const raw = field.value;
  const value = typeof raw === 'string' ? raw : typeof raw === 'number' ? String(raw) : '';
  const [caret, setCaret] = ctx.local(el, 'caret', value.length);
  const [selEnd, setSelEnd] = ctx.local(el, 'selectionEnd', -1); // -1 means no selection
  const placeholder = str(el.props.placeholder);
  const label = placeholder || name;
  const check = ctx.check?.(el, raw);
  return {
    id: '', primitive: 'Input', role: 'input', label, style: fieldBox(5), error: check?.error,
    props: {
      text: el.props.type === 'password' ? '•'.repeat(value.length) : value, placeholder,
      caret: Number.isFinite(caret) ? Math.min(Math.max(caret, 0), value.length) : value.length, invalid: !!check?.error, multiline: false,
      ...(Number.isFinite(selEnd) && selEnd >= 0 && { selectionEnd: Math.min(selEnd, value.length) }),
    },
    // TextArea (via asInput in forms2) is multiline: Enter inserts a newline instead of submitting
    on: { input: (v, c, e) => { field.set(v); setCaret(c); setSelEnd(e ?? -1); }, blur: check?.touch, ...(ctx.submit && el.typeName !== 'TextArea' && { submit: ctx.submit }) },
  };
};

export const Select: ComponentFn = (el, ctx) => {
  const name = str(el.props.name);
  const field = ctx.field(el, name);
  const [open, setOpen] = ctx.local(el, 'open', false);
  const check = ctx.check?.(el, field.value);
  const items = elsOf(el.props.items, 'SelectItem');
  const keys = keysOf(items);
  // Select.size is ignored because kits render a single Select size.
  const label = str(items.find((i) => i.props.value === field.value)?.props.label) || str(el.props.placeholder);
  // Content-based width: measure current label, placeholder, and all options via zero-height layout-only probes
  // so picking an option never shifts row layout. Horizontal padding (21px each side) accounts for kit chrome and chevron.
  const probes = [label, str(el.props.placeholder), ...items.map((i) => str(i.props.label))].filter(Boolean)
    .map((t, i): VNode => ({ id: `w${i}`, text: { style: 'Select', text: t }, style: { h: 0 } }));
  return {
    id: '', style: { dir: 'column', gap: 0.5, ...fieldBox() },
    children: [
      { id: 'select', primitive: 'Select', error: check?.error, role: 'select', label: label || name, props: { label, open, invalid: !!check?.error }, style: { h: 5, pad: [0, '21px'] }, ...(probes.length && { children: probes }), on: { click: () => setOpen(!open) } },
      // Dropdown menu is an anchored overlay below the Select box so it does not push form fields; empty id preserves item keys.
      ...(open ? [{
        id: '', overlay: 'anchor', style: { dir: 'column' },
        children: items.map((item, i): VNode => {
          const text = str(item.props.label);
          return {
            id: `i:${keys[i]}`, primitive: 'MenuItem', role: 'button', label: text, props: { label: text, selected: item.props.value === field.value },
            text: { style: 'MenuItem', text }, style: { pad: [1, 2] },
            on: { click: () => { field.set(item.props.value); check?.touch(); setOpen(false); } },
          };
        }),
      } as VNode] : []),
    ],
  };
};

// SelectItem is not rendered standalone; Select reads it from props.items.
export const SelectItem: ComponentFn = (el) => ({
  id: '', primitive: 'MenuItem', props: { label: str(el.props.label), selected: false },
  text: { style: 'MenuItem', text: str(el.props.label) },
});
