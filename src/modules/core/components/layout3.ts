import { isReactiveAssign } from '@openuidev/lang-core';
import type { ComponentFn, El, VNode } from '../types';
import { picture, tag } from './content';
import { Table } from './data';
import { asArray, column, elsOf, isEl, keysOf, obj, row, str, textLeaf } from './render';

const button = (id: string, label: string, click: () => void, disabled?: boolean, variant = 'tertiary'): VNode => ({
  id, primitive: 'Button', props: { label, variant, ...(disabled !== undefined && { disabled }) }, role: 'button', label,
  text: { style: 'Button', text: label }, style: { pad: [1, 2] }, on: { click },
});

// Single-open accordion: all items start collapsed and clicking a header toggles that item's key in `ctx.local`.
export const Accordion: ComponentFn = (el, ctx) => {
  const items = elsOf(el.props.items, 'AccordionItem'), keys = keysOf(items);
  const [open, set] = ctx.local(el, 'open', '');
  return column('', items.map((it, i) => {
    const k = keys[i]!, label = str(it.props.trigger), on = open === k;
    return column(`i:${k}`, [
      {
        id: 'head', primitive: 'Surface', props: { variant: 'header', tone: 'neutral' }, role: 'button', label,
        style: { dir: 'row', pad: [1, 2] }, on: { click: () => set(on ? '' : k) }, children: [textLeaf('label', 'label', label)],
      },
      ...(on ? [column('content', ctx.children(it, 'content'))] : []),
    ], 0.5);
  }));
};
export const AccordionItem: ComponentFn = (el, ctx) => column('', ctx.children(el, 'content'));

const step = (it: El, id: string, n?: number): VNode => row(id, [
  ...(n === undefined ? [] : [tag('num', String(n), 'accent')]),
  { id: 'text', style: { dir: 'column', gap: 0.5, grow: 1, w: 0 }, children: [textLeaf('title', 'label', str(it.props.title)), textLeaf('details', 'body', str(it.props.details))] },
]);
export const Steps: ComponentFn = (el) => {
  const items = elsOf(el.props.items, 'StepsItem'), keys = keysOf(items);
  return column('', items.map((it, i) => step(it, `s:${keys[i]}`, i + 1)), 2);
};
export const StepsItem: ComponentFn = (el) => step(el, '');

// Button-navigated carousel (no swipe/slide animation; variant ignored); active slide is tracked across streaming by componentId overlap.
export const Carousel: ComponentFn = (el, ctx) => {
  const slides = asArray(el.props.children).map(asArray);
  const keys = keysOf(slides.map((s): El => s.find(isEl) ?? { typeName: '', props: {} }));
  // `{key, i}`: first element key stays stable for referenced slides, index handles literal slides (empty inner arrays stay in place).
  const [stored, set] = ctx.local(el, 'slide', { key: '', i: 0, ids: [] as string[] });
  // While streaming (before user navigation), stay on the first shown slide so earlier unresolved slides appearing later don't hijack view; after end(), show first slide.
  const [first, setFirst] = ctx.local(el, 'first', { key: '', i: 0, ids: [] as string[] });
  const held = stored.key || !ctx.streaming ? stored : first; // fall back to prior index if the first element changes
  // Match slides by largest unique componentId overlap since duplicate first-element keys (`hdr`, `hdr~2`) can shift as earlier slides arrive.
  const ids = slides.map((s) => s.filter(isEl).map((e) => e.componentId ?? ''));
  const n = slides.length;
  let found = keys.indexOf(held.key);
  if (ctx.streaming && held.ids.length) {
    const own = new Set(held.ids.filter(Boolean));
    const hit = ids.map((s) => new Set(s.filter((x) => own.has(x))).size); // unique IDs so repeats don't skew scoring
    const best = hit.reduce((b, h, j) => (h > hit[b]! ? j : b), Math.min(held.i, n - 1));
    found = n && hit[best] ? best : found;
  }
  const at = Math.max(0, Math.min(found >= 0 ? found : held.i, n - 1));
  if (ctx.streaming && !stored.key && n && (first.key !== keys[at] || first.i !== at || first.ids.join() !== ids[at]!.join())) setFirst({ key: keys[at]!, i: at, ids: ids[at]! });
  const go = (to: number) => () => { if (to >= 0 && to < n) set({ key: keys[to]!, i: to, ids: ids[to]! }); }; // clamp at bounds
  return column('', [
    { id: 'frame', clip: true, style: { dir: 'column' }, children: n ? [column(`s:${keys[at]}`, ctx.children({ ...el, props: { [`slide${at}`]: slides[at] } }, `slide${at}`))] : [] },
    { id: 'bar', style: { dir: 'row', gap: 1, align: 'center', justify: 'center' }, children: [
      button('prev', '‹', go(at - 1), at <= 0), textLeaf('caption', 'caption', `${Math.min(at + 1, n)} / ${n}`), button('next', '›', go(at + 1), at >= n - 1),
    ] },
  ]);
};

