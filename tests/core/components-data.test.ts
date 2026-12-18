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

const chartOf = (n: VNode) => prims(n).find((w) => w.node.primitive === 'Chart')!.node.chart!;

describe('Tabs / TabItem', () => {
  const item = (value: string, text: string, id: string) =>
    el('TabItem', { value, trigger: value.toUpperCase(), content: [el('TextContent', { text })] }, id);
  const tabs = (id = 'tabs') => el('Tabs', { items: [item('a', 'AA', 'i1'), item('b', 'BB', 'i2')] }, id);
  const shown = (n: VNode) => walk(byId(n, 'content')).filter((w) => w.node.text).map((w) => w.node.text!.text);

  it('Tab row, first active with its content below; click switches tab', () => {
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
  it('two Tabs do not share state (local key includes componentId)', () => {
    const { ctx } = fakeCtx();
    const [x, y] = [tabs('t1'), tabs('t2')];
    kids(byId(renderElement(x, ctx), 'tabs'))[1]!.on!.click!();
    expect(shown(renderElement(x, ctx))).toEqual(['BB']);
    expect(shown(renderElement(y, ctx))).toEqual(['AA']);
  });
  it('unknown active tab and malformed items fall back to first without crashing', () => {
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
  it('selecting a tab not yet present in the stream does not reset to first once it arrives', () => {
    const { ctx, locals } = fakeCtx();
    locals.set('tabs/active', 'i2');
    const half = el('Tabs', { items: [item('a', 'AA', 'i1')] });
    expect(shown(renderElement(half, ctx))).toEqual(['AA']);
    expect(shown(renderElement(tabs(), ctx))).toEqual(['BB']);
  });
  it('foreign elements in items/columns/series are ignored', () => {
    const { ctx } = fakeCtx();
    const alien = el('Stack', { children: [] }, 'x');
    expect(kids(byId(renderElement(el('Tabs', { items: [alien, item('a', 'AA', 'i1')] }), ctx), 'tabs'))).toHaveLength(1);
    expect(kids(byId(renderElement(el('Table', { columns: [alien] }), ctx), 'head'))).toHaveLength(0);
    expect(chartOf(renderElement(chart({ series: [alien, tone('s')] }), ctx)).series).toHaveLength(1);
  });
  it('standalone TabItem: column with content', () => {
    const n = renderElement(item('a', 'AA', 'i1'), fakeCtx().ctx);
    expect(n).toMatchObject({ id: '', style: { dir: 'column' } });
    expect(kids(n)).toHaveLength(1);
  });
  it('tab and content keys stay stable while appending tabs and text', () => {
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
  it('3 columns x 4 rows: headers, 12 cells, 4 Dividers (under header and between rows)', () => {
    const n = renderElement(el('Table', { columns: cols }), fakeCtx().ctx);
    expect(n).toMatchObject({ primitive: 'Surface', props: { variant: 'card', tone: 'neutral' } });
    const head = byId(n, 'head');
    expect(kids(head).map((c) => [c.props!.text || kids(c)[0]?.props!.text, c.props!.style, c.style!.grow])).toEqual([['N', 'label', 1], ['V', 'label', 1], ['W', 'label', 1]]);
    const rows = kids(n).filter((c) => /^r\d/.test(c.id));
    expect(rows).toHaveLength(4);
    expect(rows.flatMap(kids)).toHaveLength(12);
    const txt = (c: VNode) => c.props!.text || kids(c)[0]?.props!.text; // numeric column: text lives in a right-aligned child Text
    expect(kids(rows[1]!).map((c) => [txt(c), c.props!.style, c.props!.tone])).toEqual([['b', 'body', 'neutral'], ['2.5', 'body', 'neutral'], ['y', 'body', 'neutral']]);
    expect(txt(kids(rows[2]!)[1]!)).toBe('0');
    expect(count(n, 'Divider')).toBe(4);
    expect(kids(n).map((c) => c.id)).toEqual(['head', 'sep', 'r0', 'd0', 'r1', 'd1', 'r2', 'd2', 'r3']);
    expect(byId(n, 'sep')).toMatchObject({ props: { tone: 'neutral' }, style: { h: '1px' } });
  });
  it('malformed data: non-array, ragged lengths, null, objects -> empty cell, no undefined/NaN', () => {
    const n = renderElement(el('Table', { columns: [
      el('Col', { label: 'A', data: 'str' }), el('Col', { label: 3, data: [1, null, {}] }), el('Col', { data: [NaN, 'x'] }), 5, null,
    ] }), fakeCtx().ctx);
    const rows = kids(n).filter((c) => /^r\d/.test(c.id));
    expect(rows.map((r) => kids(r).map((c) => c.props!.text))).toEqual([['str', '1', 'NaN'], ['', '', 'x'], ['', '', '']]);
    expect(kids(byId(n, 'head')).map((c) => c.props!.text)).toEqual(['A', '', '']);
    for (const bad of [undefined, 3, 'x', [null]]) expect(prims(renderElement(el('Table', { columns: bad }), fakeCtx().ctx)).map((w) => w.node.primitive)).toEqual(['Surface', 'Divider']);
  });
  it('layout: column j has matching x and w across header and all rows', () => {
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
  it('standalone Col is an empty container', () => {
    expect(renderElement(cols[0]!, fakeCtx().ctx)).toMatchObject({ id: '', owner: 'c1' });
    expect(prims(renderElement(cols[0]!, fakeCtx().ctx))).toEqual([]);
  });
  it('keys never disappear while data streams char-by-char and row-by-row', () => {
    const seen = new Map<string, string>();
    const ctx = fakeCtx({ streaming: true }).ctx;
    const data = ['ab', 'cd', 'ef'];
    // stream: first column grows row-by-row and char-by-char, then second appears and grows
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
  it('single Chart node: payload preserves labels and raw series values; labels and axis are nodes', () => {
    const n = renderElement(el('BarChart', { labels: ['a', 'b', 'c'], series: [s([2, 4, 1], 'p'), s([1, 8], 'q')] }), fakeCtx().ctx);
    expect(n).toMatchObject({ primitive: 'Surface', props: { variant: 'card', tone: 'neutral' } });
    expect(prims(n).filter((w) => w.node.primitive === 'Bar')).toEqual([]);
    expect(prims(n).filter((w) => w.node.primitive === 'Chart').map((w) => w.path)).toEqual(['chart']);
    expect(chartOf(n)).toEqual({ kind: 'bar', variant: 'grouped', labels: ['a', 'b', 'c'], series: [{ name: 'p', values: [2, 4, 1] }, { name: 'q', values: [1, 8] }] });
    expect(kids(byId(n, 'labels')).map((c) => c.props)).toEqual(['a', 'b', 'c'].map((text) => ({ text, style: 'caption', tone: 'neutral' })));
    expect(byId(n, 'axis')).toMatchObject({ primitive: 'Divider', props: { tone: 'neutral' }, style: { h: '1px' } });
  });
  it('numeric labels render as text', () => {
    const n = renderElement(chart({ labels: [2021, 2022, null] }), fakeCtx().ctx);
    expect(kids(byId(n, 'labels')).map((c) => c.props!.text)).toEqual(['2021', '2022', '']);
  });
  it('layout: label i sits below slot i of Chart node (center at (i + 0.5) / n)', () => {
    const n = renderElement(el('BarChart', { labels: ['a', 'bbbbbbbbbbbb', 'c'], series: [s([3, 1, 2], 'p'), s([1, 5, 0], 'q')] }), fakeCtx().ctx);
    const rect = Object.fromEntries(layoutScene(n, 600, stubKit()).scene.nodes.map((x) => [x.key, x.rect]));
    const c = rect['barchart/chart']!;
    [0, 1, 2].forEach((i) => {
      const r = rect[`barchart/labels/${i}`]!;
      expect(Math.abs(r.x + r.w / 2 - (c.x + ((i + 0.5) / 3) * c.w))).toBeLessThanOrEqual(4.01);
    });
    expect(c.y + c.h + 8).toBe(rect['barchart/axis']!.y);
  });
  it('series: name prefers category then name; host selects color by series index', () => {
    const n = renderElement(el('BarChart', { labels: ['a'], series: [tone('s0'), el('Series', { name: 'n1', values: [1] }), el('Series', { values: [1] })] }), fakeCtx().ctx);
    expect(chartOf(n).series.map((x) => x.name)).toEqual(['s0', 'n1', '']);
  });
  it('height in px (clamped 80..800), invalid falls back to 25 units', () => {
    const h = (height: unknown) => byId(renderElement(chart({ height }), fakeCtx().ctx), 'chart').style!.h;
    expect([h(240), h(10), h(5000), h(0), h('9'), h(NaN), h(-1), h(undefined)]).toEqual(['240px', '80px', '800px', 25, 25, 25, 25, 25]);
  });
  it('empty and non-numeric values -> 0, null is gap, negatives kept; Chart node stays intact', () => {
    const n = renderElement(el('BarChart', { labels: ['a', 'b', 'c', 'd', 'e'], series: [s([-5, '7', null, NaN, 3])] }), fakeCtx().ctx);
    expect(chartOf(n).series[0]!.values).toEqual([-5, 0, null, 0, 3]);
    expect(chartOf(renderElement(el('BarChart', { labels: ['a'], series: [s([])] }), fakeCtx().ctx)).series[0]!.values).toEqual([]);
  });
  it('malformed data does not crash rendering or emit undefined/NaN', () => {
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
  it('standalone Series is an empty container', () => {
    expect(renderElement(s([1]), fakeCtx().ctx)).toMatchObject({ id: '' });
    expect(prims(renderElement(s([1]), fakeCtx().ctx))).toEqual([]);
  });
  it('primitive keys never disappear while appending labels, series, values, digits, and arguments', () => {
    const labels = ['aa', 'bb', 'cc'];
    const vals = [[10, 20, 30], [5, 15, 25]];
    const ctx = fakeCtx({ streaming: true }).ctx;
    const seen = new Map<string, string>();
    const frames: Record<string, unknown>[] = [];
    // stream: labels char-by-char, then series one by one, values one by one, then optional args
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
    // key does not depend on streamed values: Chart node already exists
    expect(prims(renderElement(el('BarChart', { labels: ['a'], series: [s([])] }), ctx)).map((w) => w.path)).toContain('chart');
  });
});

describe('registry and fakeCtx', () => {
  it('six components in registry, Fallback never appears in scenarios', () => {
    for (const name of ['Tabs', 'TabItem', 'Table', 'Col', 'BarChart', 'Series']) expect(registry).toHaveProperty(name);
    const n = renderElement(el('Stack', { children: [el('Table', { columns: [el('Col', { data: [1] })] }), chart({}), el('Tabs', { items: [] })] }), fakeCtx().ctx);
    expect(prims(n).filter((w) => w.node.primitive === 'Fallback')).toEqual([]);
  });
  it('within sets formName for descendants', () => {
    const seen: (string | undefined)[] = [];
    const probe = (_: unknown, c: { formName?: string }): VNode => (seen.push(c.formName), { id: '' });
    const f = fakeCtx({ components: { Probe: probe } });
    f.ctx.children(el('P', { c: el('Probe') }), 'c');
    f.ctx.within('form1').children(el('P', { c: el('Probe') }), 'c');
    expect(seen).toEqual([undefined, 'form1']);
    expect(f.ctx.within('x').formName).toBe('x');
  });
  it('isEl rejects non-string typeName', () => {
    const { ctx } = fakeCtx();
    expect(ctx.children(el('P', { c: [{ typeName: 5, props: {} }, { typeName: null }, el('Stack')] }), 'c')).toHaveLength(1);
  });
});

// char-by-char stream via real runtime: data elements as forward refs defined out of order with varying lengths
describe('stream: forward references and reverse definition order', () => {
  const T = (v: string, t: string, n: number) => `TabItem("${v}", "${t}", [${Array.from({ length: n }, (_, i) => `TextContent("${v}${i}")`).join(', ')}])`;
  // [name, program, selector of nodes whose label/text should only grow monotonically]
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

  it('Tabs: user selection sticks to tab key even when an earlier tab resolves later', () => {
    const rt = createRuntime({ spec: spec as unknown as LibrarySpec, onAction() {} });
    const { ctx } = fakeCtx({ streaming: true });
    const head = 'root = Tabs([a, b, c])\n';
    const [b, c, a] = [T('b', 'Beta', 1), T('c', 'Gamma', 2), T('a', 'Alpha', 1)];
    const draw = (src: string) => renderElement(rt.draw(src, true).root!, ctx);
    const tabs = (n: VNode) => kids(byId(n, 'tabs')).map((t) => [t.props!.label, t.props!.active]);
    const shown = (n: VNode) => walk(byId(n, 'content')).filter((w) => w.node.text).map((w) => w.node.text!.text);
    const before = draw(`${head}b = ${b}\nc = ${c}\n`);
    expect(tabs(before)).toEqual([['Beta', true], ['Gamma', false]]);
    kids(byId(before, 'tabs'))[1]!.on!.click!(); // second visible tab — Gamma
    const mid = draw(`${head}b = ${b}\nc = ${c}\n`);
    expect(shown(mid)).toEqual(['c0', 'c1']);
    const after = draw(`${head}b = ${b}\nc = ${c}\na = ${a}\n`);
    expect(tabs(after)).toEqual([['Alpha', false], ['Beta', false], ['Gamma', true]]);
    expect(shown(after)).toEqual(['c0', 'c1']);
    rt.dispose();
  });

  it('duplicate element: suffix by occurrence count, forward ref (x defined last) keeps second a path unchanged', () => {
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
  });
  it('node key follows componentId rather than position: forward ref does not shift tabs, columns, or series', () => {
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
