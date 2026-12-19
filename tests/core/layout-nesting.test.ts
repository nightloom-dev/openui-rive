// AC-6: время Yoga экспоненциально по высоте поддерева под контейнером с неопределённой (shrink-to-fit) шириной. Глубокий такой контейнер без своей w
// получает определённую ширину (в ряду w 0 + grow, в колонке w 100%): меняется только rect. Меры структурные (ключи, число узлов, рамки сцены);
// время — страховки с запасом от замера. Синхронный wasm таймаутом не прерывается: без растяжки тяжёлые воспроизведения идут минуты — их закрывает
// дешёвое предусловие `stretches` (мутант «без растяжки» падает на нём за миллисекунды, а не вешает прогон).
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { sceneProblems, type Kit, type Scene } from '../../src/contracts/index';
import { createCore } from '../../src/index';
import { layoutScene, stubKit } from '../../src/modules/core/layout/index';
import type { VNode } from '../../src/modules/core/types';
import { createMeasure } from '../../src/modules/web/kit/measure';
import { replays } from '../../playground/replays';
import { cut, streamCheck } from './ac4';

const read = (f: string) => fs.readFileSync(path.resolve(import.meta.dirname, f), 'utf8');
const stub = stubKit();
const editorial: Kit = { tokens: stub.tokens, measure: createMeasure(JSON.parse(read('../../kits/editorial.metrics.json'))) };
const nest = (n: number, open: (i: number) => string, close: (i: number) => string, leaf = 'TextContent("x")') =>
  Array.from({ length: n }, (_, i) => open(i)).join('') + leaf + Array.from({ length: n }, (_, i) => close(n - 1 - i)).join('');
const plain = (n: number) => nest(n, () => 'Stack([TextContent("t"),', () => '])');
const stk = (n: number, dir: (i: number) => string) => 'root = ' + nest(n, () => 'Stack([TextContent("t"),', (i) => `], "${dir(i)}")`);
const alt = (n: number, flat = false) => stk(n, (i) => (flat || i % 2 === 0 ? 'column' : 'row'));
const lay = (p: string, w = 800, kit?: Kit) => { const c = createCore(); if (kit) c.setKit(kit); c.reset(p); const s = c.layout(w); return { c, s }; };
const sig = (s: Scene) => s.nodes.map((n) => `${n.key}:${n.primitive}`);
const deepErr = (c: ReturnType<typeof createCore>) => c.errors().filter((e) => e.code === 'max-depth');
const text = (id: string): VNode => ({ id, primitive: 'Text', text: { style: 'body', text: 'tt' } });
const chain = (h: number, style: VNode['style']): VNode => { // h контейнеров Surface с id c0..: ключи root/c0/c1…
  let v: VNode = text('l');
  for (let i = h - 1; i >= 0; i--) v = { id: `c${i}`, primitive: 'Surface', style, children: [v] };
  return v;
};
const lone = (v: VNode, w = 800) => layoutScene({ id: '', style: { dir: 'row' }, children: [v] }, w, stub);

const stretches = lone(chain(13, undefined)).deep !== undefined && layoutScene({ id: '', style: { align: 'center' }, children: [chain(30, undefined)] }, 300, stub).deep !== undefined;

// без растяжки любой блок ниже идёт минуты (экспонента Yoga) — все они закрыты предусловием, падает только оно
it('растяжка включена (иначе остальные блоки файла не запускаются)', () => expect(stretches).toBe(true));

