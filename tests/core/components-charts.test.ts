import { describe, expect, it } from 'vitest';
import { sceneProblems, type SceneNode } from '../../src/contracts/index';
import { registry, renderElement } from '../../src/modules/core/components/index';
import { layoutScene, stubKit } from '../../src/modules/core/layout/index';
import { createRuntime, type LibrarySpec } from '../../src/modules/core/runtime/index';
import type { El, VNode } from '../../src/modules/core/types';
import spec from '../../spec/openui-library.json';
import { el, fakeCtx } from './fake-ctx';

const NAMES = ['LineChart', 'AreaChart', 'RadarChart', 'HorizontalBarChart', 'PieChart', 'RadialChart', 'SingleStackedBarChart', 'Slice', 'ScatterChart', 'ScatterSeries', 'Point'];
const kids = (n: VNode) => n.children ?? [];
function walk(n: VNode, path: string[] = []): { path: string; node: VNode }[] {
  const p = [...path, n.owner ?? '', n.id].filter(Boolean);
  return [{ path: p.join('/'), node: n }, ...kids(n).flatMap((c) => walk(c, p))];
}
const prims = (n: VNode, primitive?: string) => walk(n).filter((w) => w.node.primitive && (!primitive || w.node.primitive === primitive));
const draw = (e: El) => renderElement(e, fakeCtx().ctx);
const lay = (e: El, w = 400) => {
  const { scene } = layoutScene(draw(e), w, stubKit());
  expect(sceneProblems(scene)).toEqual([]);
  return (primitive: string) => scene.nodes.filter((n) => n.primitive === primitive);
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
    expect(walk(n).filter((w) => w.node.text).map((w) => w.node.text!.text)).toEqual(labels5);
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
    expect(prims(n, 'Text').map((w) => w.node.props!.text)).toEqual(['s0', 's1']);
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
    const dots = prims(n, 'Dot');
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
    expect(h(40) - h(10)).toBe(240);
    expect(h() - h(10)).toBe(120);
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
