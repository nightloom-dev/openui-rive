import { describe, expect, it } from 'vitest';
import { sceneProblems } from '../../src/contracts/index';
import { registry, renderElement } from '../../src/modules/core/components/index';
import { layoutScene, stubKit } from '../../src/modules/core/layout/index';
import { createRuntime, type LibrarySpec } from '../../src/modules/core/runtime/index';
import type { VNode } from '../../src/modules/core/types';
import spec from '../../spec/openui-library.json';
import { el, fakeCtx } from './fake-ctx';

const kids = (n: VNode) => n.children ?? [];
const byId = (n: VNode, id: string) => kids(n).find((c) => c.id === id)!;

function walk(n: VNode, path: string[] = []): { path: string; node: VNode }[] {
  const p = [...path, n.id];
  return [{ path: p.filter(Boolean).join('/'), node: n }, ...kids(n).flatMap((c) => walk(c, p))];
}
const prims = (n: VNode) => walk(n).filter((w) => w.node.primitive);
const count = (n: VNode, primitive: string) => prims(n).filter((w) => w.node.primitive === primitive).length;
const tone = (name: string) => el('Series', { category: name, values: [1] });
const chart = (props: object) => el('BarChart', { labels: ['a', 'b'], series: [el('Series', { values: [1, 2] })], ...props });

const bars = (n: VNode) => prims(n).filter((w) => w.node.primitive === 'Bar');

describe('Tabs / TabItem', () => {
  const item = (value: string, text: string, id: string) =>
    el('TabItem', { value, trigger: value.toUpperCase(), content: [el('TextContent', { text })] }, id);
  const tabs = (id = 'tabs') => el('Tabs', { items: [item('a', 'AA', 'i1'), item('b', 'BB', 'i2')] }, id);
  const shown = (n: VNode) => walk(byId(n, 'content')).filter((w) => w.node.text).map((w) => w.node.text!.text);

  it('ряд Tab, активна первая, под ним её содержимое; клик переключает', () => {
    const { ctx } = fakeCtx();
    const e = tabs();
    const n = renderElement(e, ctx);
    const row = byId(n, 'tabs');
    expect(kids(row).map((t) => [t.id, t.primitive, t.role, t.props])).toEqual([
      ['i1', 'Tab', 'tab', { label: 'A', active: true }], ['i2', 'Tab', 'tab', { label: 'B', active: false }],
    ]);
    expect(shown(n)).toEqual(['AA']);
    expect(kids(row)[0]).toMatchObject({ text: { style: 'Tab', text: 'A' }, label: 'A', style: { pad: [1, 2] } });
    kids(row)[1]!.on!.click!();
    const m = renderElement(e, ctx);
    expect(kids(byId(m, 'tabs')).map((t) => t.props!.active)).toEqual([false, true]);
    expect(shown(m)).toEqual(['BB']);
  });
  it('два Tabs не делят состояние (ключ local с componentId)', () => {
    const { ctx } = fakeCtx();
    const [x, y] = [tabs('t1'), tabs('t2')];
    kids(byId(renderElement(x, ctx), 'tabs'))[1]!.on!.click!();
    expect(shown(renderElement(x, ctx))).toEqual(['BB']);
    expect(shown(renderElement(y, ctx))).toEqual(['AA']);
  });
  it('неизвестная активная вкладка и мусор → первая, без падения', () => {
    const { ctx, locals } = fakeCtx();
    locals.set('tabs/active', 9);
    expect(shown(renderElement(tabs(), ctx))).toEqual(['AA']);
    for (const items of [undefined, 5, [null, 1, 'x', {}], [el('TabItem', {})], el('TabItem', { value: 'a', content: 7 })]) {
      const n = renderElement(el('Tabs', { items }), ctx);
      expect(n.primitive).not.toBe('Fallback');
      for (const { node } of walk(n)) for (const v of Object.values(node.props ?? {})) expect(['string', 'boolean']).toContain(typeof v);
    }
    expect(prims(renderElement(el('Tabs', {}), ctx))).toEqual([]);
  });
  it('выбор вкладки, которой ещё нет в стриме, не откатывается на первую после дописывания', () => {
    const { ctx, locals } = fakeCtx();
    locals.set('tabs/active', 'i2');
    const half = el('Tabs', { items: [item('a', 'AA', 'i1')] });
    expect(shown(renderElement(half, ctx))).toEqual(['AA']);
    expect(shown(renderElement(tabs(), ctx))).toEqual(['BB']);
  });
  it('чужие элементы в items/columns/series не считаются своими', () => {
    const { ctx } = fakeCtx();
    const alien = el('Stack', { children: [] }, 'x');
    expect(kids(byId(renderElement(el('Tabs', { items: [alien, item('a', 'AA', 'i1')] }), ctx), 'tabs'))).toHaveLength(1);
    expect(kids(byId(renderElement(el('Table', { columns: [alien] }), ctx), 'head'))).toHaveLength(0);
    expect(bars(renderElement(chart({ series: [alien, tone('s')] }), ctx))).toHaveLength(2);
  });
  it('TabItem отдельно: column с содержимым', () => {
    const n = renderElement(item('a', 'AA', 'i1'), fakeCtx().ctx);
    expect(n).toMatchObject({ id: '', style: { dir: 'column' } });
    expect(kids(n)).toHaveLength(1);
  });
  it('ключи вкладок и содержимого стабильны при дописывании вкладок и текста', () => {
    const { ctx } = fakeCtx({ streaming: true });
    const seen = new Map<string, string>();
    const full = [item('a', 'AA bb', 'i1'), item('b', 'BB cc', 'i2')];
    for (let k = 0; k <= 2; k++) for (let c = 0; c <= (k === 1 ? 5 : 0); c++) {
      const items = full.slice(0, k).map((it, i) => (i === 0 && k === 1 ? item('a', 'AA bb'.slice(0, c), 'i1') : it));
      const now = new Map(prims(renderElement(el('Tabs', { items }), ctx)).map((w) => [w.path, w.node.primitive!]));
      for (const [p, prim] of seen) expect(now.get(p), `${p} ${k}/${c}`).toBe(prim);
      for (const [p, prim] of now) seen.set(p, prim);
    }
  });
});