describe.runIf(stretches)('воспроизведения: бюджет по времени, без Fallback при глубине ≤ 200', () => {
  const cases: [string, string, number][] = [
    ['(а) ряд, под ним хвост колонок n=80', `root = Stack([TextContent("t"), Stack([TextContent("t"), ${plain(80)}], "row")])`, 3000],
    ['(а) четыре ряда на пути, две копии хвоста 180', 'root = ' + nest(4, () => 'Stack([TextContent("t"),', () => '], "row")', `Stack([${plain(90)}, ${plain(90)}])`), 3000],
    ['(б) ряд, ряд, колонка, глубина 198', stk(198, (i) => ['row', 'row', 'column'][i % 3]!), 3000],
    ['(в) center n=100', 'root = ' + nest(100, () => 'Stack([TextContent("t"),', () => '], "column", "s", "center")'), 3000],
    ['(в) start n=100', 'root = ' + nest(100, () => 'Stack([TextContent("t"),', () => '], "column", "s", "start")'), 3000],
    ['(в) end n=100', 'root = ' + nest(100, () => 'Stack([TextContent("t"),', () => '], "column", "s", "end")'), 3000],
    ['(в) Card center глубина 25', 'root = ' + nest(25, () => 'Card([TextContent("t"),', () => '], "clear", "column", "s", "center")'), 3000],
    ['(в) Card center глубина 60', 'root = ' + nest(60, () => 'Card([TextContent("t"),', () => '], "clear", "column", "s", "center")'), 3000],
    ['чередование d=36', alt(36), 3000],
    ['чередование d=150', alt(150), 3000],
    ['чередование d=198', alt(198), 3000],
  ];
  for (const [name, p, limit] of cases) it(name, () => {
    const t = performance.now();
    const { c, s } = lay(p);
    expect(performance.now() - t).toBeLessThan(limit);
    expect(sceneProblems(s)).toEqual([]);
    expect(s.nodes.some((n) => n.primitive === 'Fallback')).toBe(false);
    expect(c.errors()).toEqual([expect.objectContaining({ code: 'max-depth', message: expect.not.stringContaining('Fallback') })]);
    expect(c.layout(800) && deepErr(c)).toHaveLength(1); // одна запись на кадр
  }, 20_000);
});

describe.runIf(stretches)('критерий: кто растягивается', () => {
  it('ребёнок ряда глубже 12: сообщение про растяжку, не Fallback; ключи и число узлов прежние', () => {
    const r = lone(chain(13, undefined));
    expect(r.deep).toBe('nesting too deep: deep auto-width containers stretched');
    expect(r.scene.nodes.map((n) => n.key)).toEqual([...Array.from({ length: 13 }, (_, i) => 'root/' + Array.from({ length: i + 1 }, (_, j) => `c${j}`).join('/')), 'root/' + Array.from({ length: 13 }, (_, j) => `c${j}`).join('/') + '/l']);
  });
  it('высота ≤ 12, без своей ширины, колонка со stretch, self stretch, собственная w — не кандидаты', () => {
    expect(lone(chain(11, undefined)).deep).toBeUndefined(); // высота 12
    expect(lone(chain(12, undefined)).deep).toBeDefined(); // высота 13 > MAX_H
    expect(layoutScene(chain(30, undefined), 800, stub).deep).toBeUndefined(); // колонка со stretch: ширина определена
    expect(layoutScene({ id: '', style: { align: 'center' }, children: [{ ...chain(30, { self: 'stretch' }), style: { self: 'stretch' } }] }, 800, stub).deep).toBeUndefined();
    const own = lone(chain(30, undefined)); // для сравнения: растянуто
    expect(own.deep).toBeDefined();
    const fixed = lone({ ...chain(30, undefined), style: { w: 40 } });
    expect(fixed.deep).toBeUndefined();
    expect(fixed.scene.nodes.find((n) => n.key === 'root/c0')!.rect.w).toBe(40 * stub.tokens.space);
  });
  it('колонка с align center: ребёнок получает w 100%, не выходит за родителя', () => {
    const t: VNode = { id: '', style: { align: 'center' }, children: [chain(30, undefined)] };
    const r = layoutScene(t, 300, stub);
    expect(r.deep).toBeDefined();
    expect(r.scene.nodes.find((n) => n.key === 'root/c0')!.rect.w).toBe(300);
  });
  it('глубже 200 — Fallback и сообщение про него', () => {
    const r = layoutScene(chain(205, undefined), 800, stub);
    expect(r.deep).toBe('nesting too deep: subtree replaced with Fallback');
  });
});

