import type { ComponentFn, Ctx, El, VNode, VStyle } from '../types';
import { asArray, cell, column, divider, elsOf, keysOf, look, obj, row, str, textLeaf } from './render';

type Tone = 'neutral' | 'accent' | 'positive' | 'negative' | 'warning';
const TONE: Record<string, Tone> = {
  neutral: 'neutral', info: 'accent', success: 'positive', warning: 'warning', error: 'negative', danger: 'negative',
};
const BTN: Record<string, string> = { primary: 'primary', secondary: 'secondary', tertiary: 'tertiary' };
/** Divider перед каждым узлом, кроме первого; id разделителя — по id следующего узла, чтобы не прыгал. */
const separated = (nodes: VNode[]): VNode[] => nodes.flatMap((n, i) => (i ? [divider(`d${n.id}`), n] : [n]));

// Surface всегда, даже пустой: путь не пропадает, когда текст приходит позже; pad даёт размер.
const callout = (hideable: boolean): ComponentFn => (el, ctx) => {
  // visible — $binding<boolean> (только у Callout): значение из поля; литерал resolveStateField отдаёт как есть.
  // Пока строка statement Callout дописывается, не рисуем: visible (или имя $binding в нём, `$save` → `$saved`) может прийти последним,
  // и тост с false мелькнёт и пропадёт (AC-4, 0et.85). Callout без visible появляется с концом своей строки.
  // ponytail: вложенный Callout (без своего statement) так не держится; upgrade — закрытость элемента из парсера
  if (hideable && ctx.streaming && el.statementId !== undefined && el.statementId === ctx.tail) return { id: '' };
  const visible = hideable ? ctx.field(el, 'visible', 'visible').value : undefined;
  if (visible === false) return { id: '' };
  const kids: VNode[] = [];
  if (str(el.props.title)) kids.push(textLeaf('title', 'label', str(el.props.title)));
  if (str(el.props.description)) kids.push(textLeaf('body', 'body', str(el.props.description)));
  return {
    id: '', primitive: 'Surface', props: { variant: 'inset', tone: look(TONE, el.props.variant) ?? 'neutral' },
    style: { dir: 'column', gap: 0.5, pad: 2 }, children: kids,
  };
};
export const Callout = callout(true);
export const TextCallout = callout(false);

export const CodeBlock: ComponentFn = (el) => ({
  id: '', primitive: 'Surface', props: { variant: 'inset', tone: 'neutral' }, style: { pad: 2 },
  children: [textLeaf('code', 'code', str(el.props.codeString))],
});

export const InlineHeader: ComponentFn = (el) =>
  column('', [
    textLeaf('heading', 'h3', str(el.props.heading)),
    ...(str(el.props.description) ? [textLeaf('description', 'caption', str(el.props.description))] : []),
  ], 0.5);

export const Separator: ComponentFn = (el) => ({
  ...divider(''),
  // w 100%: в ряду без ширины w = 0; minH/shrink: в растянутой колонке высота остаётся 1px
  style: el.props.orientation === 'vertical' ? { w: '1px', self: 'stretch' } : { h: '1px', minH: '1px', w: '100%', shrink: 1 },
});

export const tag = (id: string, text: string, tone: Tone): VNode => ({
  id, primitive: 'Tag', props: { label: text, tone }, text: { style: 'Tag', text }, style: { pad: [0.5, 1], self: 'start' },
});
// ponytail: size и icon игнорируются, пока кит не различает размеры Tag и не умеет иконки
export const Tag: ComponentFn = (el) => tag('', str(el.props.text), look(TONE, el.props.variant) ?? 'neutral');
export const TagBlock: ComponentFn = (el) => ({
  id: '', style: { dir: 'row', wrap: true, gap: 1 },
  children: asArray(el.props.tags).flatMap((t, i) => (typeof t === 'string' ? [tag(String(i), t, 'neutral')] : [])),
});

const ICON_PX = 16; // кегль глифа; блок 2×2 единицы кита
const icon = (id: string, name: string): VNode => ({ id, primitive: 'Icon', props: { name, tone: 'neutral', size: ICON_PX }, style: { w: 2, h: 2 } });
export const Icon: ComponentFn = (el) => icon('', str(el.props.name));

