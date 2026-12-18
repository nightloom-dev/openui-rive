import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { sceneProblems, type Scene, type SceneNode } from '../../src/contracts/index';
import { registry, renderElement } from '../../src/modules/core/components/index';
import { layoutScene, stubKit } from '../../src/modules/core/layout/index';
import { createRuntime, type LibrarySpec } from '../../src/modules/core/runtime/index';
import type { El, VNode } from '../../src/modules/core/types';
import spec from '../../spec/openui-library.json';
import { createCore } from '../../src/index';
import { createMeasure, type KitMetrics } from '../../src/modules/web/kit';
import { cut, streamCheck } from './ac4';
import { el, fakeCtx } from './fake-ctx';

const NAMES = ['LineChart', 'AreaChart', 'RadarChart', 'HorizontalBarChart', 'PieChart', 'RadialChart', 'SingleStackedBarChart', 'Slice', 'ScatterChart', 'ScatterSeries', 'Point'];
const kids = (n: VNode) => n.children ?? [];
function walk(n: VNode, path: string[] = []): { path: string; node: VNode }[] {
  const p = [...path, n.owner ?? '', n.id].filter(Boolean);
  return [{ path: p.join('/'), node: n }, ...kids(n).flatMap((c) => walk(c, p))];
}
const prims = (n: VNode, primitive?: string) => walk(n).filter((w) => w.node.primitive && !w.path.includes('series/') && (!primitive || w.node.primitive === primitive));
const draw = (e: El) => renderElement(e, fakeCtx().ctx);
const lay = (e: El, w = 400) => {
  const { scene } = layoutScene(draw(e), w, stubKit());
  expect(sceneProblems(scene)).toEqual([]);
  return (primitive: string) => scene.nodes.filter((n) => n.primitive === primitive && !n.key.includes('series/'));
};
const cx = (n: SceneNode) => [n.rect.x + n.rect.w / 2, n.rect.y + n.rect.h / 2];
// each series has its own componentId: it is the key in node ids
const ser = (...values: unknown[]) => el('Series', { values }, `s${values.join('_')}`);
// patch via Core.applyPatch: same `chart` statement, only the component name changes
const patched = (from: string, ...to: string[]) => {
  const c = createCore();
  const chartOf = () => c.layout(400).nodes.filter((n) => n.primitive === 'Chart');
  c.reset(`root = Card([chart])\nchart = ${from}(["a","b"], [Series("X", [1, 2])])\n`);
  const first = chartOf()[0]!;
  return { first, steps: to.map((name) => { c.applyPatch(`chart = ${name}(["a","b"], [Series("X", [1, 2])])\n`, true); const all = chartOf(); expect(all).toHaveLength(1); return all[0]!; }) };
};
const labels5 = ['a', 'b', 'c', 'd', 'e'];

describe('registry', () => {
  it('11 components without Fallback', () => {
    for (const name of NAMES) {
      expect(Object.hasOwn(registry, name), name).toBe(true);
      expect(renderElement(el(name, {}), fakeCtx().ctx).primitive).not.toBe('Fallback');
    }
  });
  it('Slice, ScatterSeries, Point are empty containers', () => {
    for (const n of ['Slice', 'ScatterSeries', 'Point']) expect(prims(draw(el(n, { value: 1 })))).toEqual([]);
  });
});

describe('LineChart / AreaChart', () => {
  const e = (name = 'LineChart', extra = {}) => el(name, { labels: labels5, series: [ser(1, 2, 3, 4, 5), ser(5, 4, 3, 2, 1)], ...extra }, 'lc');
  const chartOf = (n: VNode) => prims(n, 'Chart').map((w) => w.node.chart!);
  it('single Chart node with payload: kind by component, series, labels, default variant natural', () => {
    for (const [name, kind] of [['LineChart', 'line'], ['AreaChart', 'area']] as const) {
      const n = draw(e(name));
      expect(prims(n, 'Segment')).toHaveLength(0);
      expect(chartOf(n)).toEqual([{ kind, variant: 'natural', labels: labels5, series: [{ name: '', values: [1, 2, 3, 4, 5] }, { name: '', values: [5, 4, 3, 2, 1] }] }]);
      expect(prims(n, 'Text').map((w) => w.node.text!.text)).toEqual(labels5);
    }
    expect(chartOf(draw(e('LineChart', { variant: 'step' })))[0]!.variant).toBe('step');
    expect(chartOf(draw(e('LineChart', { variant: 'grouped' })))[0]!.variant).toBe('natural'); // unknown value falls back to default
  });
  it('values are preserved: ±1e308 as-is, null as gap, invalid -> 0, negatives kept', () => {
    const c = (...values: unknown[]) => chartOf(draw(el('LineChart', { labels: ['a', 'b', 'c', 'd'], series: [el('Series', { values }, 's')] }, 'lc')))[0]!.series[0]!.values;
    expect(c(-1e308, 0, 1e308)).toEqual([-1e308, 0, 1e308]);
    expect(c(-4, null, 'x', NaN)).toEqual([-4, null, 0, 0]);
    lay(e()); // sceneProblems is empty
  });
  it('layout: Chart is a single node spanning the full card width, height 25 units', () => {
    const s = lay(e())('Surface')[0]!.rect;
    const [c, ...rest] = lay(e())('Chart');
    expect(rest).toEqual([]);
    expect(c!.chart!.kind).toBe('line');
    expect(c!.rect.w).toBe(s.w - 32);
    expect(c!.rect.h).toBe(200);
  });
  it('malformed input does not throw; single point and zeros have no NaN/Infinity', () => {
    for (const series of [undefined, 5, [null, 1, {}], [ser()], [ser(1)], [ser(0, 0)], [el('Series', { values: [NaN, -1, 'x', null, Infinity] })]])
      for (const labels of [undefined, 'x', [], ['a']]) {
        const n = draw(el('LineChart', { labels, series, height: NaN }));
        expect(n.primitive).not.toBe('Fallback');
        for (const { node } of walk(n)) {
          for (const v of node.chart?.series.flatMap((s) => s.values) ?? []) expect(v === null || Number.isFinite(v)).toBe(true);
          for (const v of Object.values(node.props ?? {})) expect(v !== undefined && !Number.isNaN(v)).toBe(true);
        }
        lay(el('LineChart', { labels, series }));
      }
  });
  it('patching LineChart -> AreaChart -> BarChart on the same statement keeps key and primitive, updates chart.kind and justPatched', () => {
    const { first, steps } = patched('LineChart', 'AreaChart', 'BarChart');
    expect(first.chart!.kind).toBe('line');
    expect(steps.map((n) => [n.key, n.primitive, n.chart!.kind, n.justPatched])).toEqual([[first.key, 'Chart', 'area', true], [first.key, 'Chart', 'bar', true]]);
  });
  it('ids remain stable when adding points and series', () => {
    const a = prims(draw(el('LineChart', { labels: ['a', 'b'], series: [ser(1, 2)] })));
    const b = prims(draw(el('LineChart', { labels: ['a', 'b', 'c'], series: [el('Series', { values: [1, 2, 3] }, 's1_2'), ser(1)] })));
    const pb = new Map(b.map((w) => [w.path, w.node.primitive]));
    for (const w of a) expect(pb.get(w.path)).toBe(w.node.primitive);
    expect(b.length).toBeGreaterThan(a.length);
  });
});

