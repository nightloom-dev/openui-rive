import type { ChartPayload } from '../../../contracts/index';
import type { ComponentFn, El, Len, VNode } from '../types';
import { asArray, cell, column, divider, elsOf, isEl, keysOf, row, str, textLeaf } from './render';

export const Tabs: ComponentFn = (el, ctx) => {
  const items = elsOf(el.props.items, 'TabItem');
  // Track active tab by componentId rather than index or value (value may be partial and indices shift as refs resolve);
  // default to the first tab if the stored key is not present yet.
  const keys = keysOf(items);
  const [stored, set] = ctx.local(el, 'active', '');
  // While streaming (before any user click), keep the first visible tab active so earlier tabs arriving later don't steal selection; after end(), default to the first tab.
  const [first, setFirst] = ctx.local(el, 'first', '');
  if (ctx.streaming && !first && keys[0]) setFirst(keys[0]);
  const at = Math.max(0, keys.indexOf(stored || (ctx.streaming ? first : '')));
  const active = items[at];
  const tabs = items.map((it, i): VNode => {
    const label = str(it.props.trigger);
    return {
      id: keys[i]!, primitive: 'Tab', props: { label, active: i === at }, role: 'tab', label,
      text: { style: 'Tab', text: label }, style: { pad: [1, 2] }, on: { click: () => set(keys[i]!) },
    };
  });
  return column('', [{ id: 'tabs', style: { dir: 'row', gap: 1, wrap: true }, children: tabs }, column('content', active ? ctx.children(active, 'content') : [])]);
};

export const TabItem: ComponentFn = (el, ctx) => column('', ctx.children(el, 'content'));

export const Table: ComponentFn = (el, ctx) => {
  const cols = elsOf(el.props.columns, 'Col');
  const data = cols.map((c) => asArray(c.props.data));
  // `@Each(rows, x, Tag(...))` yields an array of elements rather than scalars: render them via `ctx.children`, one per row.
  // Literal elements in `Col.data` wait until streaming ends (lang-core omits unresolved refs from arrays, which would shift elements across rows);
  // `@Each` yields multiple elements sharing one `componentId` — latch that detection in `local`.
  const kids = cols.map((c, j) => {
    const els = data[j]!.filter(isEl);
    const each = els.length > 1 && els.every((x) => x.componentId === els[0]!.componentId);
    const [live, keep] = ctx.local(el, `each:${keysOf(cols)[j]}`, false);
    if (each && ctx.streaming && !live) keep(true);
    return els.length && (!ctx.streaming || each || live) ? ctx.children(c, 'data') : undefined;
  });
  // `type: "number"` column: right-align via a child Text inside the cell (Text has no align prop) while keeping the cell key identical if type changes during streaming.
  const right = (t: VNode, j: number): VNode => cols[j]!.props.type !== 'number' || t.children || !t.text!.text ? t // leave empty cells untouched in case an element (e.g. Tag) arrives later
    : { ...t, props: { ...t.props, text: '' }, text: { ...t.text!, text: '' }, style: { ...t.style, dir: 'row', justify: 'end' }, children: [textLeaf('0', t.text!.style, t.text!.text)] };
  const text = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : '');
  const keys = keysOf(cols);
  // lang-core can temporarily return a shorter array on an incomplete expression (`[10]` after `[10, 0]`): hold the high-water row count while streaming.
  const [held, hold] = ctx.local(el, 'rows', 0);
  const seen = Math.max(0, ...data.map((d) => d.length));
  const rows = ctx.streaming ? Math.max(seen, held) : seen;
  if (rows > held) hold(rows);
  const body: VNode[] = [];
  const used = new Set<VNode>();
  for (let r = 0; r < rows; r++) {
    body.push(row(`r${r}`, data.map((d, j) => {
      const t = right(cell(keys[j]!, 'body', text(d[r])), j), num = cols[j]!.props.type === 'number';
      // Mount cell element as a child of the regular Text cell (empty text) so `r{r}/{col}` keeps its primitive while data streams in.
      // Match by componentId rather than index because `ctx.children` omits non-elements.
      const e = d[r], kid = isEl(e) ? kids[j]?.find((k) => !used.has(k) && k.owner === e.componentId) : undefined;
      if (kid) used.add(kid);
      // Key under the cell rather than element componentId because `@Each` call IDs can shift while array refs resolve.
      return kid ? { ...t, style: { ...t.style, dir: 'row', ...(num && { justify: 'end' as const }) }, children: [{ ...kid, id: '0', owner: undefined }] } : t;
    })));
    if (r < rows - 1) body.push(divider(`d${r}`));
  }
  return {
    id: '', primitive: 'Surface', props: { variant: 'card', tone: 'neutral' }, style: { dir: 'column', gap: 1, pad: 2 },
    children: [row('head', cols.map((c, j) => right(cell(keys[j]!, 'label', str(c.props.label)), j))), divider('sep'), ...body],
  };
};