// Scrim covers the whole scene as an overlay; Surface is its child (higher z), centered via Scrim's justify/align.
const dialog = (children: VNode[], close: () => void): VNode => ({
  id: 'scrim', primitive: 'Scrim', props: { tone: 'neutral' }, overlay: true, role: 'button', label: 'Dismiss', on: { click: close },
  style: { dir: 'column', justify: 'center', align: 'center', pad: 2, absolute: { top: 0, left: 0, right: 0 }, minH: '100%' },
  children: [{
    id: 'modal', primitive: 'Surface', props: { variant: 'modal', tone: 'neutral' }, style: { dir: 'column', gap: 1, pad: 2, w: '100%', maxW: 60, shrink: 0 }, children,
  }],
});
export const Modal: ComponentFn = (el, ctx) => {
  // `$binding` writes to `$state`; literal uses local state (not formState); undefined (streaming) stays closed.
  const bound = isReactiveAssign(el.props.open);
  const field = bound ? ctx.field(el, `${el.componentId}:open`, 'open') : undefined;
  const [shut, setShut] = ctx.local(el, 'shut', false);
  const isOpen = field ? field.value === true : el.props.open === true && !shut;
  if (!isOpen) return { id: '' };
  const close = () => (field ? field.set(false) : setShut(true));
  // Fixed maxW: 60 (`size` sm/md/lg is ignored).
  return { id: '', children: [dialog([textLeaf('title', 'h2', str(el.props.title)), column('body', ctx.children(el, 'children')), button('close', 'Close', close, undefined, 'secondary')], close)] };
};

const caption = (text: string): VNode[] => (text ? [textLeaf('caption', 'caption', text)] : []);
export const ImageBlock: ComponentFn = (el, ctx) =>
  column('', [picture(ctx, str(el.props.src), str(el.props.alt), { aspect: 16 / 9, w: '100%' }), ...caption(str(el.props.alt))]);
// Single-image lightbox tracked by index in `ctx.local` (no prev/next controls).
export const ImageGallery: ComponentFn = (el, ctx) => {
  const images = asArray(el.props.images).map(obj);
  const [open, set] = ctx.local(el, 'open', -1);
  const cell = (im: Record<string, unknown>, i: number): VNode => ({
    ...column(`g${i}`, [{ ...picture(ctx, str(im.src), str(im.alt), { aspect: 4 / 3, w: '100%' }), role: 'button', on: { click: () => set(i) } }, ...caption(str(im.details))], 0.5),
    style: { dir: 'column', gap: 0.5, w: 20 },
  });
  const big = open >= 0 ? images[open] : undefined;
  const close = () => set(-1);
  return {
    id: '', style: { dir: 'row', wrap: true, gap: 1 },
    children: [
      ...images.map(cell),
      ...(big ? [dialog([picture(ctx, str(big.src), str(big.alt), { aspect: 4 / 3, w: '100%' }), ...caption(str(big.details)), button('close', 'Close', close, undefined, 'secondary')], close)] : []),
    ],
  };
};

// Currently renders read-only via Table (no inline cell editing yet).
export const EditableTable: ComponentFn = (el, ctx) => {
  const rows = asArray(el.props.data).map((r) => asArray(obj(r).values));
  const columns = asArray(el.props.columns).map((c, j): El => ({
    typeName: 'Col', componentId: `c${j}`, props: { label: str(obj(c).header), data: rows.map((r) => r[j]) },
  }));
  return Table({ ...el, typeName: 'Table', props: { columns } }, ctx);
};

export const layout3: Record<string, ComponentFn> = { Accordion, AccordionItem, Steps, StepsItem, Carousel, Modal, ImageBlock, ImageGallery, EditableTable };
