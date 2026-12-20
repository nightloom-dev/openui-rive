import type { ComponentFn, Len, VNode, VStyle } from '../types';
import { elsOf, firstClick, keysOf, str, textLeaf } from './render';

// Поле в ряду: основа 100% и shrink делят остаток поровну (у кнопок и прочих полей без shrink нет, у Separator и Image shrink 1), minW — предел сжатия; в колонке 100% = stretch.
// ponytail: в ряду с wrap поле занимает строку целиком (основа 100%), кнопка уходит ниже; апгрейд — grow + minW, но grow растягивает поле по высоте в растянутой колонке
export const fieldBox = (h?: Len): VStyle => ({ ...(h !== undefined && { h }), w: '100%', minW: 8, shrink: 1 });
const wrap = (id: string, style: VNode['style'], children: VNode[]): VNode[] => (children.length ? [{ id, style, children }] : []);

// Пути 'fields' / 'buttons' и 'label' / 'input' / 'hint' фиксированы: аргументы стрима приходят в любом порядке (AC-4).
export const Form: ComponentFn = (el, ctx) => {
  const inner = ctx.within(str(el.props.name), () => go?.()); // кнопки рисуются после inner: submit ленивый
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
  const [selEnd, setSelEnd] = ctx.local(el, 'selectionEnd', -1); // -1: выделения нет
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
    // TextArea (asInput в forms2) — многострочный: Enter там перевод строки, submit не нужен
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
  // ponytail: Select.size не читается — кит рисует один размер; апгрейд: size в KIT
  const label = str(items.find((i) => i.props.value === field.value)?.props.label) || str(el.props.placeholder);
  // Ширина по содержимому: каждая из подписей (значение, placeholder, пункты) меряется стилем Select отдельным невидимым ребёнком (h 0, без primitive — в сцену не попадает);
  // ширина узла = максимум + поля артборда, поэтому выбор пункта не двигает ряд. Кит рисует подпись из props.label.
  // ponytail: поля — 21px с каждой стороны = space (макс. 10, blueprint) + focus.gap (макс. 4) + 6 (половина шеврона 12px) + 1 запас под snap ширины хостом; точнее — если Kit отдаст поля
  const probes = [label, str(el.props.placeholder), ...items.map((i) => str(i.props.label))].filter(Boolean)
    .map((t, i): VNode => ({ id: `w${i}`, text: { style: 'Select', text: t }, style: { h: 0 } }));
  return {
    id: '', style: { dir: 'column', gap: 0.5, ...fieldBox() },
    children: [
      { id: 'select', primitive: 'Select', error: check?.error, role: 'select', label: label || name, props: { label, open, invalid: !!check?.error }, style: { h: 5, pad: [0, '21px'] }, ...(probes.length && { children: probes }), on: { click: () => setOpen(!open) } },
      // меню — якорный overlay под контейнером Select: форма не сдвигается; id '' — ключи пунктов прежние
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

// SelectItem отдельно не рисуется — его читает Select из props.items
export const SelectItem: ComponentFn = (el) => ({
  id: '', primitive: 'MenuItem', props: { label: str(el.props.label), selected: false },
  text: { style: 'MenuItem', text: str(el.props.label) },
});