describe('RadarChart', () => {
  it('polygon: n Segments close the loop, Dots at vertices, labels positioned via at', () => {
    const n = draw(el('RadarChart', { labels: ['a', 'b', 'c', 'd'], series: [ser(1, 1, 1, 1), ser(0.5, 0.5, 0.5, 0.5)] }));
    expect(prims(n, 'Segment')).toHaveLength(8);
    expect(prims(n, 'Dot')).toHaveLength(8);
    const d = Object.fromEntries(walk(n).map((w) => [w.path.split('/').slice(-3).join('/'), w.node]));
    expect(d['dot/s1_1_1_1/0']!.at![0]).toBeCloseTo(0.5); expect(d['dot/s1_1_1_1/0']!.at![1]).toBeCloseTo(0.1);
    expect(d['dot/s0.5_0.5_0.5_0.5/0']!.at![1]).toBeCloseTo(0.28);
    expect(prims(n, 'Text')).toHaveLength(4);
    lay(el('RadarChart', { labels: ['a', 'b', 'c'], series: [ser(1, 2, 3)] }));
    for (const p of [{}, { labels: 5, series: 7 }, { labels: ['a'], series: [ser(0)] }]) expect(draw(el('RadarChart', p)).primitive).not.toBe('Fallback');
  });
});

describe('PieChart / RadialChart', () => {
  const arcs = (n: VNode) => prims(n, 'Arc').map((w) => w.node.props!);
  it('[1, 1, 2] -> 0–0.25, 0.25–0.5, 0.5–1, tones cycle, legend', () => {
    const n = draw(el('PieChart', { labels: ['a', 'b', 'c'], values: [1, 1, 2] }));
    expect(arcs(n)).toEqual([
      { start: 0, end: 0.25, tone: 'accent', thickness: 1 }, { start: 0.25, end: 0.5, tone: 'neutral', thickness: 1 },
      { start: 0.5, end: 1, tone: 'positive', thickness: 1 },
    ]);
    expect(prims(n, 'Text').map((w) => w.node.props!.text)).toEqual(['a', 'b', 'c']);
  });
  it('thickness: pie 1, donut and RadialChart 0.35; invalid streaming variant falls back to pie', () => {
    const t = (name: string, variant?: unknown) => arcs(draw(el(name, { labels: ['a'], values: [1], variant })))[0]!.thickness;
    expect([t('PieChart', 'pie'), t('PieChart', 'donut'), t('PieChart', 'don'), t('PieChart', 'constructor'), t('RadialChart')]).toEqual([1, 0.35, 1, 1, 0.35]);
  });
  it('layout: all Arcs share one square rect, slices are contiguous, sum = 1', () => {
    for (const name of ['PieChart', 'RadialChart']) {
      const a = lay(el(name, { labels: ['a', 'b', 'c', 'd'], values: [3, 1, 0, 2.5] }))('Arc');
      expect(a).toHaveLength(4);
      for (const x of a) { expect(x.rect).toEqual(a[0]!.rect); expect(x.rect.w).toBe(x.rect.h); expect(x.rect.w).toBeGreaterThan(0); }
      expect(a.at(-1)!.props.end).toBe(1);
      expect(a[0]!.props.start).toBe(0);
      for (let i = 1; i < a.length; i++) expect(a[i]!.props.start).toBe(a[i - 1]!.props.end);
    }
  });
  it('empty, zero, and malformed data: no NaN, does not throw', () => {
    for (const values of [undefined, 'x', [], [0, 0], [NaN, -2, null, 'q', {}], [1]]) {
      const n = draw(el('PieChart', { labels: 7, values }));
      for (const p of arcs(n)) for (const v of Object.values(p)) expect(Number.isFinite(v) || typeof v === 'string').toBe(true);
      lay(el('PieChart', { values }));
    }
  });
  it('arc/<i> ids remain stable while appending', () => {
    const a = prims(draw(el('PieChart', { values: [1, 2] }, 'p'))).map((w) => w.path);
    const b = prims(draw(el('PieChart', { values: [1, 2, 3] }, 'p'))).map((w) => w.path);
    expect(a.filter((p) => p.includes('arc'))).toEqual(['p/sq/pie/arc/0', 'p/sq/pie/arc/1']);
    for (const p of a.filter((x) => !x.includes('leg'))) expect(b).toContain(p);
  });
});

describe('HorizontalBarChart / SingleStackedBarChart', () => {
  it('Bar horizontal: true, width proportional to value', () => {
    const n = draw(el('HorizontalBarChart', { labels: ['a', 'b'], series: [ser(2, 4), ser(1, 0)] }));
    const bars = prims(n, 'Bar').map((w) => w.node);
    expect(bars.map((b) => b.props)).toEqual([
      { value: 0.5, tone: 'accent', horizontal: true }, { value: 0.25, tone: 'neutral', horizontal: true },
      { value: 1, tone: 'accent', horizontal: true }, { value: 0, tone: 'neutral', horizontal: true },
    ]);
    expect(bars.map((b) => b.style!.w)).toEqual(['50%', '25%', '100%', '0%']);
    const w = lay(el('HorizontalBarChart', { labels: ['a', 'b'], series: [ser(2, 4)] }))('Bar').map((b) => b.rect.w);
    expect(w[0]! * 2).toBeCloseTo(w[1]!);
    expect(w[0]).toBeGreaterThan(0);
  });
  it('malformed data and zeros do not throw', () => {
    for (const p of [{}, { labels: ['a'], series: [ser(0)] }, { labels: 3, series: [null, ser(NaN)] }])
      expect(prims(draw(el('HorizontalBarChart', p)), 'Bar').every((b) => Number.isFinite(b.node.props!.value as number))).toBe(true);
  });
  it('SingleStacked: row of proportional Bars, cycling tones, widths sum to 100%', () => {
    const e = el('SingleStackedBarChart', { labels: ['a', 'b', 'c'], values: [1, 1, 2] });
    const bars = prims(draw(e), 'Bar').map((w) => w.node);
    expect(bars.map((b) => b.style!.w)).toEqual(['25%', '25%', '50%']);
    expect(bars.map((b) => [b.props!.tone, b.props!.horizontal])).toEqual([['accent', true], ['neutral', true], ['positive', true]]);
    const w = lay(e)('Bar').map((b) => b.rect.w);
    expect([w[1]! / w[0]!, w[2]! / w[0]!]).toEqual([1, 2]);
    for (const values of [undefined, [], [0, 0], [NaN, 'x', -1]]) expect(draw(el('SingleStackedBarChart', { values })).primitive).not.toBe('Fallback');
  });
});

