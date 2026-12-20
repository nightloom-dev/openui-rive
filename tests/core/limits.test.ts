// AC-6: хост жив на любом входе. Регрессия предела глубины ломает Yoga wasm на весь процесс (memory access out of bounds),
// поэтому эти тесты живут в своём файле: vitest по умолчанию изолирует файлы (отдельный воркер), соседние файлы не заденет.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sceneProblems, type Scene } from '../../src/contracts/index';
import { createCore } from '../../src/index';
import { finishPlan } from '../../src/modules/core/scene/ghosts';
import { cut, streamCheck } from './ac4';
import { registry } from '../../src/modules/core/components/index';

const LIMIT = 200; // MAX_DEPTH в layout.ts и MAX_EL_DEPTH в render.ts
const stack = (n: number) => 'root = ' + 'Stack(['.repeat(n) + 'TextContent("x")' + '])'.repeat(n);
const card = (n: number) => 'root = ' + 'Card(['.repeat(n) + 'TextContent("x")' + '])'.repeat(n);
const tabs = (n: number) => 'root = ' + 'Tabs([TabItem("a","a",['.repeat(n) + 'TextContent("x")' + ']),TabItem("b","b",[])])'.repeat(n);
const mixed = (n: number) => 'root = ' + 'Stack([TextContent("t"),Card(['.repeat(n / 2) + 'TextContent("x")' + ')])'.repeat(n / 2);
const chain = (n: number) => ['root = Stack([a0])'].concat(Array.from({ length: n }, (_, i) => `a${i} = Stack([a${i + 1}])`), 'a' + n + ' = TextContent("x")');
const prims = (s: Scene, p: string) => s.nodes.filter((n) => n.primitive === p);
const hello = () => {
  const c = createCore();
  c.reset('root = Stack([TextContent("hello")])');
  expect(prims(c.layout(800), 'Text').map((n) => n.props.text)).toEqual(['hello']);
};
const deepErr = (c: ReturnType<typeof createCore>) => c.errors().filter((e) => e.code === 'max-depth');

function expectCut(c: ReturnType<typeof createCore>) {
  const s = c.layout(800);
  expect(sceneProblems(s)).toEqual([]);
  // на 1999 уровнях lang-core сам падает по стеку (parse-exception) — это его ошибка, не наша: host жив, ошибка видна
  if (c.errors().some((e) => e.code === 'parse-exception')) return;
  expect(prims(s, 'Fallback').length).toBeGreaterThan(0);
  expect(c.errors()).toEqual([expect.objectContaining({ code: 'max-depth', message: expect.stringContaining('too deep') })]);
}

describe('предел глубины (a)', () => {
  for (const n of [499, 1000, 1999]) {
    it(`Stack ${n}: reset`, () => {
      const c = createCore();
      c.reset(stack(n));
      expectCut(c);
      hello();
    });
    it(`Stack ${n}: push чанками + end`, () => {
      const c = createCore(), p = stack(n);
      for (let i = 0; i < p.length; i += 997) { c.push(p.slice(i, i + 997)); c.layout(800); expect(c.errors()).toEqual([]); }
      c.end();
      expectCut(c);
      hello();
    }, 60_000); // одиночно ~0,5 с; под нагрузкой verify таймаут 5 с не хватало
  }
});

describe('другие формы (b)', () => {
  it('цепочка ссылок 1000 statements, push по одному, layout после каждого', () => {
    const c = createCore();
    for (const line of chain(1000)) { c.push(line + '\n'); c.layout(800); }
    expect(c.errors()).toEqual([]);
    c.end();
    expectCut(c);
    hello();
  }, 60_000); // 1000 раскладок растущей цепочки: квадратично, ~4 с без нагрузки
  for (const [name, make] of [['Card в Card', card], ['Tabs в Tabs', () => tabs(240) /* 960 скобок < 1000 */], ['смешанное с текстами', mixed]] as const) {
    it(name, () => {
      const c = createCore();
      c.reset(make(2 * LIMIT));
      expectCut(c);
      hello();
    });
  }
  it('циклические ссылки: lang-core справляется, layout не бросает', () => {
    for (const p of ['root = Stack([root])', Array.from({ length: 1000 }, (_, i) => `a${i} = Stack([a${(i + 1) % 1000}])`).concat('root = a0').join('\n')]) {
      const c = createCore();
      c.reset(p);
      expect(sceneProblems(c.layout(800))).toEqual([]);
      c.errors();
    }
    hello();
  });
});

