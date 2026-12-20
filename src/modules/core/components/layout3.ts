import { isReactiveAssign } from '@openuidev/lang-core';
import type { ComponentFn, El, VNode } from '../types';
import { picture, tag } from './content';
import { Table } from './data';
import { asArray, column, elsOf, isEl, keysOf, obj, row, str, textLeaf } from './render';

const button = (id: string, label: string, click: () => void, disabled?: boolean, variant = 'tertiary'): VNode => ({
  id, primitive: 'Button', props: { label, variant, ...(disabled !== undefined && { disabled }) }, role: 'button', label,
  text: { style: 'Button', text: label }, style: { pad: [1, 2] }, on: { click },
});

// ponytail: все пункты закрыты, пока не выбран; открыт один (как Tabs: ключ элемента в ctx.local). upgrade — несколько открытых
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

// ponytail: без анимации и свайпа, variant игнорируется; слайд в стриме опознаётся по пересечению componentId его элементов
export const Carousel: ComponentFn = (el, ctx) => {
  const slides = asArray(el.props.children).map(asArray);
  const keys = keysOf(slides.map((s): El => s.find(isEl) ?? { typeName: '', props: {} }));
  // {key, i}: ключ первого элемента стабилен для слайдов-ссылок, индекс — для литеральных (пустые внутренние массивы остаются на местах)
  const [stored, set] = ctx.local(el, 'slide', { key: '', i: 0, ids: [] as string[] });
  // пока стрим и не листали, держим показанный слайд (ключ и запасной номер): ранний слайд с неразрешённым содержимым выбрасывается и позже не должен перехватывать показ (AC-4); после end() — первый
  const [first, setFirst] = ctx.local(el, 'first', { key: '', i: 0, ids: [] as string[] });
  const held = stored.key || !ctx.streaming ? stored : first; // ключ показанного не найден (в слайд пришёл новый первый элемент) — его прежний номер
  // componentId всех элементов слайда: `keys` дублируются (`hdr`, `hdr~2`) и сдвигаются, когда ранний слайд с тем же первым элементом появляется; слайд узнаём по наибольшему пересечению
  const ids = slides.map((s) => s.filter(isEl).map((e) => e.componentId ?? ''));
  const n = slides.length;
  let found = keys.indexOf(held.key);
  if (ctx.streaming && held.ids.length) {
    const own = new Set(held.ids.filter(Boolean));
    const hit = ids.map((s) => new Set(s.filter((x) => own.has(x))).size); // различные id: повторы не перевешивают
    const best = hit.reduce((b, h, j) => (h > hit[b]! ? j : b), Math.min(held.i, n - 1));
    found = n && hit[best] ? best : found;
  }
  const at = Math.max(0, Math.min(found >= 0 ? found : held.i, n - 1));
  if (ctx.streaming && !stored.key && n && (first.key !== keys[at] || first.i !== at || first.ids.join() !== ids[at]!.join())) setFirst({ key: keys[at]!, i: at, ids: ids[at]! });
  const go = (to: number) => () => { if (to >= 0 && to < n) set({ key: keys[to]!, i: to, ids: ids[to]! }); }; // за границей остаёмся
  return column('', [
    { id: 'frame', clip: true, style: { dir: 'column' }, children: n ? [column(`s:${keys[at]}`, ctx.children({ ...el, props: { [`slide${at}`]: slides[at] } }, `slide${at}`))] : [] },
    { id: 'bar', style: { dir: 'row', gap: 1, align: 'center', justify: 'center' }, children: [
      button('prev', '‹', go(at - 1), at <= 0), textLeaf('caption', 'caption', `${Math.min(at + 1, n)} / ${n}`), button('next', '›', go(at + 1), at >= n - 1),
    ] },
  ]);
};

// Scrim — overlay на всю сцену; Surface — его потомок (z выше), по центру через justify/align Scrim.
const dialog = (children: VNode[], close: () => void): VNode => ({
  id: 'scrim', primitive: 'Scrim', props: { tone: 'neutral' }, overlay: true, role: 'button', label: 'Dismiss', on: { click: close },
  style: { dir: 'column', justify: 'center', align: 'center', pad: 2, absolute: { top: 0, left: 0, right: 0 }, minH: '100%' },
  children: [{
    id: 'modal', primitive: 'Surface', props: { variant: 'modal', tone: 'neutral' }, style: { dir: 'column', gap: 1, pad: 2, w: '100%', maxW: 60, shrink: 0 }, children,
  }],
});
export const Modal: ComponentFn = (el, ctx) => {
  // $binding пишется в $state через поле; литерал — локальное состояние, в formState его нет; undefined (стрим) — закрыта
  const bound = isReactiveAssign(el.props.open);
  const field = bound ? ctx.field(el, `${el.componentId}:open`, 'open') : undefined;
  const [shut, setShut] = ctx.local(el, 'shut', false);
  const isOpen = field ? field.value === true : el.props.open === true && !shut;
  if (!isOpen) return { id: '' };
  const close = () => (field ? field.set(false) : setShut(true));
  // ponytail: size sm/md/lg игнорируется, maxW 60; upgrade — карта размеров
  return { id: '', children: [dialog([textLeaf('title', 'h2', str(el.props.title)), column('body', ctx.children(el, 'children')), button('close', 'Close', close, undefined, 'secondary')], close)] };
};

const caption = (text: string): VNode[] => (text ? [textLeaf('caption', 'caption', text)] : []);
export const ImageBlock: ComponentFn = (el, ctx) =>
  column('', [picture(ctx, str(el.props.src), str(el.props.alt), { aspect: 16 / 9, w: '100%' }), ...caption(str(el.props.alt))]);
// ponytail: лайтбокс — один открытый индекс в ctx.local, без стрелок между картинками; upgrade — prev/next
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

// ponytail: только чтение — рисуется как Table; upgrade — Input в ячейках и запись в поле формы
export const EditableTable: ComponentFn = (el, ctx) => {
  const rows = asArray(el.props.data).map((r) => asArray(obj(r).values));
  const columns = asArray(el.props.columns).map((c, j): El => ({
    typeName: 'Col', componentId: `c${j}`, props: { label: str(obj(c).header), data: rows.map((r) => r[j]) },
  }));
  return Table({ ...el, typeName: 'Table', props: { columns } }, ctx);
};

export const layout3: Record<string, ComponentFn> = { Accordion, AccordionItem, Steps, StepsItem, Carousel, Modal, ImageBlock, ImageGallery, EditableTable };
