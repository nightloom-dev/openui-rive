import type { ComponentFn, Ctx, El, Len, VNode, VStyle } from '../types';
import { picture } from './content';
import { column, elsOf, isEl, keysOf, look, obj, str, textLeaf } from './render';

/** Одиночный вложенный элемент (или ссылка вперёд — призрак от Core) под фиксированным id слота: позднее появление одного слота не сдвигает другие. */
const slot = (ctx: Ctx, el: El, prop: string, style?: VStyle): VNode => ({ id: prop, ...(style && { style }), children: ctx.children(el, prop) });

// ponytail: у Text/BoldText нет размеров шрифта кита — xs..lg это стили Text; подпись всегда caption, subtextVariant только ставит дельту числа справа
const SIZE = { text: { xs: 'caption', sm: 'body', md: 'h3', lg: 'h2' }, bold: { xs: 'label', sm: 'label', md: 'h3', lg: 'h2' } };
const finite = (n: number) => (Number.isFinite(n) ? n : 0);
const NUM = /^(.*?)(-?\d[\d,]*(?:\.\d*)?)(.*)$/s; // prefix, число, suffix

// Primitive решает variant (приходит раньше value), а не разбор строки: «12» → «1200» не меняет Text на Number. Value ещё нет — узла нет.
const textAtom = (sizes: Record<string, string>): ComponentFn => (el, ctx) => {
  const v = el.props.value, s = typeof v === 'number' && Number.isFinite(v) ? String(v) : str(v);
  const style = look(sizes, el.props.size) ?? sizes.sm!;
  const m = el.props.variant === 'number' && v !== undefined ? NUM.exec(s) : null;
  const value: VNode[] = m
    ? [{ id: 'value', primitive: 'Number', props: { value: finite(Number(m[2]!.replace(/,/g, ''))), prefix: m[1]!, suffix: m[3]!, decimals: /\.(\d+)/.exec(m[2]!)?.[1]?.length ?? 0 },
        text: { style: 'Number', text: `${m[1]}${m[2]!.replace(/,/g, '')}${m[3]}` }, style: { minW: 3, minH: 3 } }]
    // variant number без цифр: пока стрим — узла нет; после конца — Text на своём id, путь Number primitive не меняет
    : s && (el.props.variant !== 'number' || !ctx.streaming) ? [textLeaf(el.props.variant === 'number' ? 'text' : 'value', style, s)] : [];
  const sub = str(el.props.subtext), kids = [...value, ...(sub ? [textLeaf('subtext', 'caption', sub)] : [])];
  // дельта числа (subtextVariant metric — «+/−» по спеке) справа от него, при нехватке места — под ним (эталоны Number всех китов); подпись («per month») — под числом.
  // Корень без id: пути value/subtext те же, при дописывании «metric» меняется только раскладка
  return el.props.variant === 'number' && el.props.subtextVariant === 'metric' && sub ? { id: '', style: { dir: 'row', wrap: true, gap: 1, align: 'center' }, children: kids } : column('', kids, 0.5);
};

const TREND = { up: 'positive', down: 'negative' } as const;
// ponytail: value — Text (у метрики нет variant, строка вроде "$1.2K" не годится в Number без смены primitive при дописывании); previousValue без зачёркивания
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

/** Медиа + заголовок/подзаголовок: горизонтально (текст занимает остаток) или вертикально. */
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
// ponytail: iconVariant/iconSize игнорируются, пока кит не рисует иконки
const IconText: ComponentFn = (el, ctx) => lead(el, slot(ctx, el, 'icon'));

// Карточки: пять пар Block/Item отличаются только содержимым (Body).
type Body = (it: El, ctx: Ctx) => VNode[];
const image = (it: El, ctx: Ctx): VNode[] => // ponytail: bgImage — картинка над текстом, без наложения; наложение — Surface с absolute-слоем
  str(it.props.bgImageSrc) ? [picture(ctx, str(it.props.bgImageSrc), str(it.props.bgImageAlt), { aspect: 16 / 9 })] : []; // без w: 100% — иначе basis карточки = ширина ряда