export const Col: ComponentFn = () => ({ id: '' });
export const Series: ComponentFn = () => ({ id: '' });

const TONES = ['accent', 'neutral', 'positive', 'warning', 'negative'];
export const num = (v: unknown) => (typeof v === 'number' && v > 0 && Number.isFinite(v) ? v : 0);
/** Cyclic series tone. */
export const toneOf = (j: number) => TONES[j % TONES.length]!;
/** Normalized share of max; returns 0 when max <= 0. */
export const norm = (v: number, max: number) => (max > 0 ? v / max : 0);
export const labelsOf = (v: unknown) => asArray(v).map((l) => (typeof l === 'string' || typeof l === 'number' ? String(l) : ''));
/** Series values (`Series.values`); negative and non-numeric entries clamp to 0. */
export const valuesOf = (s: El) => asArray(s.props.values).map(num);
/** Chart height: library `height` is in px (clamped to 80–800px, independent of theme space); absent/non-numeric defaults to 25 space units. */
export const chartHeight = (v: unknown): Len =>
  typeof v === 'number' && v > 0 && Number.isFinite(v) ? `${Math.min(800, Math.max(80, Math.round(v)))}px` : 25;
export const card = (children: VNode[]): VNode =>
  ({ id: '', primitive: 'Surface', props: { variant: 'card', tone: 'neutral' }, style: { dir: 'column', gap: 1, pad: 2 }, children });
/** Axis divider and positioned tick labels (measured and thinned by layout). */
export const axisAndLabels = (labels: string[]): VNode[] =>
  [divider('axis'), { id: 'labels', style: { h: 3 }, children: labels.map((l, i) => ({ ...textLeaf(String(i), 'caption', l), at: [(i + 0.5) / labels.length, 0.5] as [number, number] })) }];

/** Axis captions (xLabel centered below, yLabel top-left) and series legend (>= 2 series), placed outside the plot box so bars do not shift. */
export const withAxes = (el: El, chart: VNode[], sers: El[]): VNode => {
  const [x, y] = [str(el.props.xLabel), str(el.props.yLabel)];
  const keys = keysOf(sers);
  const legend: VNode[] = sers.length < 2 ? [] : [{
    id: 'series', style: { dir: 'row', wrap: true, gap: 2 },
    children: sers.map((s, j) => row(`leg/${keys[j]}`, [{ id: 'm', primitive: 'Dot', props: { tone: toneOf(j) }, style: { w: 1, h: 1 } }, textLeaf('n', 'caption', str(s.props.category) || str(s.props.name))]))
      .map((r) => ({ ...r, style: { ...r.style, align: 'center' as const } })),
  }];
  return card([
    ...(y ? [textLeaf('ylabel', 'caption', y)] : []), ...chart,
    ...(x ? [{ ...textLeaf('xlabel', 'caption', x), style: { self: 'center' as const } }] : []), ...legend,
  ]);
};
/** Per-category bar layout: grouped side-by-side vs stacked vertically (same node keys); max is tallest bar or stack sum. */
export const stackedOf = (el: El) => el.props.variant === 'stacked';
export const barMax = (series: number[][], stacked: boolean) =>
  Math.max(0, ...(stacked
    ? Array.from({ length: Math.max(0, ...series.map((v) => v.length)) }, (_, i) => series.reduce((a, v) => a + (v[i] ?? 0), 0))
    : series.flat()));

export const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const VARIANTS: Record<ChartPayload['kind'], readonly string[]> = { bar: ['grouped', 'stacked'], line: ['natural', 'linear', 'step'], area: ['natural', 'linear', 'step'] };
/**
 * Single `Chart` node keyed by statementId so patching between chart kinds only updates `chart.kind`.
 * Axes, labels, and legend come from `withAxes`/`axisAndLabels`; `null` values create line gaps (omitted bars), negatives are preserved.
 */
export const chartCard = (el: El, kind: ChartPayload['kind']): VNode => {
  const labels = labelsOf(el.props.labels);
  const sers = elsOf(el.props.series, 'Series');
  const variant = VARIANTS[kind].find((v) => v === el.props.variant) ?? VARIANTS[kind][0]!;
  const chart: ChartPayload = {
    kind, variant: variant as ChartPayload['variant'], labels,
    series: sers.map((s) => ({ name: str(s.props.category) || str(s.props.name), values: asArray(s.props.values).map((v) => (v === null ? null : fin(v) ? v : 0)) })),
    ...(str(el.props.xLabel) && { xLabel: str(el.props.xLabel) }),
    ...(str(el.props.yLabel) && { yLabel: str(el.props.yLabel) }),
  };
  return withAxes(el, [{ id: 'chart', primitive: 'Chart', props: {}, chart, style: { h: chartHeight(el.props.height) } }, ...axisAndLabels(labels)], sers);
};
export const BarChart: ComponentFn = (el) => chartCard(el, 'bar');
