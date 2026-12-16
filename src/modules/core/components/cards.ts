import type { ComponentFn, Ctx, El, Len, VNode, VStyle } from '../types';
import { picture } from './content';
import { column, elsOf, isEl, keysOf, look, obj, str, textLeaf } from './render';

/** Single nested element (or forward-reference ghost from Core) under a fixed slot ID so late arrivals never shift sibling keys. */
const slot = (ctx: Ctx, el: El, prop: string, style?: VStyle): VNode => ({ id: prop, ...(style && { style }), children: ctx.children(el, prop) });

// Text/BoldText map xs..lg onto kit Text styles; subtext is always caption, with subtextVariant='metric' placing numeric deltas inline.
const SIZE = { text: { xs: 'caption', sm: 'body', md: 'h3', lg: 'h2' }, bold: { xs: 'label', sm: 'label', md: 'h3', lg: 'h2' } };
const finite = (n: number) => (Number.isFinite(n) ? n : 0);
const NUM = /^(.*?)(-?\d[\d,]*(?:\.\d*)?)(.*)$/s; // prefix, number, suffix

// Choose primitive from `variant` (arrives before `value`) rather than string parsing so "12" -> "1200" never flips Text to Number. Omit node until value arrives.
const textAtom = (sizes: Record<string, string>): ComponentFn => (el, ctx) => {
  const v = el.props.value, s = typeof v === 'number' && Number.isFinite(v) ? String(v) : str(v);
  const style = look(sizes, el.props.size) ?? sizes.sm!;
  const m = el.props.variant === 'number' && v !== undefined ? NUM.exec(s) : null;
  const value: VNode[] = m
    ? [{ id: 'value', primitive: 'Number', props: { value: finite(Number(m[2]!.replace(/,/g, ''))), prefix: m[1]!, suffix: m[3]!, decimals: /\.(\d+)/.exec(m[2]!)?.[1]?.length ?? 0 },
        text: { style: 'Number', text: `${m[1]}${m[2]!.replace(/,/g, '')}${m[3]}` }, style: { minW: 3, minH: 3 } }]
    // variant='number' without digits: wait while streaming; after end(), render as Text under a separate id so the Number key never changes primitive.
    : s && (el.props.variant !== 'number' || !ctx.streaming) ? [textLeaf(el.props.variant === 'number' ? 'text' : 'value', style, s)] : [];
  const sub = str(el.props.subtext), kids = [...value, ...(sub ? [textLeaf('subtext', 'caption', sub)] : [])];
  // Numeric delta (subtextVariant='metric') sits to the right (wrapping underneath if narrow); plain subtext ("per month") sits below.
  // Root has empty id so value/subtext keys stay identical if "metric" arrives later during streaming.
  return el.props.variant === 'number' && el.props.subtextVariant === 'metric' && sub ? { id: '', style: { dir: 'row', wrap: true, gap: 1, align: 'center' }, children: kids } : column('', kids, 0.5);
};

const TREND = { up: 'positive', down: 'negative' } as const;
// Uses Text for value (metrics have no variant flag and formatted values like "$1.2K" shouldn't flip primitive mid-stream); previousValue renders without strikethrough.
const metric = (strike: boolean): ComponentFn => (el) => {
  const t = obj(el.props.trend), tone = look(TREND, t.direction), v = str(el.props.value), prev = strike ? str(el.props.previousValue) : '';
  const label = `${t.direction === 'up' ? '+' : '-'}${typeof t.value === 'number' && Number.isFinite(t.value) ? `${Math.abs(t.value)}%` : ''}`;
  return column('', [
    { id: 'main', style: { dir: 'row', wrap: true, gap: 1, align: 'center' }, children: [
      ...(v ? [textLeaf('value', 'h3', v)] : []), ...(prev ? [textLeaf('previous', 'caption', prev)] : []),
      ...(tone ? [{ id: 'trend', primitive: 'Tag', props: { label, tone }, text: { style: 'Tag', text: label }, style: { pad: [0.5, 1], minW: 3, minH: 3 } } as VNode] : []),
    ] },
    ...(str(el.props.subtext) ? [textLeaf('subtext', 'caption', str(el.props.subtext))] : []),
  ], 0.5);
};

/** Media + title/subtitle block: horizontal (text fills remaining space) or vertical. */
const lead = (el: El, media: VNode, big = false): VNode => {
  const title = str(el.props.title), sub = str(el.props.subtitle), vertical = el.props.layout === 'vertical';
  const text: VNode = { id: 'text', style: { dir: 'column', gap: 0.5, ...(!vertical && { grow: 1, w: 0 }) }, children: [
    ...(title ? [textLeaf('title', el.props.bold === true ? 'label' : big ? 'h3' : 'body', title)] : []),
    ...(sub ? [textLeaf('subtitle', 'caption', sub)] : []),
  ] };
  return { id: '', style: { dir: vertical ? 'column' : 'row', gap: 1, align: vertical ? 'start' : 'center' }, children: [media, text] };
};
const imageText = (big: boolean): ComponentFn => (el, ctx) => {
  const n = el.props.imageSize, px = typeof n === 'number' && Number.isFinite(n) && n > 0 ? `${Math.min(n, 120)}px` as Len : big ? 12 : 6;
  return lead(el, picture(ctx, str(el.props.src), str(el.props.alt), { w: px, h: px }), big);
};
// iconVariant and iconSize are ignored until kits expose icon sizing variants.
const IconText: ComponentFn = (el, ctx) => lead(el, slot(ctx, el, 'icon'));

