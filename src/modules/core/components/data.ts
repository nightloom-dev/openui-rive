import type { ComponentFn, El, Len, VNode } from '../types';
import { asArray, cell, column, divider, elsOf, isEl, keysOf, row, str, textLeaf } from './render';

export const Tabs: ComponentFn = (el, ctx) => {
  const items = elsOf(el.props.items, 'TabItem');
  // ключ вкладки (componentId), не индекс и не value: value может быть ещё недописан, индекс сдвигается при разрешении ссылки;
  // ключа нет среди вкладок (ещё не в стриме) — активна первая
  const keys = keysOf(items);
  const [stored, set] = ctx.local(el, 'active', '');
  // пока идёт стрим и не кликали, активна первая показанная: lang-core выбрасывает вкладку с неразрешённым содержимым, и позже она не должна перехватывать выбор (AC-4); после end() — первая (SPEC)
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
  // @Each(rows, x, Tag(...)) даёт массив элементов, а не значений: рисуем их своими компонентами (ctx.children), по одному на строку
  // ponytail: литеральные элементы в Col.data появляются в конце стрима; upgrade — позиции ссылок из исходника (unresolvedSlots) и в строгом режиме
  // (lang-core выбрасывает неразрешённую ссылку из массива: элемент уезжал бы в соседнюю строку); @Each — два и больше элемента одного componentId, решение держим в local
  const kids = cols.map((c, j) => {
    const els = data[j]!.filter(isEl);
    const each = els.length > 1 && els.every((x) => x.componentId === els[0]!.componentId);
    const [live, keep] = ctx.local(el, `each:${keysOf(cols)[j]}`, false);
    if (each && ctx.streaming && !live) keep(true);
    return els.length && (!ctx.streaming || each || live) ? ctx.children(c, 'data') : undefined;
  });
  // ponytail: числа и строки одинаково слева; upgrade — выравнивание по Col.type
  const text = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : '');
  const keys = keysOf(cols);
  // lang-core на недописанном выражении отдаёт укороченный массив (`[10]` после `[10, 0]`): пока идёт стрим, держим максимум виденного (AC-4)
  const [held, hold] = ctx.local(el, 'rows', 0);
  const seen = Math.max(0, ...data.map((d) => d.length));
  const rows = ctx.streaming ? Math.max(seen, held) : seen;
  if (rows > held) hold(rows);
  const body: VNode[] = [];
  const used = new Set<VNode>();
  for (let r = 0; r < rows; r++) {
    body.push(row(`r${r}`, data.map((d, j) => {
      const t = cell(keys[j]!, 'body', text(d[r]));
      // элемент — ребёнок обычной Text-ячейки (пустой текст): узел r{r}/{col} не меняет примитив, пока данные дописываются (AC-4)
      // по componentId, не по счётчику: children отдаёт элементы без пропущенных
      const e = d[r], kid = isEl(e) ? kids[j]?.find((k) => !used.has(k) && k.owner === e.componentId) : undefined;
      if (kid) used.add(kid);
      // ключ — под ячейкой, не componentId элемента: id вызова внутри @Each сдвигается, пока ссылка на массив не разрешилась
      return kid ? { ...t, style: { ...t.style, dir: 'row' }, children: [{ ...kid, id: '0', owner: undefined }] } : t;
    })));
    if (r < rows - 1) body.push(divider(`d${r}`));
  }
  return {
    id: '', primitive: 'Surface', props: { variant: 'card', tone: 'neutral' }, style: { dir: 'column', gap: 1, pad: 2 },
    children: [row('head', cols.map((c, j) => cell(keys[j]!, 'label', str(c.props.label)))), divider('sep'), ...body],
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
/** Высота графика: `height` библиотеки — пиксели, отдаём как Len в px (не зависит от space темы); нет/не число → 25 единиц space. */
// ponytail: зажим 80…800 px (10…100 единиц при space 8) — разумный диапазон графика; upgrade — брать границы из токенов kit
export const chartHeight = (v: unknown): Len =>
  typeof v === 'number' && v > 0 && Number.isFinite(v) ? `${Math.min(800, Math.max(80, Math.round(v)))}px` : 25;
export const card = (children: VNode[]): VNode =>
  ({ id: '', primitive: 'Surface', props: { variant: 'card', tone: 'neutral' }, style: { dir: 'column', gap: 1, pad: 2 }, children });
/** Ось (Divider) и ряд подписей меток. */
export const axisAndLabels = (labels: string[]): VNode[] =>
  [divider('axis'), { id: 'labels', style: { h: 3 }, children: labels.map((l, i) => ({ ...textLeaf(String(i), 'caption', l), at: [(i + 0.5) / labels.length, 0.5] as [number, number] })) }]; // at-подписи: ширина по тексту и прореживание в раскладке

// ponytail: variant stacked рисуется как grouped, xLabel/yLabel не рисуются; upgrade — стопка и подписи осей
export const BarChart: ComponentFn = (el) => {
  const labels = labelsOf(el.props.labels);
  const sers = elsOf(el.props.series, 'Series');
  const keys = keysOf(sers);
  const series = sers.map(valuesOf);
  // ponytail: отрицательные значения → 0, столбцы вниз не рисуем
  const max = Math.max(0, ...series.flat());
  const h = chartHeight(el.props.height);
  const groups = labels.map((_, i) => ({
    id: String(i), style: { dir: 'row', gap: 0.5, grow: 1, w: 0, align: 'end', h: '100%' },
    children: series.map((vals, j): VNode => {
      const value = norm(vals[i] ?? 0, max);
      return {
        id: keys[j]!, primitive: 'Bar',
        // ponytail: tone оставлен по позиции в текущем списке: цвет по первому появлению в стриме дал бы финал, отличный от batch; при ссылке вперёд цвет в стриме может сдвинуться
        props: { value, tone: toneOf(j), horizontal: false },
        style: { grow: 1, h: `${value * 100}%`, minH: 0.25 }, // minH: нулевое значение не даёт узлу нулевой размер
      };
    }),
  } satisfies VNode));
  return card([{ id: 'bar', style: { dir: 'row', gap: 1, h }, children: groups }, ...axisAndLabels(labels)]);
};