const KINDS: [string, Body][] = [
  ['Snippet', (it, ctx) => [{ id: 'main', style: { dir: 'row', gap: 1, align: 'center' }, children: [slot(ctx, it, 'lhs', { grow: 1, w: 0 }), slot(ctx, it, 'rhs', { self: 'center' })] }]],
  ['Overview', (it, ctx) => [slot(ctx, it, 'top'), slot(ctx, it, 'bottom')]],
  ['Context', (it, ctx) => [
    ...image(it, ctx),
    ...(typeof it.props.title === 'string' ? (it.props.title ? [textLeaf('title', 'h3', it.props.title)] : []) : [slot(ctx, it, 'title', { self: 'start' })]),
    ...(str(it.props.body) ? [textLeaf('body', 'body', str(it.props.body))] : []),
  ]],
  ['Composite', (it, ctx) => {
    const foot: El = { typeName: '', props: obj(it.props.footer) }; // ponytail: ссылки вперёд в footer призраков не получают; потолок — слоты призраков для объектных литералов в ghosts.ts
    return [
      slot(ctx, it, 'header'),
      column('body', ctx.children(it, 'body')), // id по слоту источника + призраки ссылок вперёд
      ...(it.props.footer === undefined ? [] : [{ id: 'footer', style: { dir: 'row', gap: 1, justify: 'between', align: 'center' }, children: [slot(ctx, foot, 'price'), slot(ctx, foot, 'button')] } as VNode]),
    ];
  }],
  ['Visual', (it, ctx) => [...image(it, ctx), slot(ctx, it, 'tag', { self: 'start' }), slot(ctx, it, 'body')]],
];

const GAP: Record<string, number> = { xs: 0.5, s: 1, sm: 1, m: 2, md: 2, l: 3, lg: 3, xl: 4 };
/** План действия `{steps: [...]}`: к context каждого ToAssistant дописывается выбранная карточка (как withItemContext в react-ui); прочие шаги и недописанный план — как есть. */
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
  // действие блока — на всей карточке: role/on только с действием
  const click = block && ctx.action({ ...block, props: { ...block.props, action: withItem(block.props.action, { itemIndex: index, itemId: str(p.id) || undefined, itemTitle: str(p.title) || str(first.title) || undefined }) } }, 'action', label);
  return {
    id, primitive: 'Surface', props: { variant: look({ gray: 'inset' }, p.bgColor) ?? 'card', tone: 'neutral' },
    // w 0 (basis 0) — колонки равной ширины; minW 20 при space 8: 1 карточка в ряд на 320, 3 на 600
    style: { dir: 'column', gap: 1, pad: 2, grow: 1, w: 0, minW: 20 }, children: body(it, ctx),
    ...(click && { role: 'button' as const, label, on: { click } }),
  };
};

export const cards: Record<string, ComponentFn> = {
  Text: textAtom(SIZE.text), BoldText: textAtom(SIZE.bold), IconText, ImageText: imageText(false), ImageTextLarge: imageText(true),
  MetricIndicatorInline: metric(false), MetricIndicatorWithStrikethrough: metric(true),
  ...Object.fromEntries(KINDS.flatMap(([kind, body]) => [
    [`${kind}CardItem`, ((el, ctx) => build(body, el, ctx, '')) as ComponentFn],
    // ponytail: carousel и responsive рисуются как grid (ряд с wrap, без прокрутки); upgrade — clip + горизонтальный скролл
    [`${kind}CardBlock`, ((el, ctx) => {
      const items = elsOf(el.props.items, `${kind}CardItem`), keys = keysOf(items), g = el.props.gap;
      const gap: Len = typeof g === 'number' && Number.isFinite(g) ? `${Math.min(Math.max(g, 0), 64)}px` : (look(GAP, g) ?? 2);
      return { id: '', style: { dir: 'row', wrap: true, gap }, children: items.map((it, i) => build(body, it, ctx, `c:${keys[i]}`, el, i)) };
    }) as ComponentFn],
  ])),
};