describe('ScatterChart', () => {
  const pt = (x: unknown, y: unknown) => el('Point', { x, y });
  // series and point componentIds serve as keys in node ids
  const e = (...sets: unknown[][]) => el('ScatterChart', {
    datasets: sets.map((points, i) => el('ScatterSeries', { name: `s${i}`, points: points.map((p, k) => ({ ...(p as El), componentId: `p${k}` })) }, `s${i}`)),
  }, 'sc');
  it('Dots at normalized coordinates (y inverted), series tone, legend', () => {
    const n = draw(e([pt(0, 0), pt(10, 5)], [pt(5, 10)]));
    const d = Object.fromEntries(prims(n, 'Dot').map((w) => [w.path, w.node]));
    expect(d['sc/plot/dot/s0/p0']).toMatchObject({ at: [0, 1], props: { tone: 'accent' } });
    expect(d['sc/plot/dot/s0/p1']!.at).toEqual([1, 0.5]);
    expect(d['sc/plot/dot/s1/p0']).toMatchObject({ at: [0.5, 0], props: { tone: 'neutral' } });
    const leg = walk(n).filter((w) => w.path.includes('series/leg/') && w.node.primitive);
    expect(leg.map((w) => [w.path, w.node.props!.tone ?? w.node.props!.text])).toEqual([
      ['sc/series/leg/s0/m', 'accent'], ['sc/series/leg/s0/n', 'neutral'], ['sc/series/leg/s1/m', 'neutral'], ['sc/series/leg/s1/n', 'neutral']]);
    expect(leg.filter((w) => w.node.primitive === 'Text').map((w) => w.node.props!.text)).toEqual(['s0', 's1']);
  });
  it('layout: Dots at expected positions', () => {
    const dots = lay(e([pt(0, 0), pt(10, 10)]))('Dot');
    const [a, b] = [cx(dots[0]!), cx(dots[1]!)] as [number[], number[]];
    expect(b[0]! - a[0]!).toBeGreaterThan(100); expect(a[1]! - b[1]!).toBeGreaterThan(50);
    expect(a[0]).toBeLessThan(b[0]!);
  });
  it('min-max normalization: x in [10, 20], y in [-5, 5]', () => {
    const d = prims(draw(e([pt(10, -5), pt(20, 5), pt(15, 0)]))).filter((w) => w.node.primitive === 'Dot');
    expect(d.map((w) => w.node.at)).toEqual([[0, 1], [1, 0], [0.5, 0.5]]);
  });
  it('single point, equal x, non-numeric and incomplete Points: no NaN, ids by index', () => {
    const n = draw(e([pt(3, 3)], [pt(1, 1), pt(1, 1), pt('x', 2), el('Point', { x: 1 }), pt(NaN, 1), pt(Infinity, 1)]));
    const dots = prims(n, 'Dot').filter((w) => w.path.startsWith('sc/plot/'));
    expect(dots.map((w) => w.path)).toEqual(['sc/plot/dot/s0/p0', 'sc/plot/dot/s1/p0', 'sc/plot/dot/s1/p1']);
    for (const w of dots) for (const v of w.node.at!) expect(Number.isFinite(v)).toBe(true);
    for (const datasets of [undefined, 5, [null], [el('ScatterSeries', {})]]) expect(draw(el('ScatterChart', { datasets })).primitive).not.toBe('Fallback');
  });
});

// character-by-character stream through the real runtime: paths with a primitive never disappear or change primitive
describe('streaming', () => {
  const PROGRAMS = {
    LineChart: 'root = LineChart(["a","b","c","d","e","f"], [s1, s2])\ns1 = Series("x", [12, 7, 30, 5, 22, 1])\ns2 = Series("y", [3, 40, 8, 120, 9, 17])\n',
    PieChart: 'root = PieChart(["a","b","c","d","e"], [12, 7, 30, 5, 120], "donut")\n',
    ScatterChart: 'root = ScatterChart([a, b])\na = ScatterSeries("A", [p1, p2, p3, p4, p5])\nb = ScatterSeries("B", [q1, q2, q3, q4, q5])\n' +
      [1, 2, 3, 4, 5].map((i) => `p${i} = Point(${i * 12}, ${i * 7})\nq${i} = Point(${40 - i * 3}, ${i * 11})\n`).join(''),
  };
  const L6 = '["a","b","c","d","e","f"]';
  // forward references: a series defined earlier resolves earlier (s2 before s1, different lengths)
  const FORWARD = {
    LineChart: `root = LineChart(${L6}, [s1, s2])\ns2 = Series("y", [3, 40, 8, 120, 9, 17])\ns1 = Series("x", [12, 7])\n`,
    RadarChart: `root = RadarChart(${L6}, [s1, s2])\ns2 = Series("y", [3, 40, 8, 120, 9, 17])\ns1 = Series("x", [12, 7])\n`,
    ScatterChart: 'root = ScatterChart([a, b])\nb = ScatterSeries("B", [q1, q2, q3])\nq1 = Point(5, 6)\nq2 = Point(7, 1)\nq3 = Point(9, 30)\na = ScatterSeries("A", [p1, p2])\np1 = Point(12, 7)\np2 = Point(2, 3)\n',
    HorizontalBarChart: `root = HorizontalBarChart(["a","b"], [s1, s2])\ns2 = Series("y", [3, 40])\ns1 = Series("x", [12, 7])\n`,
    'LineChart null': `root = LineChart(${L6}, [s1])\ns1 = Series("x", [12, null, 7, 5, null, 3])\n`,
  };
  function stream(name: string, src: string, min: number) {
    it(name, () => {
      const rt = createRuntime({ spec: spec as unknown as LibrarySpec, onAction() {} });
      const { ctx } = fakeCtx({ streaming: true });
      let prev = new Map<string, string>();
      let seen = 0;
      for (let i = 1; i <= src.length; i++) {
        const { root } = rt.draw(src.slice(0, i), true);
        if (!root) continue;
        const tree = renderElement(root, ctx);
        const cur = new Map(prims(tree).map((w) => [w.path, w.node.primitive!]));
        for (const [k, p] of prev) expect(cur.get(k), `${k} @${i}`).toBe(p);
        for (const { node } of walk(tree)) for (const v of [...(node.line ?? []), ...(node.at ?? [])]) expect(Number.isFinite(v)).toBe(true);
        seen = Math.max(seen, cur.size);
        prev = cur;
      }
      expect(seen).toBeGreaterThan(min);
      rt.dispose();
    });
  }
  for (const [name, src] of Object.entries(PROGRAMS)) stream(name, src, name === 'ScatterChart' ? 9 : 8);
  for (const [name, src] of Object.entries(FORWARD)) stream(`forward references: ${name}`, src, 4);
});

