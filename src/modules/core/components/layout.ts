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

// Ряд с wrap: дети-контейнеры (карточки, графики, вложенные Stack) делят ряд поровну — основа 0 + minW, как колонки Overview в cards.ts.
// Перенос идёт по minW: основа 0 сама никогда не переносит. Листья (Tag, Button, Text) остаются естественной ширины:
// CSS flex-wrap без flex-grow их не растягивает.
// ponytail: minW 24 (192 px при space 8) — один порог для любого контейнера (карточка с графиком читается от ~190 px); upgrade — порог от типа ребёнка
function grown(style: VStyle, kids: VNode[]): VNode[] {
  if (!style.wrap || style.dir !== 'row') return kids;
  return kids.map((k) => (k.children?.length && k.style?.w === undefined ? { ...k, style: { ...k.style, w: 0, minW: 24, grow: 1 } } : k));
}

export const Stack: ComponentFn = (el, ctx) => { const style = flex(el); return { id: '', style, children: grown(style, ctx.children(el, 'children')) }; };

// Surface всегда, в том числе у clear: иначе ключ owner исчезает, когда variant приходит в конце стрима
export const Card: ComponentFn = (el, ctx) => {
  const style = flex(el);
  return { id: '', primitive: 'Surface', props: { variant: look(VARIANT, el.props.variant) ?? 'card', tone: 'neutral' }, style: { ...style, pad: 2 }, children: grown(style, ctx.children(el, 'children')) };
};

export const CardHeader: ComponentFn = (el) => {
  const { title, subtitle } = el.props;
  const children: VNode[] = [];
  if (typeof title === 'string') children.push(textLeaf('title', 'h3', title));
  if (typeof subtitle === 'string') children.push(textLeaf('subtitle', 'caption', subtitle));
  return { id: '', style: { dir: 'column', gap: 0.5 }, children };
};
