import type { ComponentFn, El, Len, VNode, VStyle } from '../types';
import { look, textLeaf } from './render';

const GAP: Record<string, Len> = { none: 0, xs: 0.5, s: 1, m: 2, l: 3, xl: 4, '2xl': 6 };
const DIR: Record<string, 'row' | 'column'> = { row: 'row', column: 'column' };
// Map unsupported flexbox alignments (`baseline` -> `start`, `around`/`evenly` -> `between`) onto VStyle.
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

// Wrapping row: block children share space equally with basis 24 (192 px at space=8) + grow 1 so wrapping follows that basis.
// Everything grows except the NATURAL allowlist (non-wrapping inline/text/control nodes and non-wrapping row Stacks).
// Nodes with an explicit `w` (e.g. form fields at 100%) are left untouched; `maxW: '100%'` caps basis to the parent width.
const NATURAL = new Set(['TextContent', 'MarkDownRenderer', 'CardHeader', 'Text', 'BoldText', 'Label', 'InlineHeader', 'Tag', 'TagBlock', 'Button', 'Buttons', 'IconButton', 'Icon', 'Select', 'Image', 'Callout', 'TextCallout', 'CodeBlock', 'Separator']);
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

// Always emit Surface (even for `clear`) so the owner key does not disappear when `variant` arrives late in a stream.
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
