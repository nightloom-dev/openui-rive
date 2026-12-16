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

export const Stack: ComponentFn = (el, ctx) => ({ id: '', style: flex(el), children: ctx.children(el, 'children') });

// Surface всегда, в том числе у clear: иначе ключ owner исчезает, когда variant приходит в конце стрима
export const Card: ComponentFn = (el, ctx) => ({
  id: '', primitive: 'Surface', props: { variant: look(VARIANT, el.props.variant) ?? 'card', tone: 'neutral' },
  style: { ...flex(el), pad: 2 }, children: ctx.children(el, 'children'),
});

export const CardHeader: ComponentFn = (el) => {
  const { title, subtitle } = el.props;
  const children: VNode[] = [];
  if (typeof title === 'string') children.push(textLeaf('title', 'h3', title));
  if (typeof subtitle === 'string') children.push(textLeaf('subtitle', 'caption', subtitle));
  return { id: '', style: { dir: 'column', gap: 0.5 }, children };
};
