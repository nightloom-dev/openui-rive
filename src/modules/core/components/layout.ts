import type { ComponentFn, El, Len, VNode, VStyle } from '../types';
import { look, textLeaf } from './render';

const GAP: Record<string, Len> = { none: 0, xs: 0.5, s: 1, m: 2, l: 3, xl: 4, '2xl': 6 };
const DIR: Record<string, 'row' | 'column'> = { row: 'row', column: 'column' };
// ponytail: baseline → start, around/evenly → between, пока VStyle их не знает
const ALIGN: Record<string, VStyle['align']> = { start: 'start', center: 'center', end: 'end', stretch: 'stretch', baseline: 'start' };
const JUSTIFY: Record<string, VStyle['justify']> = {
  start: 'start', center: 'center', end: 'end', between: 'between', around: 'between', evenly: 'between',
};
const VARIANT: Record<string, string> = { card: 'card', sunk: 'inset', clear: 'clear' };

function flex(el: El): VStyle {
  const { direction, gap, align, justify, wrap } = el.props;
  const style: VStyle = { dir: look(DIR, direction) ?? 'column', gap: look(GAP, gap) ?? 2 };
  const a = look(ALIGN, align);
  if (a) style.align = a;
  const j = look(JUSTIFY, justify);
  if (j) style.justify = j;
  if (wrap === true) style.wrap = true;
  return style;
}

// Ряд с wrap: дети делят ряд поровну — основа 24 (192 px при space 8) + grow 1: перенос идёт по основе. Растёт всё, кроме короткого списка NATURAL
// (новый компонент по умолчанию — блок: узел естественной ширины со своими растущими ячейками схлопывается в w=0). Свою `w` (поля форм: 100%) не трогаем.
// Тип ребёнка — по typeName его элемента (VNode имени не знает; связь по owner = componentId). maxW 100%: основа не шире родителя (Yoga: minW перебил бы maxW, поэтому основа, не minW).
// NATURAL — своей ширины: CSS flex-wrap без flex-grow их не растягивает. Stack без wrap в ряду с wrap — тоже (ряд кнопок, подпись+тег).
const NATURAL = new Set(['TextContent', 'MarkDownRenderer', 'CardHeader', 'Text', 'BoldText', 'Label', 'InlineHeader', 'Tag', 'TagBlock', 'Button', 'Buttons', 'IconButton', 'Icon', 'Select', 'Image', 'Callout', 'TextCallout', 'CodeBlock', 'Separator']);
// ponytail: основа 24 (192 px при space 8) — один порог для любого блока (карточка с графиком читается от ~190 px); upgrade — порог от типа блока
function grown(el: El, style: VStyle, kids: VNode[]): VNode[] {
  if (!style.wrap || style.dir !== 'row') return kids;
  const types = new Map<string, El>();
  for (const c of [el.props.children].flat()) if (c && typeof c === 'object' && typeof (c as El).typeName === 'string') types.set(String((c as El).componentId), c as El);
  const block = (k: VNode) => {
    const c = k.owner === undefined ? undefined : types.get(k.owner);
    return !!c && k.style?.w === undefined && !NATURAL.has(c.typeName) && (c.typeName !== 'Stack' || look(DIR, c.props.direction) !== 'row' || c.props.wrap === true);
  };
  return kids.map((k) => (block(k) ? { ...k, style: { ...k.style, w: 24, maxW: '100%', grow: 1 } } : k));
}

export const Stack: ComponentFn = (el, ctx) => { const style = flex(el); return { id: '', style, children: grown(el, style, ctx.children(el, 'children')) }; };

// Surface всегда, в том числе у clear: иначе ключ owner исчезает, когда variant приходит в конце стрима
export const Card: ComponentFn = (el, ctx) => {
  const style = flex(el);
  return { id: '', primitive: 'Surface', props: { variant: look(VARIANT, el.props.variant) ?? 'card', tone: 'neutral' }, style: { ...style, pad: 2 }, children: grown(el, style, ctx.children(el, 'children')) };
};

export const CardHeader: ComponentFn = (el) => {
  const { title, subtitle } = el.props;
  const children: VNode[] = [];
  if (typeof title === 'string') children.push(textLeaf('title', 'h3', title));
  if (typeof subtitle === 'string') children.push(textLeaf('subtitle', 'caption', subtitle));
  return { id: '', style: { dir: 'column', gap: 0.5 }, children };
};
