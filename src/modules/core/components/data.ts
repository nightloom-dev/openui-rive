import type { ComponentFn, El, VNode } from '../types';
import { column, row, str, textLeaf } from './render';

export const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined ? [] : [v]);
export const elsOf = (v: unknown, typeName: string): El[] =>
  asArray(v).filter((x): x is El => typeof x === 'object' && x !== null && (x as El).typeName === typeName);
const cell = (id: string, style: string, text: string): VNode => ({ ...textLeaf(id, style, text), style: { grow: 1, w: 0 } });
export const divider = (id: string): VNode =>
  ({ id, primitive: 'Divider', props: { tone: 'neutral' }, style: { h: '1px' } });

export const Tabs: ComponentFn = (el, ctx) => {
  const items = elsOf(el.props.items, 'TabItem');
  // индекс, не value: value вкладки может быть ещё недописан; вкладки, которой нет в стриме, соответствует первая
  const [stored, set] = ctx.local(el, 'active', 0);
  const active = items[stored] ?? items[0];
  const tabs = items.map((it, i): VNode => {
    const label = str(it.props.trigger);
    return {
      id: String(i), primitive: 'Tab', props: { label, active: it === active }, role: 'tab', label,
      text: { style: 'Tab', text: label }, style: { pad: [1, 2] }, on: { click: () => set(i) },
    };
  });
  return column('', [row('tabs', tabs), column('content', active ? ctx.children(active, 'content') : [])]);
};

export const TabItem: ComponentFn = (el, ctx) => column('', ctx.children(el, 'content'));

export const Table: ComponentFn = (el) => {
  const cols = elsOf(el.props.columns, 'Col');
  const data = cols.map((c) => asArray(c.props.data));
  // ponytail: числа и строки одинаково слева; upgrade — выравнивание по Col.type
  const text = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : '');
  const rows = Math.max(0, ...data.map((d) => d.length));
  const body: VNode[] = [];
  for (let r = 0; r < rows; r++) {
    body.push(row(`r${r}`, data.map((d, j) => cell(String(j), 'body', text(d[r])))));
    if (r < rows - 1) body.push(divider(`d${r}`));
  }
  return {
    id: '', primitive: 'Surface', props: { variant: 'card', tone: 'neutral' }, style: { dir: 'column', gap: 1, pad: 2 },
    children: [row('head', cols.map((c, j) => cell(String(j), 'label', str(c.props.label)))), divider('sep'), ...body],
  };
};

export const Col: ComponentFn = () => ({ id: '' });
export const Series: ComponentFn = () => ({ id: '' });

const TONES = ['accent', 'neutral', 'positive', 'warning', 'negative'];
export const num = (v: unknown) => (typeof v === 'number' && v > 0 && Number.isFinite(v) ? v : 0);
/** Tone серии по кругу. */
export const toneOf = (j: number) => TONES[j % TONES.length]!;
/** Значение в долях максимума; max = 0 → 0 (без деления на ноль). */
export const norm = (v: number, max: number) => (max > 0 ? v / max : 0);
export const labelsOf = (v: unknown) => asArray(v).map((l) => (typeof l === 'string' || typeof l === 'number' ? String(l) : ''));
/** Значения серий (Series.values); отрицательные и нечисловые → 0. */
export const valuesOf = (s: El) => asArray(s.props.values).map(num);
export const seriesOf = (el: El) => elsOf(el.props.series, 'Series').map(valuesOf);
/** Ключ элемента-серии для id узлов: componentId не сдвигается, когда ссылка вперёд разрешается (AC-4); индекс — запасной. */
export const keyOf = (e: El, i: number) => e.componentId ?? String(i);
export const chartHeight = (v: unknown) => (typeof v === 'number' && v > 0 && Number.isFinite(v) ? v : 25);
export const card = (children: VNode[]): VNode =>
  ({ id: '', primitive: 'Surface', props: { variant: 'card', tone: 'neutral' }, style: { dir: 'column', gap: 1, pad: 2 }, children });
/** Ось (Divider) и ряд подписей меток. */
export const axisAndLabels = (labels: string[]): VNode[] =>
  [divider('axis'), row('labels', labels.map((l, i) => cell(String(i), 'caption', l)))];

// ponytail: variant stacked рисуется как grouped, xLabel/yLabel не рисуются; upgrade — стопка и подписи осей
export const BarChart: ComponentFn = (el) => {
  const labels = labelsOf(el.props.labels);
  const series = seriesOf(el);
  // ponytail: отрицательные значения → 0, столбцы вниз не рисуем
  const max = Math.max(0, ...series.flat());
  const h = chartHeight(el.props.height);
  const groups = labels.map((_, i) => ({
    id: String(i), style: { dir: 'row', gap: 0.5, grow: 1, w: 0, align: 'end', h: '100%' },
    children: series.map((vals, j): VNode => {
      const value = norm(vals[i] ?? 0, max);
      return {
        id: String(j), primitive: 'Bar', props: { value, tone: toneOf(j), horizontal: false },
        style: { grow: 1, h: `${value * 100}%` },
      };
    }),
  } satisfies VNode));
  return card([{ id: 'bar', style: { dir: 'row', gap: 1, h }, children: groups }, ...axisAndLabels(labels)]);
};
