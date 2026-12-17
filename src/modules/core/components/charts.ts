import type { ComponentFn, El, VNode } from '../types';
import { barMax, card, chartCard, fin, labelsOf, norm, num, stackedOf, toneOf, valuesOf, withAxes } from './data';
import { asArray, column, divider, elsOf, keysOf, look, row, textLeaf } from './render';

const empty: ComponentFn = () => ({ id: '' });
// Wrapping legend with natural label widths so labels wrap cleanly onto new lines in narrow cards instead of breaking mid-word.
const legend = (labels: string[]): VNode =>
  ({ ...row('legend', labels.map((l, i) => textLeaf(`leg/${i}`, 'caption', l)), 2), style: { dir: 'row', wrap: true, gap: 2 } });
const dot = (id: string, j: number, at: [number, number]): VNode =>
  ({ id, primitive: 'Dot', props: { tone: toneOf(j) }, at, style: { w: 1, h: 1 } });
const seg = (id: string, j: number, line: [number, number, number, number]): VNode =>
  ({ id, primitive: 'Segment', props: { tone: toneOf(j) }, line, style: { h: '2px' } });
// pad: 1 keeps a 1×1 Dot centered on the plot edge inside the bounds
const plot = (children: VNode[], style: VNode['style'] = { h: 25 }): VNode => ({ id: 'plot', style: { ...style, pad: 1 }, children });
// Square <= 30 space units and <= card width: Yoga applies aspect before maxW, so put maxW on the outer wrapper.
const square = (inner: VNode): VNode => ({ id: 'sq', style: { w: '100%', maxW: 30, self: 'center' }, children: [{ ...inner, style: { ...inner.style, w: '100%', aspect: 1 } }] });
type Pt = [number, number] | null;
/** Polyline for series k (tone j): Segment between adjacent points (i -> i+1) and Dot on each point; null creates a gap. */
const polyline = (j: number, k: string, pts: Pt[], close = false): VNode[] => {
  const segs = pts.flatMap((p, i) => {
    const q = pts[i + 1];
    return p && q ? [seg(`seg/${k}/${i}`, j, [...p, ...q])] : [];
  });
  // Closing segment (Radar) uses its array index as id so it turns into a normal segment as more points stream in.
  const last = pts[pts.length - 1], first = pts[0];
  if (close && pts.length > 2 && last && first) segs.push(seg(`seg/${k}/${pts.length - 1}`, j, [...last, ...first]));
  return [...segs, ...pts.flatMap((p, i) => (p ? [dot(`dot/${k}/${i}`, j, p)] : []))];
};
const caption = (id: string, l: string, at: [number, number]): VNode[] => (l ? [{ ...textLeaf(id, 'caption', l), at }] : []);

export const LineChart: ComponentFn = (el) => chartCard(el, 'line');
export const AreaChart: ComponentFn = (el) => chartCard(el, 'area');

// Draws series polygons without radial grid rings or spokes.
export const RadarChart: ComponentFn = (el) => {
  const labels = labelsOf(el.props.labels);
  const sers = elsOf(el.props.series, 'Series');
  const series = sers.map(valuesOf);
  const keys = keysOf(sers);
  const max = Math.max(0, ...series.flat());
  const n = Math.max(labels.length, ...series.map((s) => s.length));
  const at = (i: number, r: number): [number, number] => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
    return [0.5 + 0.5 * r * Math.cos(a), 0.5 + 0.5 * r * Math.sin(a)];
  };
  // Minimum radius 0.08 keeps zero values from collapsing vertices onto the center (zero-length Segment).
  const polys = series.flatMap((vals, j) => polyline(j, keys[j]!, vals.map((v, i) => at(i, 0.08 + 0.72 * norm(v, max))), true));
  const names = labels.flatMap((l, i) => caption(`lbl/${i}`, l, at(i, 0.95)));
  return withAxes(el, [square(plot([...polys, ...names], {}))], sers);
};

