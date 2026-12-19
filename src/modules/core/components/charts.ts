import type { ComponentFn, El, VNode } from '../types';
import { barMax, card, chartHeight, labelsOf, norm, num, stackedOf, toneOf, valuesOf, withAxes } from './data';
import { asArray, column, divider, elsOf, keysOf, look, row, str, textLeaf } from './render';

const empty: ComponentFn = () => ({ id: '' });
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
// wrap и естественная ширина подписей: в узкой карточке подпись уходит на новую строку, а не сжимается и рвётся по буквам
const legend = (labels: string[]): VNode =>
  ({ ...row('legend', labels.map((l, i) => textLeaf(`leg/${i}`, 'caption', l)), 2), style: { dir: 'row', wrap: true, gap: 2 } });
const dot = (id: string, j: number, at: [number, number]): VNode =>
  ({ id, primitive: 'Dot', props: { tone: toneOf(j) }, at, style: { w: 1, h: 1 } });
const seg = (id: string, j: number, line: [number, number, number, number]): VNode =>
  ({ id, primitive: 'Segment', props: { tone: toneOf(j) }, line, style: { h: '2px' } });
// pad 1: центр Dot (1×1) на краю области остаётся внутри неё
const plot = (children: VNode[], style: VNode['style'] = { h: 25 }): VNode => ({ id: 'plot', style: { ...style, pad: 1 }, children });
// квадрат шириной ≤ 30 единиц и ≤ карточки: aspect Yoga считает до maxW, поэтому предел — на внешнем узле
const square = (inner: VNode): VNode => ({ id: 'sq', style: { w: '100%', maxW: 30, self: 'center' }, children: [{ ...inner, style: { ...inner.style, w: '100%', aspect: 1 } }] });
type Pt = [number, number] | null;
/** Ломаная серии k (tone j): Segment между соседними точками (i → i+1) и Dot на каждой; null — разрыв. */
const polyline = (j: number, k: string, pts: Pt[], close = false): VNode[] => {
  const segs = pts.flatMap((p, i) => {
    const q = pts[i + 1];
    return p && q ? [seg(`seg/${k}/${i}`, j, [...p, ...q])] : [];
  });
  // ponytail: замыкающий Segment (Radar) — id по индексу, при росте числа точек превращается в обычный
  const last = pts[pts.length - 1], first = pts[0];
  if (close && pts.length > 2 && last && first) segs.push(seg(`seg/${k}/${pts.length - 1}`, j, [...last, ...first]));
  return [...segs, ...pts.flatMap((p, i) => (p ? [dot(`dot/${k}/${i}`, j, p)] : []))];
};
const caption = (id: string, l: string, at: [number, number]): VNode[] => (l ? [{ ...textLeaf(id, 'caption', l), at }] : []);

// ponytail: variant natural/step как linear, у AreaChart нет заливки; upgrade — кривые и Surface-заливка
export const LineChart: ComponentFn = (el) => {
  const labels = labelsOf(el.props.labels);
  // null в values — пропущенное значение (разрыв), целиком, не дописывается из числа; отрицательные остаются (базовая линия min(0, min))
  const sers = elsOf(el.props.series, 'Series');
  const keys = keysOf(sers);
  const series = sers.map((s, j) => ({ k: keys[j]!, vals: asArray(s.props.values).map((v) => (v === null ? null : fin(v) ? v : 0)) }));
  const all = series.flatMap((s) => s.vals.map((v) => v ?? 0));
  const [lo, hi] = [Math.min(0, ...all), Math.max(0, ...all)];
  const n = Math.max(labels.length, ...series.map((s) => s.vals.length));
  const x = (i: number) => (n > 1 ? i / (n - 1) : 0.5);
  const lines = series.flatMap((s, j) => polyline(j, s.k, s.vals.map((v, i): Pt => (v === null ? null : [x(i), 1 - (hi > lo ? (v / 2 - lo / 2) / (hi / 2 - lo / 2) : 0)]))));
  // подписи — под точками (at по тем же долям и тому же pad, что у области)
  const strip: VNode = { id: 'labels', style: { h: 3, pad: [0, 1] }, children: labels.flatMap((l, i) => caption(String(i), l, [x(i), 0.5])) };
  return withAxes(el, [plot(lines, { h: chartHeight(el.props.height) }), divider('axis'), strip], sers);
};
export const AreaChart = LineChart;

// ponytail: оси-спицы не рисуются, только многоугольники серий; upgrade — сетка колец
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
  // радиус от 0.08: нулевое значение не схлопывает вершины в центр (Segment нулевой длины)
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
// ponytail: appearance semiCircular как circular; upgrade — Arc на полкруга
export const PieChart: ComponentFn = (el) => arcs(el, look({ pie: 1, donut: 0.35 }, el.props.variant) ?? 1);
// ponytail: RadialChart — кольцо секторов как donut, не концентрические кольца
export const RadialChart: ComponentFn = (el) => arcs(el, 0.35);

export const HorizontalBarChart: ComponentFn = (el) => {
  const labels = labelsOf(el.props.labels);
  const sers = elsOf(el.props.series, 'Series');
  const series = sers.map(valuesOf);
  const keys = keysOf(sers);
  const stacked = stackedOf(el);
  const max = barMax(series, stacked);
  // ponytail: колонка подписей общая (w 12), длинная подпись переносится по словам; слово длиннее 96px рвётся по буквам, upgrade — ширина колонки по самой длинной подписи
  const rows = labels.map((l, i) => row(`r${i}`, [
    { ...textLeaf('label', 'caption', l), style: { w: 12 } },
    {
      // stacked: высота ряда не меньше, чем у grouped с теми же сериями ("stacked" приходит после столбцов, ряды не должны схлопнуться — K2);
      // сегменты тянутся на всю высоту ряда, иначе тонкий бар висит между подписями соседних рядов
      // ponytail: при 4+ сериях бар толстый (2.5n − 0.5), upgrade — предел толщины с подписью по центру ряда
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

// ponytail: min-max по всем точкам; upgrade — «красивые» границы и подписи осей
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
  const names = dsets.map((s) => str(s.props.name));
  return withAxes(el, [plot(dots), divider('axis'), legend(names)], []);
};
export const ScatterSeries = empty;
export const Point = empty;
export const Slice = empty;

export const charts: Record<string, ComponentFn> = {
  LineChart, AreaChart, RadarChart, HorizontalBarChart, PieChart, RadialChart, SingleStackedBarChart, Slice, ScatterChart, ScatterSeries, Point,
};