describe('charts after layout', () => {
  it('LineChart: labels aligned under Chart points (n = 6 and n = 2, width 600), height', () => {
    for (const labels of [['a', 'b', 'c', 'd', 'e', 'f'], ['a', 'b']]) {
      const get = lay(el('LineChart', { labels, series: [ser(...labels.map((_, i) => i + 1))] }, 'lc'), 600);
      const [texts, [chart]] = [get('Text'), get('Chart')];
      expect(texts).toHaveLength(labels.length);
      // Chart.drawChart places point i at (i + 0.5) / n of node width — label sits underneath
      texts.forEach((x, i) => expect(Math.abs(cx(x)[0]! - (chart!.rect.x + ((i + 0.5) / labels.length) * chart!.rect.w))).toBeLessThan(0.5));
    }
    const h = (height?: number) => lay(el('LineChart', { labels: ['a'], series: [ser(1)], height }))('Surface')[0]!.rect.h;
    expect(h(240) - h(80)).toBe(160); // height in px
    expect(h() - h(80)).toBe(120);
  });
  it('LineChart: null is a gap in payload, other values stay in place', () => {
    const n = draw(el('LineChart', { labels: ['a', 'b', 'c', 'd'], series: [ser(1, null, 3, 4)] }, 'lc'));
    expect(prims(n, 'Chart')[0]!.node.chart!.series[0]!.values).toEqual([1, null, 3, 4]);
  });
  it('RadarChart: square area, equal angles and radii, closing Segment ends at Dot 0', () => {
    const get = lay(el('RadarChart', { labels: ['a', 'b', 'c', 'd', 'e'], series: [ser(3, 3, 3, 3, 3)] }, 'r'), 600);
    const dots = get('Dot').map(cx) as [number, number][];
    const c = [0, 1].map((k) => dots.reduce((a, p) => a + p[k]!, 0) / dots.length) as [number, number];
    const ang = dots.map((p) => Math.atan2(p[1] - c[1], p[0] - c[0]));
    const rad = dots.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1]));
    for (let i = 0; i < 5; i++) {
      expect(rad[i]).toBeCloseTo(rad[0]!, 1);
      expect(((ang[(i + 1) % 5]! - ang[i]! + 3 * Math.PI) % (2 * Math.PI)) - Math.PI).toBeCloseTo((2 * Math.PI) / 5, 1);
    }
    const last = get('Segment').find((s) => s.key.endsWith('/4'))!;
    const [mx, my] = cx(last) as [number, number];
    const half = last.rect.w / 2;
    expect(Math.abs(mx + Math.cos(last.rotate!) * half - dots[0]![0])).toBeLessThan(0.5);
    expect(Math.abs(my + Math.sin(last.rotate!) * half - dots[0]![1])).toBeLessThan(0.5);
    expect(get('Surface')[0]!.rect.w).toBe(600);
  });
  it('RadarChart: empty label produces no Text node', () => {
    expect(prims(draw(el('RadarChart', { labels: ['a', '', 'c'], series: [ser(1, 2, 3)] })), 'Text')).toHaveLength(2);
  });
  it('zero data: no zero-sized primitives (except Bar with value 0)', () => {
    const cases: El[] = [
      el('SingleStackedBarChart', { labels: ['a', 'b', 'c'], values: [5, 0, 3] }), el('SingleStackedBarChart', { labels: ['a', 'b'], values: [0, 0] }),
      el('RadarChart', { labels: ['a', 'b', 'c', 'd'], series: [ser(0, 0, 0, 0)] }), el('LineChart', { labels: ['a', 'b'], series: [ser(0, 0)] }),
      el('ScatterChart', { datasets: [el('ScatterSeries', { name: 'n', points: [el('Point', { x: 1, y: 1 }, 'p')] }, 's')] }),
    ];
    for (const c of cases) {
      const { scene } = layoutScene(draw(c), 400, stubKit());
      expect(sceneProblems(scene)).toEqual([]);
      for (const n of scene.nodes) if (!(n.primitive === 'Bar' && n.props.value === 0)) expect([n.key, n.rect.w > 0, n.rect.h > 0]).toEqual([n.key, true, true]);
    }
  });
  it('Pie circle and Radar plot are at most 30 units wide on a wide scene', () => {
    for (const e of [el('PieChart', { values: [1, 2] }), el('RadarChart', { labels: ['a', 'b', 'c'], series: [ser(1, 2, 3)] })]) {
      const { scene } = layoutScene(draw(e), 800, stubKit());
      const s = scene.nodes.filter((n) => n.primitive === 'Arc' || n.primitive === 'Dot').map((n) => n.rect.w);
      expect(Math.max(...s)).toBeLessThanOrEqual(240);
      expect(scene.nodes.filter((n) => n.primitive === 'Arc')[0]?.rect.w ?? 240).toBe(240);
    }
  });
  it('HorizontalBarChart: series Bar keys off componentId rather than position (forward reference)', () => {
    const [s1, s2] = [ser(12, 7), el('Series', { values: [3, 40] }, 'sy')];
    const at = (series: El[]) => new Map(prims(draw(el('HorizontalBarChart', { labels: ['a', 'b'], series }, 'h')), 'Bar').map((w) => [w.path, w.node.props!.value]));
    const before = at([s2]), after = at([s1, s2]);
    for (const [k, v] of before) expect(after.get(k)).toBe(v);
    expect([...after.keys()].some((k) => k.endsWith('/bars/sy'))).toBe(true);
  });
  it('repeated series/dataset: suffix by occurrence count, forward ref before duplicate keeps second path stable', () => {
    const [a, x] = [ser(1, 2), ser(7, 8)];
    const keys = (name: string, props: object) => (primitive: string) => prims(draw(el(name, { labels: ['p', 'q'], ...props }, 'c')), primitive).map((w) => w.path);
    for (const [name, primitive] of [['RadarChart', 'Dot'], ['HorizontalBarChart', 'Bar']] as const) {
      const [before, after] = [keys(name, { series: [a, a] })(primitive), keys(name, { series: [x, a, a] })(primitive)];
      expect(before.some((p) => p.includes('~2')), name).toBe(true);
      for (const p of before) expect(after, `${name} ${p}`).toContain(p);
    }
    const [pa, px] = [el('Point', { x: 1, y: 2 }, 'pa'), el('Point', { x: 3, y: 4 }, 'px')];
    const sc = (pts: El[]) => prims(draw(el('ScatterChart', { datasets: [el('ScatterSeries', { points: pts }, 'ss')] }, 'c')), 'Dot').map((w) => w.path);
    expect(sc([pa, pa])).toEqual(['c/plot/dot/ss/pa', 'c/plot/dot/ss/pa~2']);
    for (const p of sc([pa, pa])) expect(sc([px, pa, pa])).toContain(p);
  });
  it('Pie/Radial stay inside the card on narrow widths', () => {
    for (const name of ['PieChart', 'RadialChart']) {
      const a = lay(el(name, { labels: ['a', 'b'], values: [1, 2] }), 240)('Arc')[0]!.rect;
      expect(a.x).toBeGreaterThanOrEqual(16); expect(a.x + a.w).toBeLessThanOrEqual(240 - 16); expect(a.w).toBe(a.h);
    }
  });
});