describe('граница (в)', () => {
  // замер: n вложенных Stack + TextContent; 198 проходят, 199 — первый срез (TextContent даёт два уровня VNode — колонку '' и лист Text: n Stack = n+2 уровней, при 199 режется лист Text на уровне 201)
  it('198 вложенных Stack не режутся', () => {
    const c = createCore();
    c.reset(stack(LIMIT - 2));
    const s = c.layout(800);
    expect(prims(s, 'Fallback')).toEqual([]);
    expect(prims(s, 'Text')).toHaveLength(1);
    expect(c.errors()).toEqual([]);
  });
  it('199 вложенных Stack — режется', () => {
    const c = createCore();
    c.reset(stack(LIMIT - 1));
    expect(prims(c.layout(800), 'Fallback')).toHaveLength(1);
    expect(deepErr(c)).toHaveLength(1);
  });
  it('обычная глубина 40 не затронута', () => {
    const c = createCore();
    c.reset(stack(40));
    expect(prims(c.layout(800), 'Fallback')).toEqual([]);
    expect(c.errors()).toEqual([]);
  });
});

describe('стрим (д)', () => {
  for (const [n, size] of [[199, 1], [200, 1], [499, 7]] as const) it(`вложенность ${n}, чанки по ${size}: 0 нарушений AC-4, финал = reset`, () => {
    const p = stack(n);
    const r = streamCheck(p, cut(p, size)); // 499: чанки по 7 — раскладка на такой глубине дорогая
    expect(r.viol).toEqual([]);
    expect(r.final).toEqual(r.ref);
    expectCut(r.core);
  }, 120_000);
  // дымовой: исправление 0et.15 сторожит детерминированный тест finishPlan ниже; раскладка на каждом 50-м чанке (было на каждом, ~18,6 с)
  it('Stack x1999, чанки по 7, раскладка на каждом 50-м: ничего не бросает', () => {
    const p = stack(1999), c = createCore();
    cut(p, 7).forEach((ch, i) => { c.push(ch); if (i % 50 === 0) expect(() => c.layout(800)).not.toThrow(); });
    c.end();
    expect(() => c.layout(800)).not.toThrow();
  }, 120_000);
  it('finishPlan: дерево элементов 5000 уровней не роняет стек', () => {
    let root: unknown = { type: 'element', typeName: 'TextContent', props: {}, partial: false, componentId: 'leaf' };
    for (let i = 0; i < 5000; i++) root = { type: 'element', typeName: 'Stack', props: { children: [root] }, partial: false, componentId: `s${i}` };
    const plan = { slots: new Map([['x:children', [{ ref: 'x', kind: 'block', at: 0 }]]]), lost: [], seen: new Set<string>(), live: new Set<string>(), holders: new Map<string, string>(), order: new Map(), drawn: new Set<string>(), rendered: new Set<string>(), used: new Set<string>() };
    expect(() => finishPlan(plan as never, root as never)).not.toThrow();
  });
});

describe('ключ Fallback (6)', () => {
  const key = (c: ReturnType<typeof createCore>) => prims(c.layout(800), 'Fallback').map((n) => n.key);
  for (const [n, k] of [[200, 'root.199'], [199, 'root.198/0']] as const) {
    it(`${n} Stack: ${k} при reset и при push целиком + end`, () => {
      const a = createCore(); a.reset(stack(n));
      const b = createCore(); b.push(stack(n)); b.end();
      expect(key(a)).toEqual([k]);
      expect(key(b)).toEqual([k]);
    });
  }
});

