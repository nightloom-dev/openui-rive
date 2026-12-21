import type { ComponentFn, El, Handlers, Ctx, VNode, VStyle } from '../types';
import { fieldBox, Input } from './forms';
import { asArray, column, isEl, obj, keysOf, look, str, textLeaf } from './render';

/** Число из пропса или поля: конечное число или числовая строка, иначе запасное. */
const num = (v: unknown, d: number): number => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : d;
};
const clamp01 = (v: number) => Math.min(Math.max(v, 0), 1);

export const Label: ComponentFn = (el) => textLeaf('', 'label', str(el.props.text));

// ponytail: поле — number[] по сигнатуре; рисуется только первый бегунок, остальные элементы пишутся как есть. Потолок: диапазонный Slider в ките
export const Slider: ComponentFn = (el, ctx) => {
  const name = str(el.props.name);
  const f = ctx.field(el, name);
  const first = (v: unknown) => (Array.isArray(v) ? v[0] : v);
  const min = num(el.props.min, 0);
  const span = Math.max(num(el.props.max, min) - min, 0);
  const step = num(el.props.step, 0);
  // знаков после запятой: по step (0.25 → 2), без step — 1; иначе подпись печатает «4.2454720083%»
  const places = step > 0 ? Math.min(/\.(\d+)/.exec(String(step))?.[1]?.length ?? 0, 10) : 1;
  const discrete = look({ discrete: true }, el.props.variant) === true && step > 0;
  const value = num(first(f.value), num(first(el.props.defaultValue), min));
  const label = str(el.props.label);
  const check = ctx.check?.(el, value); // видимое значение (с defaultValue), а не сырое поле
  return {
    id: '', primitive: 'Slider', role: 'slider', label: label || name, style: fieldBox(4), error: check?.error,
    // min/max/step: единицы поля для хоста (баббл значения изогнутого Slider, KIT.md `Slider.bent`); кит их не читает
    props: { value: span ? clamp01((value - min) / span) : 0, label, min, max: min + span, step },
    on: name ? { blur: check?.touch, change: (v) => {
      check?.touch();
      if (typeof v !== 'number' || !Number.isFinite(v)) return;
      let out = min + clamp01(v) * span;
      if (discrete) out = Math.min(min + Math.round((out - min) / step) * step, min + span);
      f.set([Number(out.toFixed(places)), ...(Array.isArray(f.value) ? f.value.slice(1) : [])]);
    } } : undefined,
  };
};

/** Как поле хранит выбор: record — Record<имя, boolean>; one — строка; many — массив строк. */
type Mode = 'record' | 'one' | 'many';
type Shape = (it: El, id: string, on: boolean, kind: string, go?: Handlers) => VNode;

/** `label` — для зеркала доступности, `shown` — подпись самого Toggle (в OptionCard она в Text, у Toggle пустая). */
const toggle = (it: El, label: string, on: boolean, kind: string, go?: Handlers, shown = label): VNode => ({
  id: 't', primitive: 'Toggle', role: 'toggle', label, props: { checked: on, kind, label: shown, ...(it.props.disabled === true ? { disabled: true } : {}) },
  text: { style: 'Toggle', text: shown }, style: { minH: 3, minW: 3 }, on: go,
});

const toggleRow: Shape = (it, id, on, kind, go) => {
  const label = str(it.props.label) || str(it.props.name) || str(it.props.value);
  const desc = str(it.props.description);
  return column(id, [toggle(it, label, on, kind, go), ...(desc ? [textLeaf('d', 'caption', desc)] : [])], 0.5);
};
// ponytail: вид «выключен» у чипа не рисуется (Tag неинтерактивный, disabled нет в KIT); апгрейд — правка KIT: сделать Tag интерактивным
const chipRow: Shape = (it, id, on, _k, go) => {
  const label = str(it.props.label);
  return {
    id, primitive: 'Tag', ...(it.props.disabled === true ? {} : { role: 'button' as const }), label, props: { label, tone: on ? 'accent' : 'neutral' },
    text: { style: 'Tag', text: label }, style: { pad: [0.5, 1], self: 'start' }, on: go,
  };
};
const cardRow: Shape = (it, id, on, kind, go) => {
  const title = str(it.props.title);
  const sub = str(it.props.subtitle);
  return {
    id, primitive: 'Surface', props: { variant: 'inset', tone: on ? 'accent' : 'neutral' }, style: { dir: 'column', gap: 1, pad: 1.5, grow: 1, minW: 20 },
    children: [textLeaf('title', 'label', title), ...(sub ? [textLeaf('sub', 'caption', sub)] : []), toggle(it, title, on, kind, go, '')],
  };
};

/** Состояние выбора группы: значение — только из поля формы, по устойчивому ключу элемента. */
function choice(el: El, ctx: Ctx, mode: Mode, items: El[], key: string) {
  const f = ctx.field(el, str(el.props.name));
  const k = (it: El) => str(it.props[key]);
  const v = f.value;
  if (mode === 'record') {
    const cur = obj(v);
    const on = (it: El) => (Object.hasOwn(cur, k(it)) ? cur[k(it)] === true : it.props.defaultChecked === true);
    // пишем состояние всех пунктов, чтобы defaultChecked не терялся после первого клика
    return { on, flip: (it: El) => f.set({ ...Object.fromEntries(items.filter(k).map((i) => [k(i), on(i)])), [k(it)]: !on(it) }) };
  }
  const cur = v === undefined || v === null || v === '' ? el.props.defaultValue : v;
  const list = (Array.isArray(cur) ? cur : [cur]).filter((x): x is string => typeof x === 'string');
  const on = (it: El) => list.includes(k(it));
  return { on, flip: (it: El) => f.set(mode === 'one' ? k(it) : on(it) ? list.filter((x) => x !== k(it)) : [...list, k(it)]) };
}

