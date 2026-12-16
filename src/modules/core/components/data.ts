import type { ComponentFn, El, Len, VNode } from '../types';
import { str, textLeaf } from './render';

const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined ? [] : [v]);
const elsOf = (v: unknown, typeName: string): El[] =>
  asArray(v).filter((x): x is El => typeof x === 'object' && x !== null && (x as El).typeName === typeName);
const column = (id: string, children: VNode[], gap: Len = 1): VNode => ({ id, style: { dir: 'column', gap }, children });
const row = (id: string, children: VNode[], gap: Len = 1): VNode => ({ id, style: { dir: 'row', gap }, children });
const cell = (id: string, style: string, text: string): VNode => ({ ...textLeaf(id, style, text), style: { grow: 1 } });
const divider = (id: string, tone: 'neutral' = 'neutral'): VNode =>
  ({ id, primitive: 'Divider', props: { tone }, style: { h: '1px' } });

export const Tabs: ComponentFn = (el, ctx) => {
  const items = elsOf(el.props.items, 'TabItem');
  const [stored, set] = ctx.local(el, 'active', str(items[0]?.props.value));
  // активной может быть вкладка, которой ещё нет в стриме: тогда первая
  const active = items.find((it) => str(it.props.value) === stored) ?? items[0];
  const tabs = items.map((it, i): VNode => {
    const label = str(it.props.trigger), value = str(it.props.value);
    return {
      id: String(i), primitive: 'Tab', props: { label, active: it === active }, role: 'tab', label,
      text: { style: 'Tab', text: label }, style: { pad: [1, 2] }, on: { click: () => set(value) },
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
const num = (v: unknown) => (typeof v === 'number' && v > 0 && Number.isFinite(v) ? v : 0);

// ponytail: variant stacked рисуется как grouped, xLabel/yLabel не рисуются; upgrade — стопка и подписи осей
export const BarChart: ComponentFn = (el) => {
  const labels = asArray(el.props.labels).map((l) => (typeof l === 'string' || typeof l === 'number' ? String(l) : ''));
  const series = elsOf(el.props.series, 'Series').map((s) => asArray(s.props.values).map(num));
  // ponytail: отрицательные значения → 0, столбцы вниз не рисуем
  const max = Math.max(0, ...series.flat());
  const h = typeof el.props.height === 'number' && el.props.height > 0 && Number.isFinite(el.props.height) ? el.props.height : 25;
  const groups = labels.map((_, i) => ({
    id: String(i), style: { dir: 'row', gap: 0.5, grow: 1, align: 'end', h: '100%' },
    children: series.map((vals, j): VNode => {
      const value = max > 0 ? (vals[i] ?? 0) / max : 0;
      return {
        id: String(j), primitive: 'Bar', props: { value, tone: TONES[j % TONES.length]!, horizontal: false },
        style: { grow: 1, h: `${value * 100}%` },
      };
    }),
  } satisfies VNode));
  return {
    id: '', primitive: 'Surface', props: { variant: 'card', tone: 'neutral' }, style: { dir: 'column', gap: 1, pad: 2 },
    children: [
      { id: 'bar', style: { dir: 'row', gap: 1, h }, children: groups },
      divider('axis'),
      row('labels', labels.map((l, i) => cell(String(i), 'caption', l))),
    ],
  };
};