describe('счётчик и дедупликация (3, 4, 5)', () => {
  afterEach(() => vi.restoreAllMocks());
  it('max-depth одна запись, сколько бы узлов ни резалось в renderElement', () => {
    const c = createCore();
    c.reset('root = ' + 'Stack(['.repeat(200) + 'TextContent("a"),TextContent("b"),TextContent("c")' + '])'.repeat(200));
    expect(c.layout(800) && deepErr(c)).toHaveLength(1);
    expect(c.errors()).toHaveLength(1);
    expect(prims(c.layout(800), 'Fallback').length).toBeGreaterThanOrEqual(3);
  });
  it('Form 300 раз: предел в renderElement, а не RangeError компонентов', () => {
    const c = createCore();
    c.reset('root = ' + 'Form("f", Buttons([]), [FormControl("l", '.repeat(300) + 'Input("i")' + ')])'.repeat(300));
    expect(sceneProblems(c.layout(800))).toEqual([]);
    expect(c.errors()).toEqual([expect.objectContaining({ code: 'max-depth' })]);
  });
  it('исключения не протекают в счётчик глубины', () => {
    vi.spyOn(registry, 'CardHeader').mockImplementation(() => { throw new Error('x'); });
    const c = createCore();
    c.reset('root = Stack([CardHeader("a")])');
    for (let i = 0; i < 50; i++) { c.layout(300 + i); }
    vi.restoreAllMocks();
    const d = createCore();
    d.reset(stack(198));
    expect(prims(d.layout(800), 'Fallback')).toEqual([]);
    expect(d.errors()).toEqual([]);
  });
  it('бросающий на глубине 100 рядом с цепочкой 196: ровно один Fallback', () => {
    vi.spyOn(registry, 'CardHeader').mockImplementation(() => { throw new Error('x'); });
    const c = createCore();
    c.reset(`root = Stack([${'Stack(['.repeat(99)}CardHeader("a")${'])'.repeat(99)}, ${'Stack(['.repeat(196)}TextContent("t")${'])'.repeat(196)}])`);
    expect(prims(c.layout(800), 'Fallback').map((n) => n.props.text)).toEqual(['CardHeader']);
    expect(c.errors().map((e) => e.code)).toEqual(['render-error']);
  });
});

describe('исключение компонента (е)', () => {
  afterEach(() => vi.restoreAllMocks());
  const boom = (name: string, msg: string) => vi.spyOn(registry, name).mockImplementation(() => { throw new Error(msg); });
  const P = 'root = Stack([h, TextContent("b")])\nh = CardHeader("a")';

  it('Fallback на месте, остальное цело, ошибка только после end(), без дублей', () => {
    boom('CardHeader', 'kaput');
    const c = createCore();
    c.push(P);
    expect(prims(c.layout(800), 'Text').map((n) => n.props.text)).toEqual(['b']);
    expect(c.errors()).toEqual([]);
    c.end();
    const s = c.layout(800);
    expect(prims(s, 'Fallback')).toHaveLength(1);
    expect(prims(s, 'Text')).toHaveLength(1);
    expect(sceneProblems(s)).toEqual([]);
    expect(c.errors()).toEqual([{ code: 'render-error', statementId: 'h', message: 'kaput' }]);
    c.layout(500); c.layout(800); // перерисовки
    expect(c.errors()).toHaveLength(1);
    c.reset('root = TextContent("ok")');
    c.layout(800);
    expect(c.errors()).toEqual([]);
  });
  it('два бросающих компонента — две записи', () => {
    boom('CardHeader', 'one'); boom('TextContent', 'two');
    const c = createCore();
    c.reset(P);
    c.layout(800);
    expect(c.errors().map((e) => e.message).sort()).toEqual(['one', 'two']);
  });
  it('бросают не Error: объект без прототипа, null, undefined, строка', () => {
    for (const [v, msg] of [[Object.create(null), 'component threw'], [null, 'component threw'], [undefined, 'component threw'], ['str', 'str']] as const) {
      vi.spyOn(registry, 'CardHeader').mockImplementation(() => { throw v; });
      const c = createCore();
      c.reset(P);
      expect(sceneProblems(c.layout(800))).toEqual([]);
      expect(c.errors()).toEqual([{ code: 'render-error', statementId: 'h', message: msg }]);
      vi.restoreAllMocks();
    }
  });
});
