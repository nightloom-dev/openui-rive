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
  // колонка type "number": текст в дочернем Text у правого края (у Text нет align); узел ячейки и его ключ те же, что у левой — смена типа в стриме не ломает AC-4
  const right = (t: VNode, j: number): VNode => cols[j]!.props.type !== 'number' || t.children || !t.text!.text ? t // пустая ячейка может позже получить элемент (Tag на том же пути): не трогаем
    : { ...t, props: { ...t.props, text: '' }, text: { ...t.text!, text: '' }, style: { ...t.style, dir: 'row', justify: 'end' }, children: [textLeaf('0', t.text!.style, t.text!.text)] };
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
      const t = right(cell(keys[j]!, 'body', text(d[r])), j), num = cols[j]!.props.type === 'number';
      // элемент — ребёнок обычной Text-ячейки (пустой текст): узел r{r}/{col} не меняет примитив, пока данные дописываются (AC-4)
      // по componentId, не по счётчику: children отдаёт элементы без пропущенных
      const e = d[r], kid = isEl(e) ? kids[j]?.find((k) => !used.has(k) && k.owner === e.componentId) : undefined;
      if (kid) used.add(kid);
      // ключ — под ячейкой, не componentId элемента: id вызова внутри @Each сдвигается, пока ссылка на массив не разрешилась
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

/** Подписи осей (xLabel под графиком по центру, yLabel над ним слева) и легенда серий (≥ 2): всё ниже/выше области графика, столбцы не сдвигаются вверх. */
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
/** Столбцы одной категории: grouped — рядом, stacked — друг на друге (ключи узлов те же); max — по самому высокому столбцу/сумме. */
export const stackedOf = (el: El) => el.props.variant === 'stacked';
export const barMax = (series: number[][], stacked: boolean) =>
  Math.max(0, ...(stacked
    ? Array.from({ length: Math.max(0, ...series.map((v) => v.length)) }, (_, i) => series.reduce((a, v) => a + (v[i] ?? 0), 0))
    : series.flat()));

export const BarChart: ComponentFn = (el) => {
  const labels = labelsOf(el.props.labels);
  const sers = elsOf(el.props.series, 'Series');
  const keys = keysOf(sers);
  const series = sers.map(valuesOf);
  const stacked = stackedOf(el);
  // ponytail: отрицательные значения → 0, столбцы вниз не рисуем
  const max = barMax(series, stacked);
  const h = chartHeight(el.props.height);
  const groups = labels.map((_, i) => ({
    id: String(i), style: stacked ? { grow: 1, w: 0, h: '100%' } : { dir: 'row', gap: 0.5, grow: 1, w: 0, align: 'end', h: '100%' },
    children: series.map((vals, j): VNode => {
      const value = norm(vals[i] ?? 0, max);
      // stacked: сегмент прижат к низу на сумму предыдущих серий (порядок детей и ключи те же, что у grouped); нулевое значение — нулевая высота
      const below = series.slice(0, j).reduce((a, v) => a + norm(v[i] ?? 0, max), 0);
      return {
        id: keys[j]!, primitive: 'Bar',
        // ponytail: tone оставлен по позиции в текущем списке: цвет по первому появлению в стриме дал бы финал, отличный от batch; при ссылке вперёд цвет в стриме может сдвинуться
        props: { value, tone: toneOf(j), horizontal: false },
        style: stacked ? { absolute: { left: 0, right: 0, bottom: `${below * 100}%` }, h: `${value * 100}%` } : { grow: 1, h: `${value * 100}%`, minH: 0.25 }, // minH: нулевое значение не даёт узлу нулевой размер
      };
    }),
  } satisfies VNode));
  return withAxes(el, [{ id: 'bar', style: { dir: 'row', gap: 1, h }, children: groups }, ...axisAndLabels(labels)], sers);
};