// axis labels are never narrower than their text, stay within scene bounds, and never overlap adjacent visible labels
describe('axis labels: width, bounds, thinning', () => {
  const blueprint = { tokens: { ...stubKit().tokens }, measure: createMeasure(JSON.parse(fs.readFileSync('kits/atelier.metrics.json', 'utf8')) as KitMetrics) };
  const kitsUnderTest = { blueprint, stub: stubKit() };
  const labs = { short: (i: number) => `P${i}`, mid: (i: number) => `Mon ${i + 1}`, long: (i: number) => `Category ${i + 1} long` };
  const progs: Record<string, (l: string, v: string) => string> = {
    BarChart: (l, v) => `root = BarChart(${l}, [Series("s", ${v}), Series("t", ${v})])`,
    LineChart: (l, v) => `root = LineChart(${l}, [Series("s", ${v}), Series("t", ${v})])`,
    AreaChart: (l, v) => `root = AreaChart(${l}, [Series("s", ${v})])`,
    RadarChart: (l, v) => `root = RadarChart(${l}, [Series("s", ${v})])`,
    HorizontalBarChart: (l, v) => `root = HorizontalBarChart(${l}, [Series("s", ${v}), Series("t", ${v})])`,
    PieChart: (l, v) => `root = PieChart(${l}, ${v})`,
    RadialChart: (l, v) => `root = RadialChart(${l}, ${v})`,
    SingleStackedBarChart: (l, v) => `root = SingleStackedBarChart(${l}, ${v})`,
  };
  const scene = (src: string, w: number, kit = stubKit()) => { const c = createCore(); c.setKit(kit); c.reset(src); return c.layout(w); };
  for (const [kn, kit] of Object.entries(kitsUnderTest)) for (const [name, prog] of Object.entries(progs)) it(`${name} @${kn}: 240/320/720/1280 × 3/6/12/24 points`, () => {
    for (const w of [240, 320, 720, 1280]) for (const n of [3, 6, 12, 24]) for (const [ln, lab] of Object.entries(labs)) {
      const ls = JSON.stringify(Array.from({ length: n }, (_, i) => lab(i))), vs = JSON.stringify(Array.from({ length: n }, (_, i) => i + 1));
      const s = scene(prog(ls, vs), w, kit);
      const ts = s.nodes.filter((x) => x.primitive === 'Text' && x.props.text);
      const at = `${name} ${w} ${n} ${ln}`;
      for (const t of ts) {
        const nat = kit.measure(String(t.props.style), String(t.props.text), Infinity);
        // HorizontalBarChart shares a 96 px label column: labels wrap on words, no narrower than the longest word
        const need = name === 'HorizontalBarChart' ? Math.max(...String(t.props.text).split(' ').map((x) => kit.measure('caption', x, Infinity).w)) : nat.w;
        expect(t.rect.w, `${at} ${t.props.text} narrower than text`).toBeGreaterThanOrEqual(need - 0.01); // rect rounded to 0.01
        if (name !== 'HorizontalBarChart') expect(t.rect.h, `${at} ${t.props.text} wrapped`).toBeLessThan(nat.h * 1.5); // HBar labels stretch to row height
        expect(t.rect.x, `${at} ${t.props.text} out of bounds`).toBeGreaterThanOrEqual(-0.005);
        expect(t.rect.x + t.rect.w, `${at} ${t.props.text} out of bounds`).toBeLessThanOrEqual(w + 0.005);
      }
      ts.forEach((a, i) => ts.slice(i + 1).forEach((b) => {
        const x = a.rect, y = b.rect;
        expect(x.x < y.x + y.w && y.x < x.x + x.w && x.y < y.y + y.h && y.y < x.y + x.h, `${at} ${a.props.text} x ${b.props.text}`).toBe(false);
      }));
    }
  });
  it('card case: 6 months at 720 — "Nov", "Feb", "Mar" stay single-line and no narrower than text', () => {
    const months = JSON.stringify(['Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar']);
    const s = scene(`root = LineChart(${months}, [Series("a", [4.2, 4.6, 5.4, 5.6, 5.9, 6.3])])`, 720, blueprint);
    for (const m of ['Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar']) {
      const t = s.nodes.find((x) => x.props.text === m)!;
      const nat = blueprint.measure('caption', m, Infinity);
      expect(t.rect.w).toBeGreaterThanOrEqual(nat.w);
      expect(t.rect.h).toBeCloseTo(nat.h, 1);
    }
  });
  it('thinning: first label visible, hidden labels are nodes with empty text (keys stay stable)', () => {
    const ls = JSON.stringify(Array.from({ length: 24 }, (_, i) => `Month ${i + 1}`));
    const s = scene(`root = LineChart(${ls}, [Series("s", ${JSON.stringify(Array.from({ length: 24 }, (_, i) => i))})])`, 240, blueprint);
    const lbl = s.nodes.filter((x) => x.key.startsWith('root/labels/'));
    expect(lbl).toHaveLength(24);
    expect(lbl[0]!.props.text).toBe('Month 1');
    expect(lbl.filter((x) => x.props.text === '').length).toBeGreaterThan(10);
  });
});