// Button — подложка с кликом; подпись — Text-ребёнок (measure у узла с детьми не работает), иконка — Icon-ребёнок.
export const IconButton: ComponentFn = (el, ctx) => {
  const text = str(el.props.name);
  const iconName = str(obj(obj(el.props.icon).props).name);
  const label = text || iconName;
  const click = ctx.action(el, 'action', label);
  return {
    id: '', primitive: 'Button', props: { label: '', variant: look(BTN, el.props.variant) ?? 'secondary' }, role: 'button', label,
    style: { dir: 'row', gap: 1, align: 'center', pad: [1, 2] },
    children: [icon('i', iconName), ...(text ? [textLeaf('t', 'label', text)] : [])], ...(click && { on: { click } }),
  };
};

// Кликабельный узел — заголовок (role/on только у primitive); действие приходит последним, путь title не меняется.
const listItem = (el: El, ctx: Ctx, id: string, n?: number): VNode => {
  const title = str(el.props.title);
  const image = obj(el.props.image);
  const click = ctx.action(el, 'action', str(el.props.actionLabel) || title);
  const text: VNode[] = [];
  // ponytail: size игнорируется, кликабельна только строка заголовка; upgrade — Surface-строка
  if (title) text.push({ ...textLeaf('title', 'body', title), ...(click && { role: 'button' as const, label: title, on: { click } }) });
  if (str(el.props.subtitle)) text.push(textLeaf('subtitle', 'caption', str(el.props.subtitle)));
  return row(id, [
    ...(n === undefined ? [] : [{ ...textLeaf('num', 'label', `${n}.`), style: { w: 3 } }]),
    ...(str(image.src) ? [picture(ctx, str(image.src), str(image.alt), { w: 6, h: 6 })] : []),
    { id: 'text', style: { dir: 'column', gap: 0.5, grow: 1, w: 0 }, children: text },
  ]);
};
export const ListItem: ComponentFn = (el, ctx) => listItem(el, ctx, '');
export const ListBlock: ComponentFn = (el, ctx) => {
  const items = elsOf(el.props.items, 'ListItem');
  const keys = keysOf(items); // один пункт дважды в списке: id среди соседей уникален
  return column('', separated(items.map((it, i) => listItem(it, ctx, `r:${keys[i]}`, el.props.variant === 'number' ? i + 1 : undefined))));
};

// ponytail: rightVariant number не меняет вид (нет табличных цифр в ките); size игнорируется
export const EntityList: ComponentFn = (el) => {
  const line = (id: string, v: unknown, style: string): VNode[] => {
    const { left, right } = obj(v);
    return str(left) || str(right) ? [row(id, [cell('l', style, str(left)), cell('r', style, str(right))])] : [];
  };
  const rows = asArray(el.props.rows).flatMap((r, i) => line(`r${i}`, r, 'body'));
  return column('', separated([...line('h', el.props.header, 'label'), ...rows, ...line('f', el.props.footer, 'label')]));
};

// Image и Ghost на разных путях (image/ghost): alt раньше src не даёт одному пути два примитива.
// ponytail: недописанный src ("ht") уходит в Image; El.partial не годится — в стриме он снова становится true у уже дописанного элемента (проверено), Image→Ghost нарушил бы AC-4
// Без src: призрак при ghosts, иначе пустой Image на том же пути image (primitive не меняется, когда src дойдёт).
export const picture = (ctx: Ctx, src: string, alt: string, style: VStyle): VNode =>
  src || !ctx.ghosts
    ? { id: 'image', primitive: 'Image', props: { src }, label: alt, style }
    : { id: 'ghost', primitive: 'Ghost', props: { kind: 'block' }, style };
export const Image: ComponentFn = (el, ctx) => ({ ...column('', [picture(ctx, str(el.props.src), str(el.props.alt), { aspect: 16 / 9, w: '100%' })]), style: { dir: 'column', gap: 1, shrink: 1 } });

export const content: Record<string, ComponentFn> = {
  Callout, TextCallout, CodeBlock, InlineHeader, Separator, Tag, TagBlock, Icon, IconButton, ListBlock, ListItem, EntityList, Image,
};