const slices = (el: El): { label: string; value: number }[] => {
  const labels = labelsOf(el.props.labels);
  return asArray(el.props.values).map((v, i) => ({ label: labels[i] ?? '', value: num(v) }));
};
const arcs = (el: El, thickness: number): VNode => {
  const items = slices(el);
  const total = items.reduce((a, s) => a + s.value, 0);
  let acc = 0;
  const sectors = items.map((s, i): VNode => {
    const start = norm(acc, total);
    acc += s.value;
    return { id: `arc/${i}`, primitive: 'Arc', props: { start, end: norm(acc, total), tone: toneOf(i), thickness }, style: { absolute: true } };
  });
  return card([square({ id: 'pie', children: sectors }), legend(items.map((s) => s.label))]);
};
// Full-circle pie or donut (semiCircular renders as circular).
export const PieChart: ComponentFn = (el) => arcs(el, look({ pie: 1, donut: 0.35 }, el.props.variant) ?? 1);
// Renders RadialChart as a donut ring of sectors.
export const RadialChart: ComponentFn = (el) => arcs(el, 0.35);

export const HorizontalBarChart: ComponentFn = (el) => {
  const labels = labelsOf(el.props.labels);
  const sers = elsOf(el.props.series, 'Series');
  const series = sers.map(valuesOf);
  const keys = keysOf(sers);
  const stacked = stackedOf(el);
  const max = barMax(series, stacked);
  // Fixed label column (w: 12); long labels wrap across lines.
  const rows = labels.map((l, i) => row(`r${i}`, [
    { ...textLeaf('label', 'caption', l), style: { w: 12 } },
    {
      // Stacked row keeps at least the grouped height so rows don't collapse when "stacked" arrives after bars during streaming;
      // segments stretch to full row height so thin bars don't float between adjacent labels.
      id: 'bars', style: stacked ? { dir: 'row', grow: 1, w: 0, minH: 2.5 * series.length - 0.5 } : { dir: 'column', gap: 0.5, grow: 1, w: 0, align: 'start' },
      children: series.map((vals, j): VNode => {
        const value = norm(vals[i] ?? 0, max);
        return { id: keys[j]!, primitive: 'Bar', props: { value, tone: toneOf(j), horizontal: true }, style: { w: `${value * 100}%`, ...(!stacked || value > 0 ? { minW: 0.25 } : {}), ...(stacked ? {} : { h: 2 }) } };
      }),
    },
  ]));
  return withAxes(el, [column('rows', rows), divider('axis')], sers);
};

export const SingleStackedBarChart: ComponentFn = (el) => {
  const vals = asArray(el.props.values).map(num);
  const total = vals.reduce((a, v) => a + v, 0);
  const bars = vals.map((v, i): VNode =>
    ({ id: `bar/${i}`, primitive: 'Bar', props: { value: v > 0 ? 1 : 0, tone: toneOf(i), horizontal: true }, style: { w: `${norm(v, total) * 100}%`, minW: 0.25, shrink: 1 } }));
  return card([{ id: 'stack', style: { dir: 'row', h: 3 }, children: bars }, legend(labelsOf(el.props.labels))]);
};

// Scales linearly to the min-max bounds across all finite points.
export const ScatterChart: ComponentFn = (el) => {
  const dsets = elsOf(el.props.datasets, 'ScatterSeries');
  const sets = dsets.map((s) => { const pts = elsOf(s.props.points, 'Point'), pk = keysOf(pts); return pts.map((p, i) => [p.props.x, p.props.y, pk[i]!] as const); });
  const dkeys = keysOf(dsets);
  const all = sets.flat().filter(([x, y]) => fin(x) && fin(y)) as (readonly [number, number, string])[];
  const range = (k: 0 | 1): [number, number] => [Math.min(...all.map((p) => p[k])), Math.max(...all.map((p) => p[k]))];
  const [[x0, x1], [y0, y1]] = [range(0), range(1)];
  const unit = (v: number, lo: number, hi: number) => (hi > lo ? (v - lo) / (hi - lo) : 0.5);
  const dots = sets.flatMap((pts, j) => pts.flatMap(([x, y, pk]) =>
    fin(x) && fin(y) ? [dot(`dot/${dkeys[j]}/${pk}`, j, [unit(x, x0, x1), 1 - unit(y, y0, y1)])] : []));
  return withAxes(el, [plot(dots), divider('axis')], dsets);
};
export const ScatterSeries = empty;
export const Point = empty;
export const Slice = empty;

export const charts: Record<string, ComponentFn> = {
  LineChart, AreaChart, RadarChart, HorizontalBarChart, PieChart, RadialChart, SingleStackedBarChart, Slice, ScatterChart, ScatterSeries, Point,
};
