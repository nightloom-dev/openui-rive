// applyPatch (SPEC §5.6, AC-8): построчный merge во время стрима патча и финальный merge.
import fs from 'node:fs';
import path from 'node:path';
import { mergeStatements } from '@openuidev/lang-core';
import { describe, expect, it, vi } from 'vitest';
import { sceneProblems, type Scene } from '../../src/contracts/index';
import { createCore } from '../../src/index';
import { createHarness } from '../conformance/canonical';

const FIX = path.resolve(import.meta.dirname, '../conformance/fixtures/1.0');
const fixtureLib = JSON.parse(fs.readFileSync(path.join(FIX, 'library.json'), 'utf8'));
const harness = createHarness(fixtureLib);
const read = (id: string, f: string) => fs.readFileSync(path.join(FIX, 'editing', id, f), 'utf8');
const cases = fs.readdirSync(path.join(FIX, 'editing'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);

const cut = (s: string, n: number) => Array.from({ length: Math.ceil(s.length / n) }, (_, i) => s.slice(i * n, (i + 1) * n));
const lines = (s: string) => s.match(/[^\n]*\n|[^\n]+/g) ?? [];
// маленький детерминированный генератор (LCG), без Math.random
const rng = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const randomCut = (s: string, next: () => number) => {
  const out: string[] = [];
  for (let i = 0; i < s.length;) { const n = 1 + Math.floor(next() * 12); out.push(s.slice(i, i + n)); i += n; }
  return out;
};
// stream/justPatched — телеметрия патча, у батча её нет (tests/core/stream-telemetry.test.ts)
const json = (s: Scene) => JSON.stringify(s, (k, v) => (k === 'stream' || k === 'justPatched' ? undefined : v));
const byLabel = (s: Scene, label: string) => s.nodes.find((n) => n.label === label)!;

function make(program: string, opts: Record<string, unknown> = {}) {
  const c = createCore(opts);
  c.reset(program);
  return c;
}
/** Финальный результат патча: сцена и $state должны совпасть со свежим ядром на mergeStatements(base, patch). */
function expectMerged(c: ReturnType<typeof createCore>, base: string, patch: string, opts: Record<string, unknown> = {}) {
  const ref = make(mergeStatements(base, patch), opts);
  expect(json(c.layout(400))).toBe(json(ref.layout(400)));
  // language.md §7: удаление декларации `$x = null` не удаляет ключ из store (как на main) — исключаем его из ожидаемого
  const want = ref.state(), got = c.state();
  for (const k of Object.keys(got)) if (!(k in want) && new RegExp(`^${k.replace('$', '\\$')} = null`, 'm').test(patch)) delete got[k];
  expect(got).toEqual(want);
}
function stream(c: ReturnType<typeof createCore>, chunks: string[]) {
  chunks.forEach((ch, i) => {
    c.applyPatch(ch, i === chunks.length - 1);
    expect(sceneProblems(c.layout(400))).toEqual([]);
  });
  if (!chunks.length) c.applyPatch('', true);
}

describe('applyPatch: фикстуры editing/', () => {
  for (const id of cases) {
    const input = read(id, 'input.oui'), patch = read(id, 'patch.oui');
    const expected = JSON.parse(read(id, 'expected.json'));
    const splits: [string, string[]][] = [['по 1', cut(patch, 1)], ['по 7', cut(patch, 7)], ['по строкам', lines(patch)], ['одним куском', [patch]]];
    it(`${id}: итог совпадает со спекой`, () => {
      expect(harness.check(id, { input, patch }, expected)).toEqual([]);
    });
    it.each(splits)(`${id}: чанки %s`, (_, chunks) => {
      const c = make(input, { library: fixtureLib });
      stream(c, chunks);
      expectMerged(c, input, patch, { library: fixtureLib });
    });
  }
});

const BASE = 'root = Stack([a, b])\na = TextContent("A")\nb = TextContent("B")\n';

describe('applyPatch: во время стрима', () => {
  it('слияние отстаёт на один statement: последний мержится, когда начался следующий или пришёл done', () => {
    const c = make(BASE);
    const before = c.layout(400);
    const wake = vi.fn();
    c.onChange(wake);
    c.applyPatch('a = TextCont', false); // фаза settled -> streaming: одно уведомление
    c.applyPatch('ent("A2")', false);
    c.applyPatch('\n', false); // строка закрыта, но граница предварительная
    expect(c.layout(400).nodes).toEqual(before.nodes);
    expect(wake).toHaveBeenCalledTimes(1);
    c.applyPatch('b = T', false); // начался следующий statement
    expect(wake).toHaveBeenCalledTimes(2);
    expect(json(c.layout(400))).toContain('"A2"');
    const mid = c.layout(400);
    c.applyPatch('ext', false); // чанк без новой завершённой части: без onChange и та же сцена
    expect(wake).toHaveBeenCalledTimes(2);
    expect(c.layout(400)).toBe(mid);
    c.applyPatch('Content("B2")', false);
    expect(wake).toHaveBeenCalledTimes(2);
    expect(json(c.layout(400))).not.toContain('"B2"');
    c.applyPatch('', true);
    expect(wake).toHaveBeenCalledTimes(3);
    expect(json(c.layout(400))).toContain('"B2"');
  });

  it('граница подтверждается первым символом тела следующего statement, каким бы чанком он ни пришёл', () => {
    const c = make(BASE);
    c.applyPatch('a = TextContent("A2")\n', false);
    c.applyPatch('b =', false);
    expect(c.layout(400).nodes.map((n) => n.props.text)).toEqual(['A', 'B']);
    c.applyPatch(' Text', false); // чанк без \n и без =: a уже завершён
    expect(c.layout(400).nodes.map((n) => n.props.text)).toEqual(['A2', 'B']);
    c.applyPatch('Content(', false);
    c.applyPatch('"B2")', false);
    expect(c.layout(400).nodes.map((n) => n.props.text)).toEqual(['A2', 'B']);
    c.applyPatch('', true);
    expect(c.layout(400).nodes.map((n) => n.props.text)).toEqual(['A2', 'B2']);
  });

  it('чанк с двумя переводами строки: следующий чанк без \\n всё равно подтверждает границу', () => {
    const c = make(BASE);
    c.applyPatch('a = TextContent("A2")\nb = TextContent("B2")\nc =', false);
    expect(c.layout(400).nodes.map((n) => n.props.text)).toEqual(['A2', 'B']);
    c.applyPatch(' Text', false);
    expect(c.layout(400).nodes.map((n) => n.props.text)).toEqual(['A2', 'B2']);
  });

  it.each([['\n'], ['\r\n'], ['\n\n'], [' \n  ']])('перевод строки отдельным пробельным чанком %j не откладывает слияние до done', (nl) => {
    const c = make(BASE);
    for (const ch of ['a = TextContent("A2")', nl, 'b', ' =']) c.applyPatch(ch, false);
    expect(c.layout(400).nodes.map((n) => n.props.text)).toEqual(['A', 'B']);
    c.applyPatch(' TextContent("B2")', false); // у b появилось тело: a завершён
    expect(c.layout(400).nodes.map((n) => n.props.text)).toEqual(['A2', 'B']);
    c.applyPatch(')', false);
    expect(c.layout(400).nodes.map((n) => n.props.text)).toEqual(['A2', 'B']);
  });

  it('merge, не изменивший текст, не зовёт onChange', () => {
    const c = make(BASE);
    const before = c.layout(400), wake = vi.fn();
    c.onChange(wake);
    c.applyPatch('a = TextContent("A")\nb = T', false); // a тот же: текст не менялся, уведомление только о фазе
    expect(wake).toHaveBeenCalledTimes(1);
    expect(c.layout(400).nodes).toEqual(before.nodes);
    expect(c.layout(400).nodes.some((n) => n.justPatched)).toBe(false);
  });

  it('многострочный statement не мержится, пока скобки не закрыты', () => {
    const c = make(BASE);
    const before = c.layout(400);
    c.applyPatch('root = Stack([\n', false);
    c.applyPatch('a,\n', false);
    c.applyPatch('b\n', false);
    const open = c.layout(400); // фаза streaming
    expect(open.nodes).toEqual(before.nodes);
    c.applyPatch('])\n', false);
    expect(c.layout(400)).toBe(open); // закрыт, но последний
    c.applyPatch('a = TextContent("A3")\n', false);
    expect(c.layout(400)).not.toBe(open); // слит до done
    c.applyPatch('', true);
    expectMerged(c, BASE, 'root = Stack([\na,\nb\n])\na = TextContent("A3")\n');
  });

  it('x = null удаляет x и только недостижимое от root', () => {
    const base = 'root = Stack([a, b, c])\n$s = 1\na = TextContent("A")\nb = TextContent("B")\nc = TextContent("C")\nd = TextContent("D")\n';
    const c = make(base);
    c.applyPatch('b = null\nz = T', false);
    const texts = c.layout(400).nodes.map((n) => n.props.text);
    expect(texts).toEqual(['A', 'C']); // d недостижим и не рисуется, b удалён
    c.applyPatch('', true);
    expectMerged(c, base, 'b = null\nz = T');
    expect(c.state().$s).toBe(1);
  });

  it('промежуточное состояние считается от base: строка 1 убирает ссылку, строка 2 возвращает', () => {
    const patch = 'root = Stack([a])\nroot = Stack([a, b])\n';
    const c = make(BASE);
    for (const ch of cut(patch, 5)) c.applyPatch(ch, false);
    c.applyPatch('', true);
    expectMerged(c, BASE, patch);
    expect(c.layout(400).nodes.map((n) => n.props.text)).toEqual(['A', 'B']);
  });
});

const DASH = [
  '$q = "init"',
  'root = Stack([Card([CardHeader("Дашборд"), tabs, chart, tbl]), form])',
  'tabs = Tabs([TabItem("a", "Alpha", [TextContent("alpha body")]), TabItem("b", "Beta", [TextContent("beta body")])])',
  'chart = BarChart(["W1", "W2"], [Series("Rev", [10, 20])])',
  'tbl = Table([Col("Name", ["x", "y"]), Col("N", [1, 2], "number")])',
  'form = Form("f", Buttons([Button("Send", @ToAssistant("send"))]), [FormControl("E", Input("email", "inform", "text", null, $q))])',
  '',
].join('\n');
const WEEKS = 'chart = BarChart(["W1", "W2", "W3"], [Series("Rev", [11, 22, 33])])\nnote = Separator()\n';

describe('applyPatch: дашборд, патч «по неделям»', () => {
  it('ключи прежние, props графика другие, UI-состояние и $state сохранены', () => {
    const c = make(DASH);
    c.layout(400);
    c.dispatch({ type: 'click', key: byLabel(c.layout(400), 'Beta').key });
    const inputKey = byLabel(c.layout(400), 'inform').key;
    c.dispatch({ type: 'focus', key: inputKey });
    c.dispatch({ type: 'input', key: inputKey, value: 'a@b.c', caret: 5 });
    const before = c.layout(400);
    const pick = (s: Scene, own: boolean) => s.nodes.filter((n) => n.key.startsWith('chart') === own);
    expect(JSON.stringify(before)).toContain('beta body');
    expect(JSON.stringify(before)).not.toContain('alpha body');

    const mid: Scene[] = [];
    for (const ch of lines(WEEKS)) { c.applyPatch(ch, false); mid.push(c.layout(400)); }
    c.applyPatch('', true);
    const after = c.layout(400);
    for (const s of [...mid, after]) {
      expect(sceneProblems(s)).toEqual([]);
      expect(JSON.stringify(pick(s, false).map((n) => [n.key, n.props]))).toBe(JSON.stringify(pick(before, false).map((n) => [n.key, n.props])));
      expect(c.focusedKey()).toBe(inputKey);
      expect(byLabel(s, 'inform').props.text).toBe('a@b.c');
    }
    expect(mid[1]).not.toBe(before); // изменение видно до done
    const old = pick(before, true), now = pick(after, true);
    expect(now.length).toBeGreaterThan(old.length);
    const same = old.filter((o) => now.some((n) => n.key === o.key));
    expect(same.length).toBeGreaterThan(0);
    expect(same.some((o) => JSON.stringify([o.props, o.chart]) !== JSON.stringify((({ props, chart }) => [props, chart])(now.find((n) => n.key === o.key)!)))).toBe(true);
    expect(c.state().$q).toBe('a@b.c');
    // вкладка и ввод сохранены, поэтому целиком со свежим ядром не сравниваем: график совпадает
    const plain = (ns: Scene['nodes']) => JSON.stringify(ns.map((n) => ({ ...n, justPatched: undefined })));
    expect(plain(pick(after, true))).toBe(plain(pick(make(mergeStatements(DASH, WEEKS)).layout(400), true)));
  });
});

describe('applyPatch: крайние случаи', () => {
  it('до первого push/reset (пустая база)', () => {
    const c = createCore();
    stream(c, lines(BASE));
    c.end();
    expect(json(c.layout(400))).toBe(json(make(BASE).layout(400)));
  });

  it('во время незавершённого push: патч применяется к тексту на этот момент, push продолжает', () => {
    const c = createCore();
    c.push('root = Stack([a, b])\na = TextContent("A")\nb = TextContent("B")\n');
    c.applyPatch('a = TextContent("A2")\n', true);
    c.push('c = TextContent("C")\n');
    c.end();
    expect(c.layout(400).nodes.map((n) => n.props.text)).toEqual(['A2', 'B']);
    expect(c.errors().map((e) => e.code)).not.toContain('parse-failed');
  });

  it('push посреди патча не теряется: патч пересчитывается от нового текста', () => {
    const c = createCore();
    c.push('root = Stack([a, b])\na = TextContent("A")\n');
    c.applyPatch('a = TextContent("A2")\n', false);
    c.push('b = TextContent("B")\n');
    c.applyPatch('', true);
    c.end();
    expect(c.layout(400).nodes.map((n) => n.props.text)).toEqual(['A2', 'B']);
  });

  it('два патча подряд', () => {
    const c = make(BASE);
    stream(c, lines('a = TextContent("A2")\n'));
    stream(c, lines('b = TextContent("B2")\n'));
    expect(c.layout(400).nodes.map((n) => n.props.text)).toEqual(['A2', 'B2']);
  });

  it('done без текста и патч без завершённого statement до done', () => {
    const c = make(BASE);
    const wake = vi.fn();
    c.onChange(wake);
    c.applyPatch('', true);
    expectMerged(c, BASE, '');
    c.applyPatch('a = TextContent("A', false);
    c.applyPatch('3")', false);
    expect(json(c.layout(400))).not.toContain('A3');
    c.applyPatch('', true); // последний statement без \n сливается на done
    expect(json(c.layout(400))).toContain('A3');
  });

  it('reset посреди патча сбрасывает накопленное', () => {
    const c = make(BASE);
    c.applyPatch('a = TextContent("OLD")\nb = TextContent("O', false);
    c.reset(BASE);
    c.applyPatch('B2")\n', true);
    expect(c.layout(400).nodes.map((n) => n.props.text)).toEqual(['A', 'B']);
  });

  it('push после патча продолжает с новой строки', () => {
    const c = make('root = Stack([a, b, c])\na = TextContent("A")\n');
    c.applyPatch('b = TextContent("B")', true);
    c.push('c = TextContent("C")\n');
    expect(c.layout(400).nodes.map((n) => n.props.text)).toEqual(['A', 'B', 'C']);
  });

  it('строка с кавычкой в тексте патча не ломает итог', () => {
    const patch = 'a = TextContent("it\'s")\n';
    const c = make(BASE);
    stream(c, cut(patch, 3));
    expectMerged(c, BASE, patch);
  });
});

describe('applyPatch: границы statements по языку', () => {
  const B2 = '$dark = false\nroot = Stack([a, b])\na = TextContent("A")\nb = TextContent("B")\n';
  /** на каждом шаге ключи неизменённых узлов на месте, сцена не пустеет */
  function steps(base: string, chunks: string[]) {
    const c = make(base);
    const k0 = c.layout(400).nodes.map((n) => n.key);
    chunks.forEach((ch) => {
      c.applyPatch(ch, false);
      const s = c.layout(400);
      expect(sceneProblems(s)).toEqual([]);
      expect(s.nodes.length).toBeGreaterThan(0);
      expect(keys(s)).toEqual(k0);
    });
    return c;
  }
  const keys = (s: Scene) => s.nodes.map((n) => n.key);
  it('многострочный тернарный корень не стирает сцену', () => {
    const c = steps(B2, ['root = $dark\n', '  ? Stack([b])\n', '  : Stack([a, b])\n']);
    c.applyPatch('', true);
    expectMerged(c, B2, 'root = $dark\n  ? Stack([b])\n  : Stack([a, b])\n');
  });
  it('тернарный оператор, оборванный на `?` в конце строки', () => {
    const c = steps(B2, ['s = $dark ?\n', '  1 : 2\n']);
    c.applyPatch('', true);
    expectMerged(c, B2, 's = $dark ?\n  1 : 2\n');
  });
  it('нечётная кавычка в прозе перед оградой не портит слияние', () => {
    const chunks = ['Resized the 5" tile:\n', '```openui\n', 'root = Stack([a, TextContent("x\n', 'y"), b])\n', '```\n'];
    const c = steps(BASE, chunks.slice(0, 4));
    c.applyPatch(chunks[4]!, true);
    expectMerged(c, BASE, chunks.join(''));
  });
  it('ограда и апостроф в прозе не откладывают слияние до done', () => {
    const c = make(BASE);
    const before = c.layout(400);
    for (const ch of ["Sure, don't worry:\n", '```openui\n', 'a = TextContent("A2")\n', 'b = Tex']) c.applyPatch(ch, false);
    expect(c.layout(400)).not.toBe(before);
    expect(json(c.layout(400))).toContain('"A2"');
  });
  it('перф-страховка: патч в 400 строк по одному символу укладывается в таймаут теста', () => {
    const patch = Array.from({ length: 400 }, (_, i) => `n${i} = TextContent("v${i}")\n`).join('') + 'root = Stack([n0, n399])\n';
    const c = make(BASE);
    const t = performance.now();
    stream(c, cut(patch, 1));
    console.info(`[patch] 400 строк по 1 символу: ${Math.round(performance.now() - t)} мс`);
    expectMerged(c, BASE, patch);
  });
});

describe('applyPatch: push и повторные патчи', () => {
  it('push посреди патча не теряет statement: base дополняется, а не заменяется', () => {
    const c = createCore();
    c.push(BASE);
    const patch = 'root = Stack([a])\nroot = Stack([a, b])\n';
    c.applyPatch('root = Stack([a])\nroot = S', false); // root слит: b убран сборкой мусора из text
    expect(c.layout(400).nodes.map((n) => n.props.text)).toEqual(['A']);
    c.push('z = TextContent("Z")\n');
    c.applyPatch('tack([a, b])\n', true);
    c.end();
    expectMerged(c, BASE + 'z = TextContent("Z")\n', patch);
    expect(c.layout(400).nodes.map((n) => n.props.text)).toEqual(['A', 'B']);
  });
  it('два патча подряд, оба закрыты done: накопленный патч сбрасывается', () => {
    const c = make(BASE);
    c.applyPatch('root = Stack([a])\n', true);
    c.applyPatch('root = Stack([a, b])\n', true);
    expect(c.layout(400).nodes.map((n) => n.props.text)).toEqual(['A']);
  });
});

describe('applyPatch: повтор того же патча после reset', () => {
  it('завершённая часть прошлого патча не запоминается: тот же патч снова виден до done', () => {
    const c = make(BASE);
    const twice = () => {
      c.applyPatch('a = TextContent("A2")\n', false);
      c.applyPatch('b = T', false);
      expect(c.layout(400).nodes.map((n) => n.props.text)).toEqual(['A2', 'B']);
    };
    twice();
    c.applyPatch('extContent("B")\n', true);
    c.reset(BASE);
    twice();
  });
});

describe('applyPatch: случайные разбиения (seed)', () => {
  const programs: [string, string][] = [
    [BASE, 'root = Stack([a, b, c])\na = TextContent("A2")\nc = TextContent("C")\n'],
    [BASE, 'root = Stack([\n  b,\n  a\n])\nb = null\n'],
    [DASH, WEEKS + 'tbl = Table([Col("Name", ["x"])])\n'],
    [BASE, 'Sure! here:\n```openui\na = TextContent("A2")\n```\nBye'],
  ];
  for (const [base, patch] of [...programs, ...cases.map((id): [string, string] => [read(id, 'input.oui'), read(id, 'patch.oui')])]) {
    it(`50 разбиений: ${JSON.stringify(patch.slice(0, 24))}`, () => {
      const next = rng(42);
      for (let i = 0; i < 50; i++) {
        const c = make(base);
        stream(c, randomCut(patch, next));
        expectMerged(c, base, patch);
      }
    });
  }
});