describe('Table / Col', () => {
  const cols = [
    el('Col', { label: 'N', data: ['a', 'b', 'c', 'd'] }, 'c1'),
    el('Col', { label: 'V', data: [1, 2.5, 0, 4], type: 'number' }, 'c2'),
    el('Col', { label: 'W', data: ['x', 'y', 'z', 'w'] }, 'c3'),
  ];
  it('3 колонки × 4 строки: заголовки, 12 ячеек, 4 Divider (под шапкой и между строками)', () => {
    const n = renderElement(el('Table', { columns: cols }), fakeCtx().ctx);
    expect(n).toMatchObject({ primitive: 'Surface', props: { variant: 'card', tone: 'neutral' } });
    const head = byId(n, 'head');
    expect(kids(head).map((c) => [c.props!.text || kids(c)[0]?.props!.text, c.props!.style, c.style!.grow])).toEqual([['N', 'label', 1], ['V', 'label', 1], ['W', 'label', 1]]);
    const rows = kids(n).filter((c) => /^r\d/.test(c.id));
    expect(rows).toHaveLength(4);
    expect(rows.flatMap(kids)).toHaveLength(12);
    const txt = (c: VNode) => c.props!.text || kids(c)[0]?.props!.text; // числовая колонка: текст в дочернем Text у правого края
    expect(kids(rows[1]!).map((c) => [txt(c), c.props!.style, c.props!.tone])).toEqual([['b', 'body', 'neutral'], ['2.5', 'body', 'neutral'], ['y', 'body', 'neutral']]);
    expect(txt(kids(rows[2]!)[1]!)).toBe('0');
    expect(count(n, 'Divider')).toBe(4);
    expect(kids(n).map((c) => c.id)).toEqual(['head', 'sep', 'r0', 'd0', 'r1', 'd1', 'r2', 'd2', 'r3']);
    expect(byId(n, 'sep')).toMatchObject({ props: { tone: 'neutral' }, style: { h: '1px' } });
  });
  it('кривые данные: не массив, разная длина, null, объекты — пустая ячейка, без undefined/NaN', () => {
    const n = renderElement(el('Table', { columns: [
      el('Col', { label: 'A', data: 'str' }), el('Col', { label: 3, data: [1, null, {}] }), el('Col', { data: [NaN, 'x'] }), 5, null,
    ] }), fakeCtx().ctx);
    const rows = kids(n).filter((c) => /^r\d/.test(c.id));
    expect(rows.map((r) => kids(r).map((c) => c.props!.text))).toEqual([['str', '1', 'NaN'], ['', '', 'x'], ['', '', '']]);
    expect(kids(byId(n, 'head')).map((c) => c.props!.text)).toEqual(['A', '', '']);
    for (const bad of [undefined, 3, 'x', [null]]) expect(prims(renderElement(el('Table', { columns: bad }), fakeCtx().ctx)).map((w) => w.node.primitive)).toEqual(['Surface', 'Divider']);
  });
  it('раскладка: колонка j имеет одинаковые x и w в шапке и во всех строках', () => {
    const n = renderElement(el('Table', { columns: [
      el('Col', { label: 'N', data: ['a', 'long long text', 'c'] }, 'ca'), el('Col', { label: 'Vvvvvvvvvvvv', data: [1, 2, 'zz'] }, 'cb'), el('Col', { label: 'W', data: ['x', 'y', 'z'] }, 'cc'),
    ] }, 'tbl'), fakeCtx().ctx);
    const rect = Object.fromEntries(layoutScene(n, 600, stubKit()).scene.nodes.map((x) => [x.key, x.rect]));
    for (const j of ['ca', 'cb', 'cc']) {
      const col = ['head', 'r0', 'r1', 'r2'].map((r) => rect[`tbl/${r}/${j}`]!);
      expect(col.every((c) => c.x === col[0]!.x && c.w === col[0]!.w)).toBe(true);
    }
    expect(new Set(['ca', 'cb', 'cc'].map((j) => rect[`tbl/head/${j}`]!.w)).size).toBe(1);
  });
  it('Col отдельно — пустой контейнер', () => {
    expect(renderElement(cols[0]!, fakeCtx().ctx)).toMatchObject({ id: '', owner: 'c1' });
    expect(prims(renderElement(cols[0]!, fakeCtx().ctx))).toEqual([]);
  });
  it('ключи не пропадают, пока данные дописываются по символам и строкам', () => {
    const seen = new Map<string, string>();
    const ctx = fakeCtx({ streaming: true }).ctx;
    const data = ['ab', 'cd', 'ef'];
    // стрим: первая колонка растёт строками и символами, затем появляется и растёт вторая
    for (let ncols = 1; ncols <= 2; ncols++) for (let k = 0; k <= 3; k++) for (let c = 0; c <= 2; c++) {
      const d = data.slice(0, k).map((s, i) => (i === k - 1 ? s.slice(0, c) : s));
      const columns = [el('Col', { label: 'x', data: ncols > 1 ? data : d }), ...(ncols > 1 ? [el('Col', { data: d })] : [])];
      const now = new Map(prims(renderElement(el('Table', { columns }), ctx)).map((w) => [w.path, w.node.primitive!]));
      for (const [p, prim] of seen) expect(now.get(p), `${p}`).toBe(prim);
      for (const [p, prim] of now) seen.set(p, prim);
    }
  });
});