describe('HorizontalBarChart: shared label column, accurate bar lengths', () => {
  const bars = (src: string, w: number, kit = stubKit()) => { const c = createCore(); c.setKit(kit); c.reset(src); return c.layout(w).nodes.filter((n) => n.primitive === 'Bar'); };
  const ed = { tokens: { ...stubKit().tokens }, measure: createMeasure(JSON.parse(fs.readFileSync('kits/atelier.metrics.json', 'utf8')) as KitMetrics) };
  it('long label: all bars share the same x, larger value is never shorter', () => {
    for (const kit of [stubKit(), ed]) {
      const b = bars('root = HorizontalBarChart(["Customer support escalations", "Sales"], [Series("Tickets", [100, 60])])', 320, kit);
      expect(b[0]!.rect.x).toBe(b[1]!.rect.x);
      expect(b[0]!.rect.w).toBeGreaterThan(b[1]!.rect.w);
    }
  });
  it('equal values produce equal bars starting at the same x', () => {
    for (const kit of [stubKit(), ed]) {
      const b = bars('root = HorizontalBarChart(["Customer support", "Sales", "Engineering and research"], [Series("s", [40, 40, 40])])', 720, kit);
      expect(new Set(b.map((n) => n.rect.x)).size).toBe(1);
      expect(new Set(b.map((n) => n.rect.w)).size).toBe(1);
    }
  });
});

describe('BarChart: labels arranged as an at-positioned strip', () => {
  const sc = (src: string, w: number, kit = stubKit()) => { const c = createCore(); c.setKit(kit); c.reset(src); return c.layout(w); };
  const ed = { tokens: { ...stubKit().tokens }, measure: createMeasure(JSON.parse(fs.readFileSync('kits/atelier.metrics.json', 'utf8')) as KitMetrics) };
  const check = (src: string, w: number, kit: ReturnType<typeof stubKit>) => {
    const s = sc(src, w, kit);
    const ls = s.nodes.filter((n) => /\/labels\/\d+$/.test(n.key));
    expect(ls.length).toBeGreaterThan(0);
    const vis = ls.filter((n) => n.props.text);
    for (const n of vis) {
      const nat = kit.measure('caption', String(n.props.text), Infinity);
      expect(n.rect.w).toBeGreaterThanOrEqual(nat.w - 0.01);
      expect(n.rect.h).toBeLessThan(nat.h * 1.5);
      expect(n.rect.x).toBeGreaterThanOrEqual(0);
      expect(n.rect.x + n.rect.w).toBeLessThanOrEqual(w);
    }
    return vis;
  };
  const months = JSON.stringify(Array.from({ length: 12 }, (_, i) => `Month ${i + 1}`));
  it('12 months at 240/320/375/720; five tiers at 240/320; chartRevenue at 240..1280', () => {
    for (const kit of [stubKit(), ed]) {
      for (const w of [240, 320, 375, 720]) check(`root = BarChart(${months}, [Series("s", [${Array(12).fill(1)}])])`, w, kit);
      for (const w of [240, 320]) check('root = BarChart(["Free", "Starter", "Business", "Enterprise", "Custom"], [Series("s", [1, 2, 3, 4, 5])])', w, kit);
      for (const w of [240, 320, 375, 600, 720, 1280]) check('root = Stack([Card([BarChart(["Free", "Starter", "Business", "Enterprise"], [Series("s", [1, 2, 3, 4])])])])', w, kit);
    }
  });
  it('gap between visible labels on a strip is at least space/2', () => {
    for (const kit of [stubKit(), ed]) {
      const vis = check(`root = BarChart(${months}, [Series("s", [${Array(12).fill(1)}])])`, 240, kit);
      expect(vis.length).toBeLessThan(12);
      vis.slice(1).forEach((b, i) => expect(vis[i]!.rect.x + vis[i]!.rect.w + kit.tokens.space / 2).toBeLessThanOrEqual(b.rect.x + 0.005));
    }
  });
});

describe('label thinning: uniform step', () => {
  const kit = stubKit();
  const run = (n: number, w: number) => {
    const ls = JSON.stringify(Array.from({ length: n }, (_, i) => `Wk ${i + 1}`));
    const c = createCore(); c.setKit(kit); c.reset(`root = LineChart(${ls}, [Series("s", [${Array.from({ length: n }, (_, i) => i)}])])`);
    return c.layout(w).nodes.filter((x) => x.key.startsWith('root/labels/')).map((x) => !!x.props.text);
  };
  const idx = (v: boolean[]) => v.flatMap((b, i) => (b ? [i] : []));
  it('step between visible labels is uniform (excluding last), visible count is monotonic with width', () => {
    for (const n of [12, 26]) {
      let prev = 0;
      for (let w = 240; w <= 1280; w += 8) {
        const v = idx(run(n, w));
        const body = v.length > 1 && v[v.length - 1] !== (v.length - 1) * (v[1]! - v[0]!) ? v.slice(0, -1) : v;
        body.slice(1).forEach((x, i) => expect(x - body[i]!, `${n}@${w}`).toBe(body[1]! - body[0]!));
        expect(v.length, `${n}@${w}`).toBeGreaterThanOrEqual(prev);
        prev = v.length;
      }
    }
  }, 60_000); // ~260 layouts: can take >5s under load
  it('stream: appending labels one by one causes fewer than 25 hides (greedy thinning caused 32)', () => {
    let prev: boolean[] = [], hides = 0;
    for (let n = 2; n <= 24; n++) {
      const v = run(n, 240);
      v.forEach((b, i) => { if (prev[i] && !b) hides++; });
      prev = v;
    }
    expect(hides).toBeLessThan(25);
  });
  it('measure call count: one call per label', () => {
    let calls = 0;
    const k = { tokens: kit.tokens, measure: (...a: Parameters<typeof kit.measure>) => { calls++; return kit.measure(...a); } };
    const c = createCore(); c.setKit(k);
    c.reset(`root = LineChart(${JSON.stringify(Array.from({ length: 24 }, (_, i) => `L${i}`))}, [Series("s", [${Array.from({ length: 24 }, (_, i) => i)}])])`);
    c.layout(720);
    expect(calls).toBe(24); // one measurement per label
  });
});