// Card variants: five Block/Item pairs differing only in body content.
type Body = (it: El, ctx: Ctx) => VNode[];
const image = (it: El, ctx: Ctx): VNode[] => // bgImage renders above text (no overlay layer); omit w: 100% so card basis doesn't expand to row width
  str(it.props.bgImageSrc) ? [picture(ctx, str(it.props.bgImageSrc), str(it.props.bgImageAlt), { aspect: 16 / 9 })] : [];
const KINDS: [string, Body][] = [
  ['Snippet', (it, ctx) => [{ id: 'main', style: { dir: 'row', gap: 1, align: 'center' }, children: [slot(ctx, it, 'lhs', { grow: 1, w: 0 }), slot(ctx, it, 'rhs', { self: 'center' })] }]],
  ['Overview', (it, ctx) => [slot(ctx, it, 'top'), slot(ctx, it, 'bottom')]],
  ['Context', (it, ctx) => [
    ...image(it, ctx),
    ...(typeof it.props.title === 'string' ? (it.props.title ? [textLeaf('title', 'h3', it.props.title)] : []) : [slot(ctx, it, 'title', { self: 'start' })]),
    ...(str(it.props.body) ? [textLeaf('body', 'body', str(it.props.body))] : []),
  ]],
  ['Composite', (it, ctx) => {
    const foot: El = { typeName: '', props: obj(it.props.footer) }; // forward references inside object-literal footers do not get ghost slots
    return [
      slot(ctx, it, 'header'),
      column('body', ctx.children(it, 'body')), // keyed by source slot + forward-reference ghosts
      ...(it.props.footer === undefined ? [] : [{ id: 'footer', style: { dir: 'row', gap: 1, justify: 'between', align: 'center' }, children: [slot(ctx, foot, 'price'), slot(ctx, foot, 'button')] } as VNode]),
    ];
  }],
  ['Visual', (it, ctx) => [...image(it, ctx), slot(ctx, it, 'tag', { self: 'start' }), slot(ctx, it, 'body')]],
];

const GAP: Record<string, number> = { xs: 0.5, s: 1, sm: 1, m: 2, md: 2, l: 3, lg: 3, xl: 4 };
/** Action plan `{steps: [...]}`: appends selected card metadata to each `continue_conversation` step context; leaves other steps untouched. */
const ctxText = (old: unknown, note: string) => (old == null || old === '' ? note : `${typeof old === 'string' ? old : JSON.stringify(old)}\n${note}`);
const withItem = (plan: unknown, item: object): unknown => {
  const steps = obj(plan).steps;
  if (!Array.isArray(steps)) return plan;
  const note = `Selected item: ${JSON.stringify(item)}`;
  return { ...obj(plan), steps: steps.map((st) => obj(st).type === 'continue_conversation'
    ? { ...obj(st), context: ctxText(obj(st).context, note) } : st) };
};
const build = (body: Body, it: El, ctx: Ctx, id: string, block?: El, index = 0): VNode => {
  const p = it.props, first = obj([p.lhs, p.top, p.body, p.header, p.title].find(isEl)?.props);
  const label = str(p.title) || str(first.title) || str(first.value) || 'card';
  // Block action binds to the whole card surface; set role/on only when an action exists.
  const click = block && ctx.action({ ...block, props: { ...block.props, action: withItem(block.props.action, { itemIndex: index, itemId: str(p.id) || undefined, itemTitle: str(p.title) || str(first.title) || undefined }) } }, 'action', label);
  return {
    id, primitive: 'Surface', props: { variant: look({ gray: 'inset' }, p.bgColor) ?? 'card', tone: 'neutral' },
    // w: 0 (zero basis) gives equal-width columns; minW: 20 (at space=8) fits 1 card at 320px, 3 at 600px
    style: { dir: 'column', gap: 1, pad: 2, grow: 1, w: 0, minW: 20 }, children: body(it, ctx),
    ...(click && { role: 'button' as const, label, on: { click } }),
  };
};

export const cards: Record<string, ComponentFn> = {
  Text: textAtom(SIZE.text), BoldText: textAtom(SIZE.bold), IconText, ImageText: imageText(false), ImageTextLarge: imageText(true),
  MetricIndicatorInline: metric(false), MetricIndicatorWithStrikethrough: metric(true),
  ...Object.fromEntries(KINDS.flatMap(([kind, body]) => [
    [`${kind}CardItem`, ((el, ctx) => build(body, el, ctx, '')) as ComponentFn],
    // Carousel and responsive layouts render as a wrapping grid row (no horizontal scroll).
    [`${kind}CardBlock`, ((el, ctx) => {
      const items = elsOf(el.props.items, `${kind}CardItem`), keys = keysOf(items), g = el.props.gap;
      const gap: Len = typeof g === 'number' && Number.isFinite(g) ? `${Math.min(Math.max(g, 0), 64)}px` : (look(GAP, g) ?? 2);
      return { id: '', style: { dir: 'row', wrap: true, gap }, children: items.map((it, i) => build(body, it, ctx, `c:${keys[i]}`, el, i)) };
    }) as ComponentFn],
  ])),
};