describe('BarChart / Series', () => {
  const s = (values: unknown, category = 's', id = category) => el('Series', { category, values }, id);
  it('Bar на метку × серию, нормировка на максимум, высота — доля, id bar/<метка>/<серия>', () => {
    const n = renderElement(el('BarChart', { labels: ['a', 'b', 'c'], series: [s([2, 4, 1], 'p'), s([1, 8], 'q')] }), fakeCtx().ctx);
    expect(n).toMatchObject({ primitive: 'Surface', props: { variant: 'card', tone: 'neutral' } });
    expect(bars(n).map((b) => [b.path, b.node.props!.value, b.node.style!.h])).toEqual([
      ['bar/0/p', 0.25, '25%'], ['bar/0/q', 0.125, '12.5%'],
      ['bar/1/p', 0.5, '50%'], ['bar/1/q', 1, '100%'],
      ['bar/2/p', 0.125, '12.5%'], ['bar/2/q', 0, '0%'],
    ]);
    expect(bars(n).every((b) => b.node.props!.horizontal === false)).toBe(true);
    expect(kids(byId(n, 'bar'))).toHaveLength(3);
    expect(byId(n, 'bar').style!.h).toBe(25);
    expect(kids(byId(n, 'labels')).map((c) => c.props)).toEqual(['a', 'b', 'c'].map((text) => ({ text, style: 'caption', tone: 'neutral' })));
    expect(byId(n, 'axis')).toMatchObject({ primitive: 'Divider', props: { tone: 'neutral' }, style: { h: '1px' } });
  });
  it('числовые метки — текстом', () => {
    const n = renderElement(chart({ labels: [2021, 2022, null] }), fakeCtx().ctx);
    expect(kids(byId(n, 'labels')).map((c) => c.props!.text)).toEqual(['2021', '2022', '']);
  });
  it('раскладка: подпись метки i стоит под группой bar/i, столбцы растут от общего низа', () => {
    const n = renderElement(el('BarChart', { labels: ['a', 'bbbbbbbbbbbb', 'c'], series: [s([3, 1, 2], 'p'), s([1, 5, 0], 'q')] }), fakeCtx().ctx);
    const rect = Object.fromEntries(layoutScene(n, 600, stubKit()).scene.nodes.map((x) => [x.key, x.rect]));
    const lab = [0, 1, 2].map((i) => rect[`barchart/labels/${i}`]!);
    // at-подписи (0et.32): центр подписи — центр группы с точностью до половины gap (4 px)
    lab.forEach((r, i) => {
      const x0 = rect[`barchart/bar/${i}/p`]!.x, x1 = rect[`barchart/bar/${i}/q`]!.x + rect[`barchart/bar/${i}/q`]!.w;
      expect(Math.abs(r.x + r.w / 2 - (x0 + x1) / 2)).toBeLessThanOrEqual(4.01);
    });
    const bottoms = Object.keys(rect).filter((k) => k.includes('/bar/')).map((k) => rect[k]!.y + rect[k]!.h);
    expect(new Set(bottoms).size).toBe(1);
    expect(bottoms[0]! + 8).toBe(rect['barchart/axis']!.y);
  });
  it('tone серий по кругу', () => {
    const n = renderElement(el('BarChart', { labels: ['a'], series: Array.from({ length: 7 }, (_, i) => tone(`s${i}`)) }), fakeCtx().ctx);
    expect(bars(n).map((b) => b.node.props!.tone)).toEqual(['accent', 'neutral', 'positive', 'warning', 'negative', 'accent', 'neutral']);
  });
  it('height — px (зажим 80…800), мусор → 25 единиц', () => {
    const h = (height: unknown) => byId(renderElement(chart({ height }), fakeCtx().ctx), 'bar').style!.h;
    expect([h(240), h(10), h(5000), h(0), h('9'), h(NaN), h(-1), h(undefined)]).toEqual(['240px', '80px', '800px', 25, 25, 25, 25, 25]);
  });
  it('пустые, отрицательные и нечисловые значения → 0, Bar остаётся', () => {
    const n = renderElement(el('BarChart', { labels: ['a', 'b', 'c', 'd', 'e'], series: [s([-5, '7', null, NaN, 3])] }), fakeCtx().ctx);
    expect(bars(n).map((b) => b.node.props!.value)).toEqual([0, 0, 0, 0, 1]);
    const zero = renderElement(el('BarChart', { labels: ['a'], series: [s([0])] }), fakeCtx().ctx);
    expect(bars(zero).map((b) => [b.node.props!.value, b.node.style!.h])).toEqual([[0, '0%']]);
  });
  it('кривые данные не роняют рендер и не дают undefined/NaN', () => {
    const junk = [undefined, null, 5, 'x', {}, [], [null, 1, 'z'], [s('x'), s(undefined), s([1]), 3, null]];
    for (const labels of junk) for (const series of junk) for (const v of [chart({ labels, series }), chart({ labels, series, variant: 'stacked', height: 'x' })]) {
      const n = renderElement(v, fakeCtx().ctx);
      expect(n.primitive).toBe('Surface');
      for (const { node } of walk(n)) {
        for (const x of Object.values(node.props ?? {})) expect(typeof x === 'number' ? Number.isFinite(x) : x !== undefined).toBe(true);
        if (node.text) expect(typeof node.text.text).toBe('string');
      }
    }
  });
  it('Series отдельно — пустой контейнер', () => {
    expect(renderElement(s([1]), fakeCtx().ctx)).toMatchObject({ id: '' });
    expect(prims(renderElement(s([1]), fakeCtx().ctx))).toEqual([]);
  });
  it('AC-4: ключи с примитивом не пропадают при дописывании меток, серий, значений, цифр и аргументов', () => {
    const labels = ['aa', 'bb', 'cc'];
    const vals = [[10, 20, 30], [5, 15, 25]];
    const ctx = fakeCtx({ streaming: true }).ctx;
    const seen = new Map<string, string>();
    const frames: Record<string, unknown>[] = [];
    // стрим: метки (по символам), затем серии по очереди, значения по одному, в конце необязательные аргументы
    for (let l = 0; l <= 3; l++) for (let c = 1; c <= 2; c++) frames.push({ labels: labels.slice(0, l).map((t, i) => (i === l - 1 ? t.slice(0, c) : t)) });
    for (let n = 1; n <= 2; n++) for (let v = 0; v <= 3; v++) frames.push({ labels, series: vals.slice(0, n).map((vs, i) => s(vs.slice(0, i < n - 1 ? 3 : v), 's', `s${i}`)) });
    for (const extra of [{ variant: 'stacked' }, { xLabel: 'x', height: 30 }]) frames.push({ labels, series: vals.map((vs, i) => s(vs, 's', `s${i}`)), ...extra });
    for (const f of frames) {
      const out = prims(renderElement(el('BarChart', f), ctx));
      const now = new Map(out.map((w) => [w.path, w.node.primitive!]));
      expect(now.size).toBe(out.length);
      for (const [p, prim] of seen) expect(now.get(p), p).toBe(prim);
      for (const [p, prim] of now) seen.set(p, prim);
    }
    // ключ не зависит от дописанных значений: Bar с нулём уже есть
    const early = bars(renderElement(el('BarChart', { labels: ['a'], series: [s([])] }), ctx)).map((b) => b.path);
    expect(early).toEqual(['bar/0/s']);
  });
});