const group = (shape: Shape, key: string, style: VStyle, modeOf: (el: El) => Mode, kind?: string): ComponentFn => (el, ctx) => {
  const name = str(el.props.name);
  const items = asArray(el.props.items).filter(isEl);
  const mode = modeOf(el);
  const sel = choice(el, ctx, mode, items, key);
  const ids = keysOf(items);
  // проверяется видимый выбор (с defaultChecked/defaultValue), а не сырое значение поля
  const picked = items.filter((it) => str(it.props[key]) && sel.on(it));
  const check = ctx.check?.(el, mode === 'record' ? Object.fromEntries(items.filter((it) => str(it.props[key])).map((it) => [str(it.props[key]), sel.on(it)])) : mode === 'one' ? str(picked[0]?.props[key]) : picked.map((it) => str(it.props[key])));
  return {
    id: '', style, error: check?.error,
    children: items.map((it, i) => {
      const id = ids[i]!; // componentId, не индекс: индекс сдвигается, когда ссылка разрешилась
      // пункт кликабелен, когда его ключ выбора дописан: иначе ключ значения в поле меняется на каждом символе
      const closed = !ctx.streaming || el.partial === false || Object.keys(it.props).at(-1) !== key || (!it.statementId && i < items.length - 1) || Object.keys(el.props).at(-1) !== 'items';
      const live = closed && name && str(it.props[key]) && it.props.disabled !== true;
      const go: Handlers | undefined = live ? { click: () => { sel.flip(it); check?.touch(); }, change: (v) => { if (sel.on(it) !== !!v) { sel.flip(it); check?.touch(); } } } : undefined;
      return shape(it, id, sel.on(it), kind ?? (mode === 'one' ? 'radio' : 'checkbox'), go);
    }),
  };
};
const col: VStyle = { dir: 'column', gap: 1 };
// ponytail: SwitchGroup.variant, ChipItem.icon, OptionCard.topContent игнорируются — кит не различает варианты и не умеет иконки/картинки в этих примитивах
const rowWrap: VStyle = { dir: 'row', wrap: true, gap: 1 };
const typed = (d: Mode) => (el: El): Mode => look({ single: 'one' as Mode, multiple: 'many' as Mode }, el.props.type) ?? d;

/** Пункт без группы рисуется тем же кодом; выбор — ctx.local. */
const solo = (shape: Shape, key: string, kind: string): ComponentFn => (el, ctx) => {
  const [on, set] = ctx.local(el, 'on', el.props.defaultChecked === true);
  const go = str(el.props[key]) && el.props.disabled !== true ? { click: () => set(!on), change: (v: unknown) => set(!!v) } : undefined;
  return shape(el, '', on, kind, go);
};

const asInput = (el: El, ctx: Ctx, patch: (n: VNode) => VNode, props: Record<string, unknown> = {}): VNode => {
  const { on, ...n } = Input({ ...el, props: { ...el.props, ...props } }, ctx);
  return patch(str(el.props.name) ? { ...n, on } : n); // без имени ввод записался бы под пустым ключом
};

export const TextArea: ComponentFn = (el, ctx) => {
  const h = Math.max(num(el.props.rows, 3) * 3, 9);
  return asInput(el, ctx, (n) => ({ ...n, style: fieldBox(h), props: { ...n.props, multiline: true } }));
};
// ponytail: DatePicker — Input с ISO-датой (ГГГГ-ММ-ДД), без календаря; mode range ведёт себя как single (в спеке value: any, тип диапазона не задан); апгрейд: календарь из T3
export const DatePicker: ComponentFn = (el, ctx) =>
  asInput(el, ctx, (n) => ({ ...n, label: str(el.props.name) || n.label }), { placeholder: 'YYYY-MM-DD' });

/** Поля форм T2 (Label, TextArea, Slider, CheckBox*, Radio*, Switch*, Chips*, OptionCard*, DatePicker). */
export const forms2: Record<string, ComponentFn> = {
  Label, TextArea, DatePicker, Slider,
  CheckBoxGroup: group(toggleRow, 'name', col, () => 'record'), CheckBoxItem: solo(toggleRow, 'name', 'checkbox'),
  SwitchGroup: group(toggleRow, 'name', col, () => 'record', 'switch'), SwitchItem: solo(toggleRow, 'name', 'switch'),
  RadioGroup: group(toggleRow, 'value', col, () => 'one'), RadioItem: solo(toggleRow, 'value', 'radio'),
  Chips: group(chipRow, 'value', rowWrap, typed('many')), ChipItem: solo(chipRow, 'value', 'checkbox'),
  OptionCards: group(cardRow, 'value', rowWrap, typed('one')), OptionCard: solo(cardRow, 'value', 'radio'),
};
