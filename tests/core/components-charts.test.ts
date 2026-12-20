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
// у каждой серии свой componentId: он — ключ в id узлов
const ser = (...values: unknown[]) => el('Series', { values }, `s${values.join('_')}`);
const labels5 = ['a', 'b', 'c', 'd', 'e'];

describe('реестр', () => {
  it('11 компонентов без Fallback', () => {
    for (const name of NAMES) {
      expect(Object.hasOwn(registry, name), name).toBe(true);
      expect(renderElement(el(name, {}), fakeCtx().ctx).primitive).not.toBe('Fallback');
    }
  });
  it('Slice, ScatterSeries, Point — пустые контейнеры', () => {
    for (const n of ['Slice', 'ScatterSeries', 'Point']) expect(prims(draw(el(n, { value: 1 })))).toEqual([]);
  });
});

describe('LineChart / AreaChart', () => {
  const e = (name = 'LineChart') => el(name, { labels: labels5, series: [ser(1, 2, 3, 4, 5), ser(5, 4, 3, 2, 1)] }, 'lc');
  it('2 серии × 5 точек: 8 Segment, 10 Dot, tone серии, y инвертирован и нормирован на максимум', () => {
    for (const name of ['LineChart', 'AreaChart']) {
      const n = draw(e(name));
      expect(prims(n, 'Segment')).toHaveLength(8);
      expect(prims(n, 'Dot')).toHaveLength(10);
    }
    const n = draw(e());
    const by = Object.fromEntries(walk(n).map((w) => [w.path, w.node]));
    expect(by['lc/plot/dot/s1_2_3_4_5/0']).toMatchObject({ at: [0, 0.8], props: { tone: 'accent' } });
    expect(by['lc/plot/dot/s1_2_3_4_5/4']!.at).toEqual([1, 0]);
    expect(by['lc/plot/dot/s5_4_3_2_1/0']).toMatchObject({ at: [0, 0], props: { tone: 'neutral' } });
    expect(by['lc/plot/seg/s5_4_3_2_1/3']).toMatchObject({ line: [0.75, 0.6, 1, 0.8], props: { tone: 'neutral' } });
    expect(prims(n, 'Divider')).toHaveLength(1);
    expect(prims(n, 'Text').map((w) => w.node.text!.text)).toEqual(labels5);
  });
  it('значения около ±1e308: hi − lo не переполняется — точки на нижнем крае, середине и верхнем, без NaN', () => {
    const e = el('LineChart', { labels: ['a', 'b', 'c'], series: [ser(-1e308, 0, 1e308)] }, 'lc');
    lay(e); // sceneProblems пуст
    expect(walk(draw(e)).filter((w) => w.node.at && w.node.primitive === 'Dot').map((w) => w.node.at![1])).toEqual([1, 0.5, 0]);
  });
  it('отрицательные значения: базовая линия min(0, min), точки внутри области, порядок по высоте, нулевая линия между ними', () => {
    const get = lay(el('LineChart', { labels: ['a', 'b', 'c', 'd'], series: [ser(-4, 0, 2, 4)] }, 'lc'));
    const dots = get('Dot');
    const y = dots.map((d) => cx(d)[1]!);
    expect(y[0]! > y[1]! && y[1]! > y[2]! && y[2]! > y[3]!).toBe(true); // выше значение — выше точка (меньше y)
    const by = Object.fromEntries(walk(draw(el('LineChart', { labels: ['a', 'b', 'c', 'd'], series: [ser(-4, 0, 2, 4)] }, 'lc'))).map((w) => [w.path, w.node]));
    expect(by['lc/plot/dot/s-4_0_2_4/0']!.at![1]).toBe(1); // минимум — на нижнем краю, не прижат к 0
    expect(by['lc/plot/dot/s-4_0_2_4/1']!.at![1]).toBe(0.5); // нулевая линия — между отрицательным и положительным
    expect(by['lc/plot/dot/s-4_0_2_4/3']!.at![1]).toBe(0);
    // только положительные — как раньше (минимум 0 внизу)
    const pos = Object.fromEntries(walk(draw(el('LineChart', { labels: ['a', 'b'], series: [ser(0, 5)] }, 'lc'))).map((w) => [w.path, w.node]));
    expect([pos['lc/plot/dot/s0_5/0']!.at![1], pos['lc/plot/dot/s0_5/1']!.at![1]]).toEqual([1, 0]);
  });
  it('раскладка: конец отрезка i = центр Dot i+1, Dot внутри области графика', () => {
    const get = lay(e());
    const segs = get('Segment'), dots = get('Dot');
    expect(segs).toHaveLength(8);
    for (const s of segs) {
      const [, sk, si] = /seg\/(.+)\/(\d+)$/.exec(s.key)!;
      const a = s.rotate ?? 0, half = s.rect.w / 2, [mx, my] = cx(s) as [number, number];
      const end = [mx + Math.cos(a) * half, my + Math.sin(a) * half];
      const d = dots.find((n) => n.key.endsWith(`dot/${sk}/${Number(si) + 1}`))!;
      expect(Math.abs(end[0]! - cx(d)[0]!)).toBeLessThan(0.5);
      expect(Math.abs(end[1]! - cx(d)[1]!)).toBeLessThan(0.5);
    }
    // область графика = Surface минус pad 2 (16 px), высота 25 единиц
    const s = lay(e())('Surface')[0]!.rect;
    for (const d of dots) {
      expect(d.rect.x).toBeGreaterThanOrEqual(s.x + 16); expect(d.rect.x + d.rect.w).toBeLessThanOrEqual(s.x + s.w - 16);
      expect(d.rect.y).toBeGreaterThanOrEqual(s.y + 16); expect(d.rect.y + d.rect.h).toBeLessThanOrEqual(s.y + 16 + 200);
    }
  });
  it('мусор не бросает; одна точка и нули — без NaN/Infinity', () => {
    for (const series of [undefined, 5, [null, 1, {}], [ser()], [ser(1)], [ser(0, 0)], [el('Series', { values: [NaN, -1, 'x', null, Infinity] })]])
      for (const labels of [undefined, 'x', [], ['a']]) {
        const n = draw(el('LineChart', { labels, series, height: NaN }));
        expect(n.primitive).not.toBe('Fallback');
        for (const { node } of walk(n)) {
          for (const v of [...(node.line ?? []), ...(node.at ?? [])]) expect(Number.isFinite(v)).toBe(true);
          for (const v of Object.values(node.props ?? {})) expect(v !== undefined && !Number.isNaN(v)).toBe(true);
        }
        lay(el('LineChart', { labels, series }));
      }
  });
  it('id стабильны при добавлении точки и серии; Segment только прибавляются', () => {
    const a = prims(draw(el('LineChart', { labels: ['a', 'b'], series: [ser(1, 2)] })));
    const b = prims(draw(el('LineChart', { labels: ['a', 'b', 'c'], series: [el('Series', { values: [1, 2, 3] }, 's1_2'), ser(1)] })));
    const pb = new Map(b.map((w) => [w.path, w.node.primitive]));
    for (const w of a) expect(pb.get(w.path)).toBe(w.node.primitive);
    expect(b.length).toBeGreaterThan(a.length);
  });
});