describe('реестр и fakeCtx', () => {
  it('шесть компонентов в registry, Fallback в сценариях не появляется', () => {
    for (const name of ['Tabs', 'TabItem', 'Table', 'Col', 'BarChart', 'Series']) expect(registry).toHaveProperty(name);
    const n = renderElement(el('Stack', { children: [el('Table', { columns: [el('Col', { data: [1] })] }), chart({}), el('Tabs', { items: [] })] }), fakeCtx().ctx);
    expect(prims(n).filter((w) => w.node.primitive === 'Fallback')).toEqual([]);
  });
  it('within меняет formName у потомков', () => {
    const seen: (string | undefined)[] = [];
    const probe = (_: unknown, c: { formName?: string }): VNode => (seen.push(c.formName), { id: '' });
    const f = fakeCtx({ components: { Probe: probe } });
    f.ctx.children(el('P', { c: el('Probe') }), 'c');
    f.ctx.within('form1').children(el('P', { c: el('Probe') }), 'c');
    expect(seen).toEqual([undefined, 'form1']);
    expect(f.ctx.within('x').formName).toBe('x');
  });
  it('isEl отвергает нестроковый typeName', () => {
    const { ctx } = fakeCtx();
    expect(ctx.children(el('P', { c: [{ typeName: 5, props: {} }, { typeName: null }, el('Stack')] }), 'c')).toHaveLength(1);
  });
});