// Line and Area label strips use the same at-positioned labels as BarChart (thinned in layout)
describe('LineChart/AreaChart: dense week labels', () => {
  const ed = { tokens: { ...stubKit().tokens }, measure: createMeasure(JSON.parse(fs.readFileSync('kits/atelier.metrics.json', 'utf8')) as KitMetrics) };
  const weeks = (n: number) => Array.from({ length: n }, (_, i) => `W${((39 + i) % 52) + 1}`); // W40..W52, W1..W13 for n = 26
  const prog = (name: string, n: number) => `root = ${name}(${JSON.stringify(weeks(n))}, [Series("s", [${Array.from({ length: n }, (_, i) => i)}])])`;
  const labels = (name: string, n: number, w: number, kit: ReturnType<typeof stubKit>) => {
    const c = createCore(); c.setKit(kit); c.reset(prog(name, n));
    return c.layout(w).nodes.filter((x) => /^root\/labels\/\d+$/.test(x.key));
  };
  for (const name of ['LineChart', 'AreaChart']) {
    it(`${name}: 26 labels at 375/720 — visible gap >= 2 px, uniform step, keys preserved`, () => {
      for (const kit of [stubKit(), ed]) for (const w of [375, 720]) {
        const all = labels(name, 26, w, kit), vis = all.filter((x) => x.props.text);
        expect(all, `${name} ${w}`).toHaveLength(26);
        expect(vis.length).toBeGreaterThan(1);
        expect(vis.length).toBeLessThan(26 + (w === 720 && kit === ed ? 0 : 1));
        vis.slice(1).forEach((b, i) => expect(b.rect.x - (vis[i]!.rect.x + vis[i]!.rect.w), `${name} ${w}`).toBeGreaterThanOrEqual(2));
        const idx = vis.map((x) => all.indexOf(x)), step = idx[1]! - idx[0]!;
        const body = idx[idx.length - 1] === (idx.length - 1) * step ? idx : idx.slice(0, -1); // last label may be off-step if it does not overlap
        body.slice(1).forEach((x, i) => expect(x - body[i]!).toBe(step));
        expect(idx[0]).toBe(0);
      }
    });
    it(`${name}: few labels — all visible`, () => {
      for (const kit of [stubKit(), ed]) for (const w of [375, 720]) {
        const all = labels(name, 4, w, kit);
        expect(all.map((x) => x.props.text)).toEqual(weeks(4));
      }
    });
    it(`${name}: char-by-char stream has 0 stability violations`, () => {
      const p = prog(name, 26);
      for (const w of [375, 720]) expect(streamCheck(p, cut(p, 1), { width: w }).viol).toEqual([]);
    });
  }
  it('charts-heavy char-by-char: charts with labels do not flicker', () => {
    const p = fs.readFileSync('playground/streams/charts-heavy.jsonl', 'utf8').trim().split('\n').map((l) => (JSON.parse(l) as { chunk: string }).chunk).join('');
    for (const ghosts of [true, false]) expect(streamCheck(p, cut(p, 1), { width: 375, ghosts }).viol, `ghosts ${ghosts}`).toEqual([]);
  }, 120000);
});