describe('RadarChart', () => {
  it('многоугольник: n Segment замыкают контур, Dot в вершинах, подписи at', () => {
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
  it('[1, 1, 2] → 0–0.25, 0.25–0.5, 0.5–1, tone по кругу, легенда', () => {
    const n = draw(el('PieChart', { labels: ['a', 'b', 'c'], values: [1, 1, 2] }));
    expect(arcs(n)).toEqual([
      { start: 0, end: 0.25, tone: 'accent', thickness: 1 }, { start: 0.25, end: 0.5, tone: 'neutral', thickness: 1 },
      { start: 0.5, end: 1, tone: 'positive', thickness: 1 },
    ]);
    expect(prims(n, 'Text').map((w) => w.node.props!.text)).toEqual(['a', 'b', 'c']);
  });
  it('thickness: pie 1, donut и RadialChart 0.35; мусорный variant (стрим) — pie', () => {
    const t = (name: string, variant?: unknown) => arcs(draw(el(name, { labels: ['a'], values: [1], variant })))[0]!.thickness;
    expect([t('PieChart', 'pie'), t('PieChart', 'donut'), t('PieChart', 'don'), t('PieChart', 'constructor'), t('RadialChart')]).toEqual([1, 0.35, 1, 1, 0.35]);
  });
  it('раскладка: все Arc в одном квадратном rect, доли состыкованы, сумма = 1', () => {
    for (const name of ['PieChart', 'RadialChart']) {
      const a = lay(el(name, { labels: ['a', 'b', 'c', 'd'], values: [3, 1, 0, 2.5] }))('Arc');
      expect(a).toHaveLength(4);
      for (const x of a) { expect(x.rect).toEqual(a[0]!.rect); expect(x.rect.w).toBe(x.rect.h); expect(x.rect.w).toBeGreaterThan(0); }
      expect(a.at(-1)!.props.end).toBe(1);
      expect(a[0]!.props.start).toBe(0);
      for (let i = 1; i < a.length; i++) expect(a[i]!.props.start).toBe(a[i - 1]!.props.end);
    }
  });
  it('пустые, нулевые и мусорные данные: без NaN, не бросает', () => {
    for (const values of [undefined, 'x', [], [0, 0], [NaN, -2, null, 'q', {}], [1]]) {
      const n = draw(el('PieChart', { labels: 7, values }));
      for (const p of arcs(n)) for (const v of Object.values(p)) expect(Number.isFinite(v) || typeof v === 'string').toBe(true);
      lay(el('PieChart', { values }));
    }
  });
  it('id arc/<i> стабильны при дописывании', () => {
    const a = prims(draw(el('PieChart', { values: [1, 2] }, 'p'))).map((w) => w.path);
    const b = prims(draw(el('PieChart', { values: [1, 2, 3] }, 'p'))).map((w) => w.path);
    expect(a.filter((p) => p.includes('arc'))).toEqual(['p/sq/pie/arc/0', 'p/sq/pie/arc/1']);
    for (const p of a.filter((x) => !x.includes('leg'))) expect(b).toContain(p);
  });
});

describe('HorizontalBarChart / SingleStackedBarChart', () => {
  it('Bar horizontal: true, ширина пропорциональна значению', () => {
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
  it('мусор и нули не бросают', () => {
    for (const p of [{}, { labels: ['a'], series: [ser(0)] }, { labels: 3, series: [null, ser(NaN)] }])
      expect(prims(draw(el('HorizontalBarChart', p)), 'Bar').every((b) => Number.isFinite(b.node.props!.value as number))).toBe(true);
  });
  it('SingleStacked: ряд Bar по долям, tone по кругу, сумма ширин 100%', () => {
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
  // componentId серий и точек — ключи в id узлов
  const e = (...sets: unknown[][]) => el('ScatterChart', {
    datasets: sets.map((points, i) => el('ScatterSeries', { name: `s${i}`, points: points.map((p, k) => ({ ...(p as El), componentId: `p${k}` })) }, `s${i}`)),
  }, 'sc');
  it('Dot в нормированных точках (y инвертирован), tone серии, легенда', () => {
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
  it('раскладка: Dot в ожидаемых местах', () => {
    const dots = lay(e([pt(0, 0), pt(10, 10)]))('Dot');
    const [a, b] = [cx(dots[0]!), cx(dots[1]!)] as [number[], number[]];
    expect(b[0]! - a[0]!).toBeGreaterThan(100); expect(a[1]! - b[1]!).toBeGreaterThan(50);
    expect(a[0]).toBeLessThan(b[0]!);
  });
  it('нормировка min-max: x в [10, 20], y в [-5, 5]', () => {
    const d = prims(draw(e([pt(10, -5), pt(20, 5), pt(15, 0)]))).filter((w) => w.node.primitive === 'Dot');
    expect(d.map((w) => w.node.at)).toEqual([[0, 1], [1, 0], [0.5, 0.5]]);
  });
  it('одна точка, одинаковые x, нечисловые и недописанные Point — без NaN, id по индексу', () => {
    const n = draw(e([pt(3, 3)], [pt(1, 1), pt(1, 1), pt('x', 2), el('Point', { x: 1 }), pt(NaN, 1), pt(Infinity, 1)]));
    const dots = prims(n, 'Dot').filter((w) => w.path.startsWith('sc/plot/'));
    expect(dots.map((w) => w.path)).toEqual(['sc/plot/dot/s0/p0', 'sc/plot/dot/s1/p0', 'sc/plot/dot/s1/p1']);
    for (const w of dots) for (const v of w.node.at!) expect(Number.isFinite(v)).toBe(true);
    for (const datasets of [undefined, 5, [null], [el('ScatterSeries', {})]]) expect(draw(el('ScatterChart', { datasets })).primitive).not.toBe('Fallback');
  });
});

// посимвольный стрим через настоящий runtime: путь узла с primitive не исчезает и не меняет primitive (AC-4)
describe('стрим', () => {
  const PROGRAMS = {
    LineChart: 'root = LineChart(["a","b","c","d","e","f"], [s1, s2])\ns1 = Series("x", [12, 7, 30, 5, 22, 1])\ns2 = Series("y", [3, 40, 8, 120, 9, 17])\n',
    PieChart: 'root = PieChart(["a","b","c","d","e"], [12, 7, 30, 5, 120], "donut")\n',
    ScatterChart: 'root = ScatterChart([a, b])\na = ScatterSeries("A", [p1, p2, p3, p4, p5])\nb = ScatterSeries("B", [q1, q2, q3, q4, q5])\n' +
      [1, 2, 3, 4, 5].map((i) => `p${i} = Point(${i * 12}, ${i * 7})\nq${i} = Point(${40 - i * 3}, ${i * 11})\n`).join(''),
  };
  const L6 = '["a","b","c","d","e","f"]';
  // ссылки вперёд: серия, определённая раньше, разрешается раньше (s2 до s1, длины разные)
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
  for (const [name, src] of Object.entries(FORWARD)) stream(`ссылки вперёд: ${name}`, src, 4);
});

describe('графики после раскладки', () => {
  it('LineChart: подписи под точками (n = 6 и n = 2, ширина 600), число точек по меткам, height', () => {
    for (const labels of [['a', 'b', 'c', 'd', 'e', 'f'], ['a', 'b']]) {
      const get = lay(el('LineChart', { labels, series: [ser(...labels.map((_, i) => i + 1))] }, 'lc'), 600);
      const [texts, dots] = [get('Text'), get('Dot')];
      expect(texts).toHaveLength(labels.length);
      texts.forEach((x, i) => expect(Math.abs(cx(x)[0]! - cx(dots[i]!)[0]!)).toBeLessThan(0.5));
    }
    const d = lay(el('LineChart', { labels: ['a', 'b', 'c', 'd', 'e', 'f'], series: [ser(1, 2)] }, 'lc'), 600)('Dot');
    expect(d).toHaveLength(2);
    expect(cx(d[1]!)[0]! - cx(d[0]!)[0]!).toBeCloseTo((600 - 32 - 16) / 5);
    const h = (height?: number) => lay(el('LineChart', { labels: ['a'], series: [ser(1)], height }))('Surface')[0]!.rect.h;
    expect(h(240) - h(80)).toBe(160); // height — px (0et.50)
    expect(h() - h(80)).toBe(120);
  });
  it('LineChart: null — разрыв (нет Dot и примыкающих Segment), остальные узлы на местах', () => {
    const n = draw(el('LineChart', { labels: ['a', 'b', 'c', 'd'], series: [ser(1, null, 3, 4)] }, 'lc'));
    expect(prims(n, 'Dot').map((w) => w.path.slice(-1))).toEqual(['0', '2', '3']);
    expect(prims(n, 'Segment').map((w) => w.path.slice(-1))).toEqual(['2']);
  });
  it('RadarChart: квадратная область, равные углы и радиусы, замыкающий Segment кончается в Dot 0', () => {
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
  it('RadarChart: пустая подпись не даёт Text', () => {
    expect(prims(draw(el('RadarChart', { labels: ['a', '', 'c'], series: [ser(1, 2, 3)] })), 'Text')).toHaveLength(2);
  });
  it('нулевые данные: нет примитива нулевого размера (кроме Bar value 0)', () => {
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
  it('круг и область Radar не шире 30 единиц на широкой сцене', () => {
    for (const e of [el('PieChart', { values: [1, 2] }), el('RadarChart', { labels: ['a', 'b', 'c'], series: [ser(1, 2, 3)] })]) {
      const { scene } = layoutScene(draw(e), 800, stubKit());
      const s = scene.nodes.filter((n) => n.primitive === 'Arc' || n.primitive === 'Dot').map((n) => n.rect.w);
      expect(Math.max(...s)).toBeLessThanOrEqual(240);
      expect(scene.nodes.filter((n) => n.primitive === 'Arc')[0]?.rect.w ?? 240).toBe(240);
    }
  });
  it('HorizontalBarChart: Bar серии держится за componentId, а не за позицию (ссылка вперёд)', () => {
    const [s1, s2] = [ser(12, 7), el('Series', { values: [3, 40] }, 'sy')];
    const at = (series: El[]) => new Map(prims(draw(el('HorizontalBarChart', { labels: ['a', 'b'], series }, 'h')), 'Bar').map((w) => [w.path, w.node.props!.value]));
    const before = at([s2]), after = at([s1, s2]);
    for (const [k, v] of before) expect(after.get(k)).toBe(v);
    expect([...after.keys()].some((k) => k.endsWith('/bars/sy'))).toBe(true);
  });
  it('повтор серии/набора: суффикс по счёту появлений, ссылка вперёд перед повтором не меняет путь второго', () => {
    const [a, x] = [ser(1, 2), ser(7, 8)];
    const keys = (name: string, props: object) => (primitive: string) => prims(draw(el(name, { labels: ['p', 'q'], ...props }, 'c')), primitive).map((w) => w.path);
    for (const [name, primitive] of [['LineChart', 'Dot'], ['RadarChart', 'Dot'], ['HorizontalBarChart', 'Bar']] as const) {
      const [before, after] = [keys(name, { series: [a, a] })(primitive), keys(name, { series: [x, a, a] })(primitive)];
      expect(before.some((p) => p.includes('~2')), name).toBe(true);
      for (const p of before) expect(after, `${name} ${p}`).toContain(p);
    }
    const [pa, px] = [el('Point', { x: 1, y: 2 }, 'pa'), el('Point', { x: 3, y: 4 }, 'px')];
    const sc = (pts: El[]) => prims(draw(el('ScatterChart', { datasets: [el('ScatterSeries', { points: pts }, 'ss')] }, 'c')), 'Dot').map((w) => w.path);
    expect(sc([pa, pa])).toEqual(['c/plot/dot/ss/pa', 'c/plot/dot/ss/pa~2']);
    for (const p of sc([pa, pa])) expect(sc([px, pa, pa])).toContain(p);
  });
  it('Pie/Radial не вылезают за карточку на узкой ширине', () => {
    for (const name of ['PieChart', 'RadialChart']) {
      const a = lay(el(name, { labels: ['a', 'b'], values: [1, 2] }), 240)('Arc')[0]!.rect;
      expect(a.x).toBeGreaterThanOrEqual(16); expect(a.x + a.w).toBeLessThanOrEqual(240 - 16); expect(a.w).toBe(a.h);
    }
  });
});

// openui_rive-0et.32: подпись оси не уже своего текста, не выходит за сцену, не пересекается с соседней (видимой)
describe('подписи осей: ширина, сцена, прореживание', () => {
  const editorial = { tokens: { ...stubKit().tokens }, measure: createMeasure(JSON.parse(fs.readFileSync('kits/editorial.metrics.json', 'utf8')) as KitMetrics) };
  const kitsUnderTest = { editorial, stub: stubKit() };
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
  for (const [kn, kit] of Object.entries(kitsUnderTest)) for (const [name, prog] of Object.entries(progs)) it(`${name} @${kn}: 240/320/720/1280 × 3/6/12/24 точек`, () => {
    for (const w of [240, 320, 720, 1280]) for (const n of [3, 6, 12, 24]) for (const [ln, lab] of Object.entries(labs)) {
      const ls = JSON.stringify(Array.from({ length: n }, (_, i) => lab(i))), vs = JSON.stringify(Array.from({ length: n }, (_, i) => i + 1));
      const s = scene(prog(ls, vs), w, kit);
      const ts = s.nodes.filter((x) => x.primitive === 'Text' && x.props.text);
      const at = `${name} ${w} ${n} ${ln}`;
      for (const t of ts) {
        const nat = kit.measure(String(t.props.style), String(t.props.text), Infinity);
        // у HorizontalBarChart колонка подписей общая (96 px): подпись переносится по словам, не уже самого длинного слова
        const need = name === 'HorizontalBarChart' ? Math.max(...String(t.props.text).split(' ').map((x) => kit.measure('caption', x, Infinity).w)) : nat.w;
        expect(t.rect.w, `${at} ${t.props.text} уже текста`).toBeGreaterThanOrEqual(need - 0.01); // rect округлён до 0.01
        if (name !== 'HorizontalBarChart') expect(t.rect.h, `${at} ${t.props.text} перенос`).toBeLessThan(nat.h * 1.5); // у HBar подпись тянется по высоте ряда
        expect(t.rect.x, `${at} ${t.props.text} за краем`).toBeGreaterThanOrEqual(-0.005);
        expect(t.rect.x + t.rect.w, `${at} ${t.props.text} за краем`).toBeLessThanOrEqual(w + 0.005);
      }
      ts.forEach((a, i) => ts.slice(i + 1).forEach((b) => {
        const x = a.rect, y = b.rect;
        expect(x.x < y.x + y.w && y.x < x.x + x.w && x.y < y.y + y.h && y.y < x.y + x.h, `${at} ${a.props.text} x ${b.props.text}`).toBe(false);
      }));
    }
  });
  it('случай из карточки: 12 месяцев на 720 — «Nov», «Feb», «Mar» в одну строку, не уже текста', () => {
    const months = JSON.stringify(['Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar']);
    const s = scene(`root = LineChart(${months}, [Series("a", [4.2, 4.6, 5.4, 5.6, 5.9, 6.3])])`, 720, editorial);
    for (const m of ['Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar']) {
      const t = s.nodes.find((x) => x.props.text === m)!;
      const nat = editorial.measure('caption', m, Infinity);
      expect(t.rect.w).toBeGreaterThanOrEqual(nat.w);
      expect(t.rect.h).toBeCloseTo(nat.h, 1);
    }
  });
  it('прореживание: первая видима, скрытые — узлы с пустым текстом (ключи стабильны)', () => {
    const ls = JSON.stringify(Array.from({ length: 24 }, (_, i) => `Month ${i + 1}`));
    const s = scene(`root = LineChart(${ls}, [Series("s", ${JSON.stringify(Array.from({ length: 24 }, (_, i) => i))})])`, 240, editorial);
    const lbl = s.nodes.filter((x) => x.key.startsWith('root/labels/'));
    expect(lbl).toHaveLength(24);
    expect(lbl[0]!.props.text).toBe('Month 1');
    expect(lbl.filter((x) => x.props.text === '').length).toBeGreaterThan(10);
  });
});

describe('HorizontalBarChart: общая колонка подписей, полосы честные', () => {
  const bars = (src: string, w: number, kit = stubKit()) => { const c = createCore(); c.setKit(kit); c.reset(src); return c.layout(w).nodes.filter((n) => n.primitive === 'Bar'); };
  const ed = { tokens: { ...stubKit().tokens }, measure: createMeasure(JSON.parse(fs.readFileSync('kits/editorial.metrics.json', 'utf8')) as KitMetrics) };
  it('длинная подпись: все полосы с общего x, большее значение не короче', () => {
    for (const kit of [stubKit(), ed]) {
      const b = bars('root = HorizontalBarChart(["Customer support escalations", "Sales"], [Series("Tickets", [100, 60])])', 320, kit);
      expect(b[0]!.rect.x).toBe(b[1]!.rect.x);
      expect(b[0]!.rect.w).toBeGreaterThan(b[1]!.rect.w);
    }
  });
  it('равные значения — равные полосы с общего x', () => {
    for (const kit of [stubKit(), ed]) {
      const b = bars('root = HorizontalBarChart(["Customer support", "Sales", "Engineering and research"], [Series("s", [40, 40, 40])])', 720, kit);
      expect(new Set(b.map((n) => n.rect.x)).size).toBe(1);
      expect(new Set(b.map((n) => n.rect.w)).size).toBe(1);
    }
  });
});

describe('BarChart: подписи — at-подписи полосой', () => {
  const sc = (src: string, w: number, kit = stubKit()) => { const c = createCore(); c.setKit(kit); c.reset(src); return c.layout(w); };
  const ed = { tokens: { ...stubKit().tokens }, measure: createMeasure(JSON.parse(fs.readFileSync('kits/editorial.metrics.json', 'utf8')) as KitMetrics) };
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
  it('12 месяцев на 240/320/375/720; пять тарифов на 240/320; chartRevenue на 240…1280', () => {
    for (const kit of [stubKit(), ed]) {
      for (const w of [240, 320, 375, 720]) check(`root = BarChart(${months}, [Series("s", [${Array(12).fill(1)}])])`, w, kit);
      for (const w of [240, 320]) check('root = BarChart(["Free", "Starter", "Business", "Enterprise", "Custom"], [Series("s", [1, 2, 3, 4, 5])])', w, kit);
      for (const w of [240, 320, 375, 600, 720, 1280]) check('root = Stack([Card([BarChart(["Free", "Starter", "Business", "Enterprise"], [Series("s", [1, 2, 3, 4])])])])', w, kit);
    }
  });
  it('зазор между видимыми подписями одной полосы не меньше space/2', () => {
    for (const kit of [stubKit(), ed]) {
      const vis = check(`root = BarChart(${months}, [Series("s", [${Array(12).fill(1)}])])`, 240, kit);
      expect(vis.length).toBeLessThan(12);
      vis.slice(1).forEach((b, i) => expect(vis[i]!.rect.x + vis[i]!.rect.w + kit.tokens.space / 2).toBeLessThanOrEqual(b.rect.x + 0.005));
    }
  });
});

describe('прореживание подписей: равномерный шаг', () => {
  const kit = stubKit();
  const run = (n: number, w: number) => {
    const ls = JSON.stringify(Array.from({ length: n }, (_, i) => `Wk ${i + 1}`));
    const c = createCore(); c.setKit(kit); c.reset(`root = LineChart(${ls}, [Series("s", [${Array.from({ length: n }, (_, i) => i)}])])`);
    return c.layout(w).nodes.filter((x) => x.key.startsWith('root/labels/')).map((x) => !!x.props.text);
  };
  const idx = (v: boolean[]) => v.flatMap((b, i) => (b ? [i] : []));
  it('шаг между видимыми постоянный (последняя — не считается), число видимых не убывает с шириной', () => {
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
  }, 60_000); // ~260 раскладок: под нагрузкой >5 с
  it('стрим: при дописывании меток по одной скрытий меньше 25 (жадное прореживание давало 32)', () => {
    let prev: boolean[] = [], hides = 0;
    for (let n = 2; n <= 24; n++) {
      const v = run(n, 240);
      v.forEach((b, i) => { if (prev[i] && !b) hides++; });
      prev = v;
    }
    expect(hides).toBeLessThan(25);
  });
  it('подсчёт measure: один вызов на подпись', () => {
    let calls = 0;
    const k = { tokens: kit.tokens, measure: (...a: Parameters<typeof kit.measure>) => { calls++; return kit.measure(...a); } };
    const c = createCore(); c.setKit(k);
    c.reset(`root = LineChart(${JSON.stringify(Array.from({ length: 24 }, (_, i) => `L${i}`))}, [Series("s", [${Array.from({ length: 24 }, (_, i) => i)}])])`);
    c.layout(720);
    expect(calls).toBe(24); // один замер на подпись (как на базе)
  });
});

// openui_rive-0et.66: полоса подписей Line и Area — те же at-подписи, что у BarChart (прореживание в layout, 0et.32)
describe('LineChart/AreaChart: плотные подписи недель', () => {
  const ed = { tokens: { ...stubKit().tokens }, measure: createMeasure(JSON.parse(fs.readFileSync('kits/editorial.metrics.json', 'utf8')) as KitMetrics) };
  const weeks = (n: number) => Array.from({ length: n }, (_, i) => `W${((39 + i) % 52) + 1}`); // W40…W52, W1…W13 при n = 26
  const prog = (name: string, n: number) => `root = ${name}(${JSON.stringify(weeks(n))}, [Series("s", [${Array.from({ length: n }, (_, i) => i)}])])`;
  const labels = (name: string, n: number, w: number, kit: ReturnType<typeof stubKit>) => {
    const c = createCore(); c.setKit(kit); c.reset(prog(name, n));
    return c.layout(w).nodes.filter((x) => /^root\/labels\/\d+$/.test(x.key));
  };
  for (const name of ['LineChart', 'AreaChart']) {
    it(`${name}: 26 подписей на 375/720 — зазор видимых ≥ 2 px, шаг равномерный, ключи на месте`, () => {
      for (const kit of [stubKit(), ed]) for (const w of [375, 720]) {
        const all = labels(name, 26, w, kit), vis = all.filter((x) => x.props.text);
        expect(all, `${name} ${w}`).toHaveLength(26);
        expect(vis.length).toBeGreaterThan(1);
        expect(vis.length).toBeLessThan(26 + (w === 720 && kit === ed ? 0 : 1));
        vis.slice(1).forEach((b, i) => expect(b.rect.x - (vis[i]!.rect.x + vis[i]!.rect.w), `${name} ${w}`).toBeGreaterThanOrEqual(2));
        const idx = vis.map((x) => all.indexOf(x)), step = idx[1]! - idx[0]!;
        const body = idx[idx.length - 1] === (idx.length - 1) * step ? idx : idx.slice(0, -1); // последняя — вне шага, если не пересекается
        body.slice(1).forEach((x, i) => expect(x - body[i]!).toBe(step));
        expect(idx[0]).toBe(0);
      }
    });
    it(`${name}: мало подписей — все видны`, () => {
      for (const kit of [stubKit(), ed]) for (const w of [375, 720]) {
        const all = labels(name, 4, w, kit);
        expect(all.map((x) => x.props.text)).toEqual(weeks(4));
      }
    });
    it(`${name}: посимвольный стрим — 0 нарушений AC-4`, () => {
      const p = prog(name, 26);
      for (const w of [375, 720]) expect(streamCheck(p, cut(p, 1), { width: w }).viol).toEqual([]);
    });
  }
  it('charts-heavy посимвольно: графики с подписями не мигают', () => {
    const p = fs.readFileSync('playground/streams/charts-heavy.jsonl', 'utf8').trim().split('\n').map((l) => (JSON.parse(l) as { chunk: string }).chunk).join('');
    for (const ghosts of [true, false]) expect(streamCheck(p, cut(p, 1), { width: 375, ghosts }).viol, `ghosts ${ghosts}`).toEqual([]);
  }, 120000);
});

// openui_rive-b49.5: stacked, подписи осей, легенда, числовые колонки Table вправо
describe('stacked, подписи осей, легенда', () => {
  const prog = (name: string, variant: string) => `root = ${name}(["a","b","c"], [s1, s2], "${variant}", "Month", "Revenue")\ns1 = Series("X", [10, 20, 30])\ns2 = Series("Y", [5, 10, 15])\n`;
  const scene = (p: string, w = 400) => { const c = createCore(); c.reset(p); const s = c.layout(w); expect(sceneProblems(s)).toEqual([]); return s; };
  const bars = (p: string, w?: number) => scene(p, w).nodes.filter((n) => n.primitive === 'Bar');
  it('BarChart stacked: серии категории в одном столбце, высота — сумма, шкала по максимальной сумме', () => {
    const b = bars(prog('BarChart', 'stacked'));
    const [s1, s2] = [b.filter((n) => n.key.endsWith('s1')), b.filter((n) => n.key.endsWith('s2'))];
    for (let i = 0; i < 3; i++) {
      expect(s1[i]!.rect.x).toBeCloseTo(s2[i]!.rect.x, 1);
      expect(s2[i]!.rect.y + s2[i]!.rect.h).toBeCloseTo(s1[i]!.rect.y, 0); // s2 лежит на s1 без зазора, s1 — у базовой линии
    }
    const base = s1[0]!.rect.y + s1[0]!.rect.h;
    for (let i = 1; i < 3; i++) expect(s1[i]!.rect.y + s1[i]!.rect.h).toBeCloseTo(base, 0);
    // высшая стопка (45) занимает всю высоту области (25 единиц = 200 px), сегмент = значение / максимум суммы × область
    expect(base - s2[2]!.rect.y).toBeCloseTo(200, 0);
    expect(s1[2]!.rect.h).toBeCloseTo((30 / 45) * 200, 0);
    expect(s2[0]!.rect.h).toBeCloseTo((5 / 45) * 200, 0);
    const tot = (i: number) => s1[i]!.rect.h + s2[i]!.rect.h;
    expect(tot(0) / tot(2)).toBeCloseTo(15 / 45, 2);
    expect(tot(1) / tot(2)).toBeCloseTo(30 / 45, 2);
    expect(s1[2]!.rect.h / s2[2]!.rect.h).toBeCloseTo(2, 1);
  });
  it('BarChart grouped: столбцы рядом, шкала по максимуму значения', () => {
    const b = bars(prog('BarChart', 'grouped'));
    const [s1, s2] = [b.filter((n) => n.key.endsWith('s1')), b.filter((n) => n.key.endsWith('s2'))];
    expect(s2[2]!.rect.x).toBeGreaterThan(s1[2]!.rect.x + s1[2]!.rect.w - 0.5);
    expect(s1[2]!.rect.y).toBeCloseTo(s2[2]!.rect.y - (s1[2]!.rect.h - s2[2]!.rect.h), 0);
    expect(s2[2]!.rect.h / s1[2]!.rect.h).toBeCloseTo(0.5, 2);
  });
  it('HorizontalBarChart stacked: сегменты в одной строке, длина — сумма', () => {
    const b = bars(prog('HorizontalBarChart', 'stacked'));
    const [s1, s2] = [b.filter((n) => n.key.endsWith('s1')), b.filter((n) => n.key.endsWith('s2'))];
    for (let i = 0; i < 3; i++) { expect(s1[i]!.rect.y).toBeCloseTo(s2[i]!.rect.y, 1); expect(s1[i]!.rect.x + s1[i]!.rect.w).toBeCloseTo(s2[i]!.rect.x, 0); }
    expect((s1[0]!.rect.w + s2[0]!.rect.w) / (s1[2]!.rect.w + s2[2]!.rect.w)).toBeCloseTo(15 / 45, 2);
  });
  it('stacked: нулевое значение — сегмент нулевой высоты, узел на месте', () => {
    const b = bars('root = BarChart(["a","b"], [s1, s2], "stacked")\ns1 = Series("X", [10, 0])\ns2 = Series("Y", [0, 10])\n');
    expect(b.map((n) => n.rect.h > 1)).toEqual([true, false, false, true]);
  });
  it('HorizontalBarChart stacked: сегмент на всю высоту ряда, нулевое значение — нулевая ширина', () => {
    const b = bars('root = HorizontalBarChart(["a","b"], [s1, s2], "stacked")\ns1 = Series("X", [10, 0])\ns2 = Series("Y", [0, 10])\n');
    expect(b.map((n) => n.rect.w > 1)).toEqual([true, false, false, true]);
    expect(b.map((n) => n.rect.h)).toEqual([36, 36, 36, 36]); // ряд двух серий: 2.5 * 2 - 0.5 = 4.5 единицы
  });
  it('HorizontalBarChart: смена grouped -> stacked после столбцов не сдвигает вверх ничего, кроме самих сегментов (Bar растёт на весь ряд)', () => {
    const p = 'root = HorizontalBarChart(["a","b","c"], [Series("X", [1, 2, 3]), Series("Y", [3, 2, 1])], "stacked")\n';
    expect(streamCheck(p, cut(p, 1), { width: 400 }).maxUp).toBe(0);
  });
  it('BarChart с inline Series: grouped -> stacked посимвольно, 0 нарушений', () => {
    const p = 'root = BarChart(["a","b","c"], [Series("X", [1, 2, 3]), Series("Y", [3, 2, 1])], "stacked", "x", "y")\n';
    for (const ghosts of [true, false]) expect(streamCheck(p, cut(p, 1), { ghosts }).viol).toEqual([]);
  });
  it('ключи столбцов одни и те же в grouped и stacked', () => {
    const k = (v: string) => bars(prog('BarChart', v)).map((n) => n.key);
    expect(k('stacked')).toEqual(k('grouped'));
  });
  for (const name of ['BarChart', 'HorizontalBarChart', 'LineChart'])
    for (const w of [320, 720, 1280]) it(`${name} @${w}: подписи осей и легенда на месте, внутри сцены`, () => {
      const s = scene(prog(name, name === 'LineChart' ? 'linear' : 'stacked'), w);
      const text = (t: string) => s.nodes.find((n) => n.primitive === 'Text' && n.props.text === t)!;
      const [x, y] = [text('Month'), text('Revenue')];
      expect(x && y).toBeTruthy();
      expect(Math.abs(x.rect.x + x.rect.w / 2 - w / 2)).toBeLessThan(2);
      const plot = Math.min(...s.nodes.filter((n) => n.primitive === 'Bar' || n.primitive === 'Dot' && !n.key.includes('series/')).map((n) => n.rect.y));
      expect(y.rect.y + y.rect.h).toBeLessThanOrEqual(plot);
      const leg = s.nodes.filter((n) => n.key.includes('series/'));
      expect(leg.filter((n) => n.primitive === 'Dot').map((n) => n.props.tone)).toEqual(['accent', 'neutral']);
      expect(leg.filter((n) => n.primitive === 'Text').map((n) => n.props.text)).toEqual(['X', 'Y']);
      expect(x.rect.y).toBeGreaterThan(plot);
      for (const n of [x, y, ...leg]) { expect(n.rect.x).toBeGreaterThanOrEqual(0); expect(n.rect.x + n.rect.w).toBeLessThanOrEqual(w); }
    });
  it('одна серия — без легенды', () => {
    const s = scene('root = BarChart(["a"], [s1])\ns1 = Series("X", [1])\n');
    expect(s.nodes.some((n) => n.key.includes('series'))).toBe(false);
  });
  it('стрим посимвольно (stacked + xLabel/yLabel): 0 нарушений AC-4', () => {
    const p = prog('BarChart', 'stacked');
    for (const w of [320, 720]) expect(streamCheck(p, cut(p, 1), { width: w }).viol).toEqual([]);
  }, 60000);
  it('maxUp реплеев не вырос относительно main', () => {
    const base: Record<string, number> = { 'charts-heavy': 178.64, 'support-dashboard': 0, table: 0 };
    for (const [n, up] of Object.entries(base)) {
      const ch = fs.readFileSync(`playground/streams/${n}.jsonl`, 'utf8').trim().split('\n').map((l) => (JSON.parse(l) as { chunk: string }).chunk);
      const r = streamCheck(ch.join(''), ch, { width: 400 });
      expect(r.viol, n).toEqual([]);
      expect(r.maxUp, n).toBeLessThanOrEqual(up + 0.01);
    }
  });
});

describe('Table: числовая колонка вправо', () => {
  const p = 'root = Table([Col("Name", ["a", "bbb", "cc"]), Col("Salary", [1, 22, 333], "number")])\n';
  const right = (s: Scene, col: string) => s.nodes.filter((n) => n.primitive === 'Text' && new RegExp(`/${col}/0$`).test(n.key)).map((n) => n.rect.x + n.rect.w);
  for (const w of [320, 720]) it(`правые края ячеек и заголовка совпадают @${w}`, () => {
    const c = createCore(); c.reset(p);
    const s = c.layout(w);
    expect(sceneProblems(s)).toEqual([]);
    const r = right(s, 'root\\.1');
    expect(r).toHaveLength(4);
    for (const v of r) expect(v).toBeCloseTo(r[0]!, 1);
    expect(r[0]).toBeCloseTo(w - 16, 0);
  });
  it('посимвольный стрим: 0 нарушений AC-4', () => expect(streamCheck(p, cut(p, 1), { width: 400 }).viol).toEqual([]));
  it('числовая колонка из @Each(Tag), данные после root: 0 нарушений при cut 1 и 7, ghosts true/false', () => {
    const q = 'root = Table([Col("A", ["x","y","z"]), Col("N", @Each(rows, "r", Tag(r.n)), "number")])\nrows = [{n: "1"}, {n: "2"}, {n: "3"}]\n';
    for (const ghosts of [true, false]) for (const n of [1, 7]) expect(streamCheck(q, cut(q, n), { ghosts }).viol, `${ghosts} ${n}`).toEqual([]);
  });
});