// посимвольный стрим через настоящий runtime: элементы-данные — ссылки вперёд, определены не по порядку, разной «длины» (AC-4)
describe('стрим: ссылки вперёд и обратный порядок определения', () => {
  const T = (v: string, t: string, n: number) => `TabItem("${v}", "${t}", [${Array.from({ length: n }, (_, i) => `TextContent("${v}${i}")`).join(', ')}])`;
  // [программа, выбор узлов, чья подпись/текст не должна менять смысл (только дописываться)]
  const PROGRAMS: [string, string, (path: string, n: VNode) => boolean][] = [
    ['Tabs', `root = Tabs([a, b, c])\na = ${T('a', 'Alpha', 3)}\nc = ${T('c', 'Gamma', 1)}\nb = ${T('b', 'Beta', 2)}\n`, (_, n) => n.primitive === 'Tab'],
    ['Table', 'root = Table([a, b, c])\nb = Col("Bee", ["x1", "x2"])\nc = Col("Cee", ["y1", "y2", "y3", "y4"])\na = Col("Ay", ["z1", "z2", "z3"])\n', (p) => p.includes('/head/')],
    ['BarChart', 'root = BarChart(["a", "b", "c"], [s1, s2])\ns2 = Series("yy", [3, 40, 8])\ns1 = Series("xx", [12, 7])\n', () => false],
  ];
  for (const [name, src, stable] of PROGRAMS) it(name, () => {
    const rt = createRuntime({ spec: spec as unknown as LibrarySpec, onAction() {} });
    const { ctx } = fakeCtx({ streaming: true });
    let prev = new Map<string, VNode>();
    for (let i = 1; i <= src.length; i++) {
      const { root } = rt.draw(src.slice(0, i), true);
      if (!root) continue;
      const tree = renderElement(root, ctx);
      const cur = new Map(prims(tree).map((w) => [w.path, w.node]));
      for (const [k, n] of prev) {
        expect(cur.get(k)?.primitive, `${k} @${i}`).toBe(n.primitive);
        if (stable(k, n)) expect(cur.get(k)!.text?.text.startsWith(n.text!.text), `${k} @${i}: ${n.text!.text} → ${cur.get(k)!.text?.text}`).toBe(true);
      }
      expect(sceneProblems(layoutScene(tree, 400, stubKit()).scene), `@${i}`).toEqual([]);
      prev = cur;
    }
    expect(prev.size).toBeGreaterThan(name === 'Tabs' ? 3 : 8);
    rt.dispose();
  });

  it('Tabs: выбор пользователя держится за ключ вкладки, ссылка на более раннюю вкладку его не сдвигает', () => {
    const rt = createRuntime({ spec: spec as unknown as LibrarySpec, onAction() {} });
    const { ctx } = fakeCtx({ streaming: true });
    const head = 'root = Tabs([a, b, c])\n';
    const [b, c, a] = [T('b', 'Beta', 1), T('c', 'Gamma', 2), T('a', 'Alpha', 1)];
    const draw = (src: string) => renderElement(rt.draw(src, true).root!, ctx);
    const tabs = (n: VNode) => kids(byId(n, 'tabs')).map((t) => [t.props!.label, t.props!.active]);
    const shown = (n: VNode) => walk(byId(n, 'content')).filter((w) => w.node.text).map((w) => w.node.text!.text);
    const before = draw(`${head}b = ${b}\nc = ${c}\n`);
    expect(tabs(before)).toEqual([['Beta', true], ['Gamma', false]]);
    kids(byId(before, 'tabs'))[1]!.on!.click!(); // вторая из видимых — Gamma
    const mid = draw(`${head}b = ${b}\nc = ${c}\n`);
    expect(shown(mid)).toEqual(['c0', 'c1']);
    const after = draw(`${head}b = ${b}\nc = ${c}\na = ${a}\n`);
    expect(tabs(after)).toEqual([['Alpha', false], ['Beta', false], ['Gamma', true]]);
    expect(shown(after)).toEqual(['c0', 'c1']);
    rt.dispose();
  });

  it('повтор элемента: суффикс по счёту появлений, ссылка вперёд (x определён последним) не меняет путь второго a', () => {
    const paths = (e: ReturnType<typeof el>) => new Set(prims(renderElement(e, fakeCtx().ctx)).map((w) => w.path));
    const grows = (mk: (list: ReturnType<typeof el>[]) => ReturnType<typeof el>, mkx: () => ReturnType<typeof el>, mka: () => ReturnType<typeof el>, key: string) => {
      const [a, x] = [mka(), mkx()];
      const [before, after] = [paths(mk([a, a])), paths(mk([x, a, a]))];
      expect([...before].some((p) => p.endsWith(key)), key).toBe(true);
      for (const p of before) expect(after.has(p), p).toBe(true);
    };
    const tab = (id: string) => () => el('TabItem', { value: id, trigger: id, content: [] }, id);
    grows((items) => el('Tabs', { items }, 't'), tab('x'), tab('a'), 'tabs/a~2');
    const col = (id: string) => () => el('Col', { label: id, data: ['1', '2'] }, id);
    grows((columns) => el('Table', { columns }, 't'), col('x'), col('a'), 'head/a~2');
    const ser = (id: string) => () => el('Series', { values: [1, 2] }, id);
    grows((series) => el('BarChart', { labels: ['p', 'q'], series }, 't'), ser('x'), ser('a'), 'bar/0/a~2');
  });
  it('ключ узла держится за componentId, а не за позицию: ссылка вперёд не двигает вкладки, колонки и столбцы', () => {
    const snap = (e: ReturnType<typeof el>) => new Map(prims(renderElement(e, fakeCtx().ctx)).map((w) => [w.path, w.node.props!.label ?? w.node.props!.text ?? w.node.props!.value]));
    const same = (a: Map<string, unknown>, b: Map<string, unknown>) => { for (const [k, v] of a) expect(b.get(k), k).toEqual(v); expect(b.size).toBeGreaterThan(a.size); };
    const [ti1, ti2] = [el('TabItem', { value: 'a', trigger: 'A', content: [] }, 'i1'), el('TabItem', { value: 'b', trigger: 'B', content: [] }, 'i2')];
    same(snap(el('Tabs', { items: [ti2] }, 't')), snap(el('Tabs', { items: [ti1, ti2] }, 't')));
    const [c1, c2] = [el('Col', { label: 'A', data: ['a', 'b'] }, 'c1'), el('Col', { label: 'B', data: ['x', 'y', 'z'] }, 'c2')];
    same(snap(el('Table', { columns: [c2] }, 't')), snap(el('Table', { columns: [c1, c2] }, 't')));
    const [s1, s2] = [el('Series', { values: [1, 2] }, 'sa'), el('Series', { values: [4, 3] }, 'sb')];
    same(snap(el('BarChart', { labels: ['a', 'b'], series: [s2] }, 't')), snap(el('BarChart', { labels: ['a', 'b'], series: [s1, s2] }, 't')));
  });
});