// stacked charts, axis labels, legend, right-aligned numeric Table columns
describe('stacked charts, axis labels, legend', () => {
  const prog = (name: string, variant: string) => `root = ${name}(["a","b","c"], [s1, s2], "${variant}", "Month", "Revenue")\ns1 = Series("X", [10, 20, 30])\ns2 = Series("Y", [5, 10, 15])\n`;
  const scene = (p: string, w = 400) => { const c = createCore(); c.reset(p); const s = c.layout(w); expect(sceneProblems(s)).toEqual([]); return s; };
  const bars = (p: string, w?: number) => scene(p, w).nodes.filter((n) => n.primitive === 'Bar');
  const chart = (p: string) => scene(p).nodes.filter((n) => n.primitive === 'Chart');
  it('BarChart stacked: single Chart node, stacked variant, series and labels in payload, axis labels as Text', () => {
    const [c, ...rest] = chart(prog('BarChart', 'stacked'));
    expect(rest).toEqual([]);
    expect(bars(prog('BarChart', 'stacked'))).toEqual([]);
    expect(c!.chart).toEqual({
      kind: 'bar', variant: 'stacked', labels: ['a', 'b', 'c'], xLabel: 'Month', yLabel: 'Revenue',
      series: [{ name: 'X', values: [10, 20, 30] }, { name: 'Y', values: [5, 10, 15] }],
    });
  });
  it('BarChart grouped is the default variant; unknown variant falls back safely', () => {
    expect(chart(prog('BarChart', 'grouped'))[0]!.chart!.variant).toBe('grouped');
    expect(chart(prog('BarChart', 'natural'))[0]!.chart!.variant).toBe('grouped');
  });
  it('patching BarChart -> LineChart on the same statement keeps key and primitive, updates chart.kind', () => {
    const { first, steps: [line] } = patched('BarChart', 'LineChart');
    expect([first.chart!.kind, line!.key, line!.primitive, line!.chart!.kind, line!.justPatched]).toEqual(['bar', first.key, 'Chart', 'line', true]);
    expect(chart(prog('AreaChart', 'linear'))[0]!.chart!.kind).toBe('area');
  });
  it('HorizontalBarChart stacked: segments on one row, total length is the sum', () => {
    const b = bars(prog('HorizontalBarChart', 'stacked'));
    const [s1, s2] = [b.filter((n) => n.key.endsWith('s1')), b.filter((n) => n.key.endsWith('s2'))];
    for (let i = 0; i < 3; i++) { expect(s1[i]!.rect.y).toBeCloseTo(s2[i]!.rect.y, 1); expect(s1[i]!.rect.x + s1[i]!.rect.w).toBeCloseTo(s2[i]!.rect.x, 0); }
    expect((s1[0]!.rect.w + s2[0]!.rect.w) / (s1[2]!.rect.w + s2[2]!.rect.w)).toBeCloseTo(15 / 45, 2);
  });
  it('stacked: zero values remain in payload', () => {
    const c = chart('root = BarChart(["a","b"], [s1, s2], "stacked")\ns1 = Series("X", [10, 0])\ns2 = Series("Y", [0, 10])\n')[0]!;
    expect(c.chart!.series.map((x) => x.values)).toEqual([[10, 0], [0, 10]]);
  });
  it('HorizontalBarChart stacked: segment spans full row height, zero value has zero width', () => {
    const b = bars('root = HorizontalBarChart(["a","b"], [s1, s2], "stacked")\ns1 = Series("X", [10, 0])\ns2 = Series("Y", [0, 10])\n');
    expect(b.map((n) => n.rect.w > 1)).toEqual([true, false, false, true]);
    expect(b.map((n) => n.rect.h)).toEqual([36, 36, 36, 36]); // two-series row: 2.5 * 2 - 0.5 = 4.5 units
  });
  it('HorizontalBarChart: switching grouped -> stacked after bars shifts nothing upward except the bars themselves', () => {
    const p = 'root = HorizontalBarChart(["a","b","c"], [Series("X", [1, 2, 3]), Series("Y", [3, 2, 1])], "stacked")\n';
    expect(streamCheck(p, cut(p, 1), { width: 400 }).maxUp).toBe(0);
  });
  it('BarChart with inline Series: grouped -> stacked char-by-char has 0 violations', () => {
    const p = 'root = BarChart(["a","b","c"], [Series("X", [1, 2, 3]), Series("Y", [3, 2, 1])], "stacked", "x", "y")\n';
    for (const ghosts of [true, false]) expect(streamCheck(p, cut(p, 1), { ghosts }).viol).toEqual([]);
  });
  it('Chart key is identical in grouped and stacked variants', () => {
    const k = (v: string) => chart(prog('BarChart', v)).map((n) => n.key);
    expect(k('stacked')).toEqual(k('grouped'));
    expect(k('stacked')).toHaveLength(1);
  });
  for (const name of ['BarChart', 'HorizontalBarChart', 'LineChart'])
    for (const w of [320, 720, 1280]) it(`${name} @${w}: axis labels and legend are placed inside scene bounds`, () => {
      const s = scene(prog(name, name === 'LineChart' ? 'linear' : 'stacked'), w);
      const text = (t: string) => s.nodes.find((n) => n.primitive === 'Text' && n.props.text === t)!;
      const [x, y] = [text('Month'), text('Revenue')];
      expect(x && y).toBeTruthy();
      expect(Math.abs(x.rect.x + x.rect.w / 2 - w / 2)).toBeLessThan(2);
      const plot = Math.min(...s.nodes.filter((n) => n.primitive === 'Chart' || n.primitive === 'Bar').map((n) => n.rect.y));
      expect(y.rect.y + y.rect.h).toBeLessThanOrEqual(plot);
      const leg = s.nodes.filter((n) => n.key.includes('series/'));
      expect(leg.filter((n) => n.primitive === 'Dot').map((n) => n.props.tone)).toEqual(['accent', 'neutral']);
      expect(leg.filter((n) => n.primitive === 'Text').map((n) => n.props.text)).toEqual(['X', 'Y']);
      expect(x.rect.y).toBeGreaterThan(plot);
      for (const n of [x, y, ...leg]) { expect(n.rect.x).toBeGreaterThanOrEqual(0); expect(n.rect.x + n.rect.w).toBeLessThanOrEqual(w); }
    });
  it('single series omits legend', () => {
    const s = scene('root = BarChart(["a"], [s1])\ns1 = Series("X", [1])\n');
    expect(s.nodes.some((n) => n.key.includes('series'))).toBe(false);
  });
  it('char-by-char stream (stacked + xLabel/yLabel): 0 stability violations', () => {
    const p = prog('BarChart', 'stacked');
    for (const w of [320, 720]) expect(streamCheck(p, cut(p, 1), { width: w }).viol).toEqual([]);
  }, 60000);
  it('replay maxUp does not regress from baseline', () => {
    const base: Record<string, number> = { 'charts-heavy': 178.64, 'support-dashboard': 0, table: 0 };
    for (const [n, up] of Object.entries(base)) {
      const ch = fs.readFileSync(`playground/streams/${n}.jsonl`, 'utf8').trim().split('\n').map((l) => (JSON.parse(l) as { chunk: string }).chunk);
      const r = streamCheck(ch.join(''), ch, { width: 400 });
      expect(r.viol, n).toEqual([]);
      expect(r.maxUp, n).toBeLessThanOrEqual(up + 0.01);
    }
  });
});

describe('Table: right-aligned numeric column', () => {
  const p = 'root = Table([Col("Name", ["a", "bbb", "cc"]), Col("Salary", [1, 22, 333], "number")])\n';
  const right = (s: Scene, col: string) => s.nodes.filter((n) => n.primitive === 'Text' && new RegExp(`/${col}/0$`).test(n.key)).map((n) => n.rect.x + n.rect.w);
  for (const w of [320, 720]) it(`right edges of cells and header align @${w}`, () => {
    const c = createCore(); c.reset(p);
    const s = c.layout(w);
    expect(sceneProblems(s)).toEqual([]);
    const r = right(s, 'root\\.1');
    expect(r).toHaveLength(4);
    for (const v of r) expect(v).toBeCloseTo(r[0]!, 1);
    expect(r[0]).toBeCloseTo(w - 16, 0);
  });
  it('char-by-char stream: 0 stability violations', () => expect(streamCheck(p, cut(p, 1), { width: 400 }).viol).toEqual([]));
  it('numeric column from @Each(Tag) with data after root: 0 violations for cut 1 and 7, ghosts true/false', () => {
    const q = 'root = Table([Col("A", ["x","y","z"]), Col("N", @Each(rows, "r", Tag(r.n)), "number")])\nrows = [{n: "1"}, {n: "2"}, {n: "3"}]\n';
    for (const ghosts of [true, false]) for (const n of [1, 7]) expect(streamCheck(q, cut(q, n), { ghosts }).viol, `${ghosts} ${n}`).toEqual([]);
  });
});