describe.runIf(stretches)('вид: содержимое и ключи те же, что без чередования', () => {
  it('ключи и primitive равны чистой колонке', () => {
    for (const n of [10, 16, 24, 40]) {
      const a = lay(alt(n)), b = lay(alt(n, true));
      expect(sig(a.s)).toEqual(sig(b.s));
      expect(a.s.nodes.length).toBe(n + 1);
    }
  });
  it('Card: ключи и primitive равны чистой колонке (owner растянутой Card прежний)', () => {
    const card = (n: number, flat = false) => 'root = ' + nest(n, () => 'Card([TextContent("t"),', (i) => `], "card", "${flat || i % 2 === 0 ? 'column' : 'row'}")`);
    for (const n of [16, 30]) expect(sig(lay(card(n)).s)).toEqual(sig(lay(card(n, true)).s));
  });
  it('галерея (все вкладки и Modal) и t1 на 320/600/1280, заглушка и editorial: упрощения нет', () => {
    for (const kit of [stub, editorial]) for (const w of [320, 600, 1280]) {
      const g = createCore(); g.setKit(kit); g.reset(read('../../spec/gallery.oui')); g.end();
      for (const t of ['tOverview', 'tText', 'tCharts', 'tForms', 'tLayout', 'tCards']) {
        g.dispatch({ type: 'click', key: g.layout(w).nodes.find((n) => n.role === 'tab' && n.key.endsWith(`/${t}`))!.key });
        g.layout(w);
        expect(g.errors()).toEqual([]);
      }
      g.dispatch({ type: 'click', key: g.layout(w).nodes.find((n) => n.label === 'Open dialog')?.key ?? '' });
      g.layout(w);
      expect(g.errors()).toEqual([]);
      const c = createCore(); c.setKit(kit); c.reset(read('../../spec/t1.oui')); c.end(); c.layout(w);
      expect(c.errors()).toEqual([]);
    }
  });
});

describe('реплеи песочницы (charts-heavy: высота 5) не растягиваются', () => {
  it('все полные реплеи на 320/600/1280, заглушка и editorial', () => {
    const full = replays.filter((r) => !r.base);
    expect(full.length).toBeGreaterThan(5);
    for (const r of full) for (const kit of [stub, editorial]) for (const w of [320, 600, 1280]) {
      const c = createCore(); c.setKit(kit); c.reset(r.chunks.map((x) => x.text).join('')); c.end(); c.layout(w);
      expect(deepErr(c), `${r.name} @${w}`).toEqual([]);
    }
  }, 60_000);
});

// дашборд: регионы × недели, 6 вложенных рядов «колонка недели + следующий уровень»
const week = (k: number) => `Stack([TextContent("W${k}"), TextContent("${k}0 k"), TextContent("${k}2 ord")])`;
const dash = 'root = ' + nest(6, (i) => `Stack([CardHeader("Region ${i + 1}"), Stack([${week(i + 1)}, Stack([`, () => '])], "row")])', week(7));
describe.runIf(stretches)('дашборд из 6 вложенных рядов', () => {
  for (const [kn, kit] of [['заглушка', stub], ['editorial', editorial]] as const) for (const w of [600, 1280]) {
    it(`${kn} @${w}: ничего не за краем сцены, соседи не перекрываются`, () => {
      const { c, s } = lay(dash, w, kit);
      expect(c.errors()).toEqual([expect.objectContaining({ code: 'max-depth', message: expect.stringContaining('stretched') })]);
      expect(sceneProblems(s)).toEqual([]);
      const out = s.nodes.filter((n) => n.rect.x < -0.5 || n.rect.x + n.rect.w > w + 0.5);
      expect(out.map((n) => `${n.key} x=${n.rect.x} w=${n.rect.w}`)).toEqual([]);
      const texts = s.nodes.filter((n) => n.primitive === 'Text');
      expect(texts).toHaveLength(6 + 7 * 3);
      expect(texts.filter((n) => !(n.rect.w > 0)).map((n) => n.key)).toEqual([]); // растянутые не схлопнуты в 0
      for (const a of texts) for (const b of texts) {
        if (a === b) continue;
        const ox = Math.min(a.rect.x + a.rect.w, b.rect.x + b.rect.w) - Math.max(a.rect.x, b.rect.x), oy = Math.min(a.rect.y + a.rect.h, b.rect.y + b.rect.h) - Math.max(a.rect.y, b.rect.y);
        expect(ox > 0.5 && oy > 0.5, `${a.key} x ${b.key}`).toBe(false);
      }
    });
  }
});

describe.runIf(stretches)('стрим: 0 нарушений AC-4 (ключи и primitive стабильны)', () => {
  it('дашборд посимвольно', () => {
    expect(streamCheck(dash, cut(dash, 1)).viol).toEqual([]);
  }, 120_000);
  for (const n of [12, 40]) it(`чередование глубиной ${n} посимвольно`, () => {
    const p = alt(n);
    expect(streamCheck(p, cut(p, 1)).viol).toEqual([]);
  }, 120_000);
});
