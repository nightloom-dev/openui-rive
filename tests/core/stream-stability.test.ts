import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { LibrarySpec } from '../../src/contracts/index';
import { createCore } from '../../src/index';
import { streamText } from '../../src/modules/core/runtime/runtime';
import { cut, streamCheck } from './ac4';

const FIX = path.resolve(import.meta.dirname, '../conformance/fixtures/1.0');
const FIX_LIB = JSON.parse(fs.readFileSync(path.join(FIX, 'library.json'), 'utf8')) as LibrarySpec;

/** Стрим кусками по n (первая граница сдвинута на k) через общий чекер AC-4; нарушения и расхождение финала с reset. */
function violations(program: string, n = 1, k = 0, library?: LibrarySpec): string[] {
  const r = streamCheck(program, [program.slice(0, k), ...cut(program.slice(k), n)].filter(Boolean), { library });
  return [...r.viol, ...(JSON.stringify(r.final) === JSON.stringify(r.ref) ? [] : ['финал != reset'])];
}
const MODES: [number, number][] = [[1, 0], [2, 0], [2, 1], [3, 0], [3, 2], [7, 0], [7, 3], [23, 0], [23, 5]];
const clean = (program: string, library?: LibrarySpec) => { for (const [n, k] of MODES) expect(violations(program, n, k, library), `чанки ${n}/${k}`).toEqual([]); };

const fixture = (dir: string, pre: string) => fs.readFileSync(path.join(FIX, dir, fs.readdirSync(path.join(FIX, dir)).find((x) => x.startsWith(pre))!, 'input.oui'), 'utf8');
const texts = (c: ReturnType<typeof createCore>) => c.layout(400).nodes.map((n) => n.props.text).filter((t) => typeof t === 'string');
const F = 'f = Form("f", bs, [fc])\nbs = Buttons([Button("Go")])\nfc = FormControl("L", Input("n"))\n';

describe('0et.11: оборванный хвостовой оператор', () => {
  it('фикстура grammar/004-comment-strip', () => clean(fixture('grammar', '004'), FIX_LIB));
  const T = '\nt = TextContent("a")\nu = TextContent("b")\n';
  it.each([
    ['// в конце файла без перевода строки', 'root = Stack([t, u]) // c'],
    ['// комментарий до конца строки', 'root = Stack([t, u]) // c\n' + T],
    ['тернарник ? :', '$a = true\nroot = $a ? Stack([t]) : Stack([u])' + T],
    ['сравнение ==', '$a = 1\nroot = $a == 1 ? Stack([t]) : Stack([u])' + T],
    ['арифметика + - * /', 'root = Stack([t, u])\n$a = 1 + 2 * 3 - 4 / 2' + T],
    ['"/" внутри строк', 'root = Stack([t, u])\nt = TextContent("http://x")\nu = TextContent("a/b")\n'],
  ])('%s', (_, p) => clean(p));
  it('законное "a / b" и "//" внутри строки не срезаются', () => {
    const c = createCore({ ghosts: true });
    c.push('root = Stack([TextContent("a/');
    expect(texts(c)).toEqual(['a/']);
    c.push('b"), TextContent("http://x")])');
    expect(texts(c)).toEqual(['a/b', 'http://x']);
    const d = createCore({ ghosts: true });
    d.push('$a = 6\nroot = Stack([TextContent("" + $a / 3)])\n');
    expect(texts(d)).toEqual(['2']);
  });
  it('хвостовой "/" не меняет сцену', () => {
    const a = createCore({ ghosts: true }), b = createCore({ ghosts: true });
    a.push('root = Stack([TextContent("x")]) /');
    b.push('root = Stack([TextContent("x")])');
    expect(a.layout(400)).toEqual(b.layout(400));
  });
  it('после end() ничего не срезается: ошибка языка остаётся ошибкой', () => {
    const c = createCore({ ghosts: true });
    c.push('root = Stack([TextContent("x")]) /');
    c.end();
    expect(texts(c)).toEqual([]);
  });
});

describe('0et.16: незавершённое переопределение держит прежнее', () => {
  it('фикстура evaluation/004-duplicate-later-wins', () => clean(fixture('evaluation', '004'), FIX_LIB));
  const at = (...parts: string[]) => { const c = createCore({ ghosts: true }); const out: string[][] = []; for (const p of parts) { c.push(p); out.push(texts(c) as string[]); } return out; };
  it('t = T / t = TextContent("новый текст: прежний, после перевода строки — новый, ключ тот же', () => {
    const c = createCore({ ghosts: true }), keys: string[][] = [];
    for (const p of ['root = Stack([t])\nt = TextContent("first")\n', 't = T', 'extContent("new', ' text")', '\n']) { c.push(p); keys.push(c.layout(400).nodes.map((n) => n.key)); }
    expect(keys[1]).toEqual(keys[0]);
    expect(keys[2]).toEqual(keys[0]);
    expect(keys[3]).toEqual(keys[0]);
    expect(keys[4]).toEqual(keys[0]);
    expect(at('root = Stack([t])\nt = TextContent("first")\n', 't = TextContent("new', ' text")', '\n')).toEqual([['first'], ['first'], ['first'], ['new text']]);
  });
  it('end() применяет последнее определение без перевода строки', () => {
    const c = createCore({ ghosts: true });
    c.push('root = Stack([t])\nt = TextContent("first")\nt = TextContent("last")');
    expect(texts(c)).toEqual(['first']);
    c.end();
    expect(texts(c)).toEqual(['last']);
  });
  it('имя без раннего определения: частичный рендер, как раньше', () => {
    expect(at('root = Stack([t])\n', 't = TextContent("par')).toEqual([[], ['par']]);
  });
  it('переопределение root и $var', () => {
    clean('root = Stack([TextContent("a")])\nroot = Stack([TextContent("b")])\n');
    clean('$q = "x"\nroot = Stack([TextContent($q)])\n$q = "yy"\n');
    expect(at('$q = "x"\nroot = Stack([TextContent($q)])\n', '$q = "y')).toEqual([['x'], ['x']]);
    expect(at('root = Stack([TextContent("a")])\n', 'root = Stack([TextContent("b")')).toEqual([['a'], ['a']]);
  });
});

describe('0et.12: призраки только в рисуемом поддереве', () => {
  const cases: Record<string, string> = {
    'неактивная вкладка Tabs': 'root = Stack([Tabs([TabItem("a","A",[TextContent("x")]), TabItem("b","B",[f])])])\n' + F,
    'закрытая Modal': 'root = Stack([TextContent("x"), Modal("m", $o, [f])])\n$o = false\n' + F,
    'свёрнутый Accordion': 'root = Stack([Accordion([AccordionItem("a", "A", [f])])])\n' + F,
    'неактивный слайд Carousel': 'root = Stack([Carousel([[TextContent("x")], [f]])])\n' + F,
    'ложная ветка тернарника': 'root = Stack([$a ? f : TextContent("n")])\n$a = false\n' + F,
  };
  for (const [name, p] of Object.entries(cases)) it(name, () => { clean(p); });
  it('Tabs без призраков в корне, пока вкладка неактивна', () => {
    const c = createCore({ ghosts: true });
    c.push(cases['неактивная вкладка Tabs']!.split('bs = ')[0]!);
    expect(c.layout(400).nodes.filter((n) => n.primitive === 'Ghost')).toEqual([]);
  });
  it('видимая ссылка получает призрака, сменяемого содержимым', () => {
    const c = createCore({ ghosts: true });
    c.push('root = Stack([Tabs([TabItem("a","A",[f])])])\nf = Stack([bs])\n');
    expect(c.layout(400).nodes.some((n) => n.key === 'bs/~ghost')).toBe(true);
    c.push('bs = TextContent("go")\n');
    expect(texts(c)).toContain('go');
  });
  it('после переключения вкладки ссылки новой вкладки ведут себя как обычно', () => {
    const prog = cases['неактивная вкладка Tabs']!, cut = prog.indexOf('bs = ');
    const c = createCore({ ghosts: true });
    c.push(prog.slice(0, cut));
    const label = c.layout(400).nodes.find((n) => n.primitive === 'Tab' && n.props.label === 'B')!;
    c.dispatch({ type: 'click', key: label.key });
    expect(c.layout(400).nodes.some((n) => n.key === 'bs/~ghost')).toBe(true);
    c.push(prog.slice(cut));
    c.end();
    expect(c.layout(400).nodes.some((n) => n.key.startsWith('bs/~ghost'))).toBe(false);
    expect(texts(c)).toContain('L');
  });
});

describe('ревью 0et.11: хвосты и призраки', () => {
  const ghostsAt = (prog: string) => { const c = createCore({ ghosts: true }); c.push(prog); return c.layout(400).nodes.filter((n) => n.primitive === 'Ghost').map((n) => n.key); };
  it('grammar/004 с инлайн-ребёнком перед ссылками', () => clean('root = Stack([CardHeader("H"), t, u, v]) // the page\n# a note line\nt = TextContent("a // x")\nu = TextContent("b")\nv = TextContent("c")\n'));
  it.each(['/', '+', '-', '*', '%', '?', '&', '|', '&&', '||', '.', '<', '>', '==', '!=', '<=', '!', '=', ':', ' ?'])('хвост «%s» не меняет сцену Stack([t, TextContent, u])', (op) => {
    const base = 'root = Stack([t, TextContent("x"), u])', a = createCore({ ghosts: true }), b = createCore({ ghosts: true });
    a.push(base + op);
    b.push(base);
    expect(a.layout(400)).toEqual(b.layout(400));
  });
  it('удерживаемое переопределение root со ссылками', () => clean('root = Stack([a, TextContent("x"), b])\nroot = Stack([a, TextContent("x"), b])\na = TextContent("A")\nb = TextContent("B")\n'));
  it('тернарник и число с точкой: хвосты ? : и .', () => {
    clean('root = Stack([TextContent("" + x)])\nx = 1 ? 2 : 3\n');
    clean('root = Stack([TextContent("" + 1.5)])\n');
  });
  it('streamText режет только оператор, пробелы остаются', () => {
    expect(streamText('x = "a" + 1 *')).toBe('x = "a" + 1 ');
    expect(streamText('x = "a" + 1 * ')).toBe('x = "a" + 1 ');
  });
  it('переопределение другим компонентом: старое до перевода строки, потом Callout, финал = reset', () => {
    const keys = (c: ReturnType<typeof createCore>) => c.layout(400).nodes.map((n) => n.key);
    const c = createCore({ ghosts: true });
    c.push('root = Stack([t])\nt = TextContent("first")\n');
    const k0 = keys(c);
    c.push('t = Callout("info", "T", "second")');
    expect(texts(c)).toEqual(['first']);
    expect(keys(c)).toEqual(k0);
    c.push('\n');
    expect(c.layout(400).nodes.some((n) => JSON.stringify(n.props).includes('second'))).toBe(true);
    expect(texts(c)).not.toContain('first');
    c.end();
    const ref = createCore({ ghosts: true });
    ref.reset('root = Stack([t])\nt = TextContent("first")\nt = Callout("info", "T", "second")\n');
    expect(c.layout(400)).toEqual(ref.layout(400));
  });
  const ML = '$c = true\nroot = Stack([t])\nt = TextContent("first")\nt = $c\n  ? TextContent("yes")\n  : TextContent("no")\n';
  it('многострочное переопределение: первое определение рисуется, финал = reset', () => {
    const c = createCore({ ghosts: true });
    c.push(ML.split('t = $c')[0]!);
    expect(texts(c)).toEqual(['first']);
    c.push(ML.split('first")\n')[1]!);
    c.end();
    const ref = createCore({ ghosts: true });
    ref.reset(ML);
    expect(c.layout(400)).toEqual(ref.layout(400));
  });
  it('0et.28: многострочное переопределение без скобок не роняет узел', () => { expect(violations(ML)).toEqual([]); });
  const R = 'root = Stack([t])\nt = TextContent("first")\n';
  it.each([
    ['тернарник на трёх строках', '$c = true\n' + R + 't = $c\n  ? TextContent("yes")\n  : TextContent("no")\n'],
    ['тернарная цепочка на 8 строк', '$a = 3\n' + R + 't = $a == 1\n  ? TextContent("one")\n  : $a == 2\n  ? TextContent("two")\n  : $a == 3\n  ? TextContent("three")\n  : TextContent("other")\n'],
    ['перенос после бинарного оператора', '$s = 0\nroot = Stack([TextContent($s)])\n$s = 2 +\n  3\nu = TextContent("u")\n'],
    ['скобки на нескольких строках', R + 't = TextContent(\n  "a" +\n  "b"\n)\nu = TextContent("u")\n'],
    ['$state многострочным значением', '$s = 1\nroot = Stack([TextContent($s)])\n$s = true\n  ? 2\n  : 3\n'],
    ['два переопределения подряд', '$s = 0\nroot = Stack([TextContent($s)])\n$s = true\n  ? 2\n  : 3\n$s = false\n  ? 4\n  : 5\n'],
    ['пустая строка и комментарий после', '$s = 0\nroot = Stack([TextContent($s)])\n$s = true\n  ? 2\n  : 3\n\n// c\nu = TextContent("u")\n'],
    ['CRLF', ('$c = true\n' + R + 't = $c\n  ? TextContent("yes")\n  : TextContent("no")\n').replace(/\n/g, '\r\n')],
    ['CRLF, $state и следующий statement', ('$s = 0\nroot = Stack([TextContent($s)])\n$s = true\n  ? 2\n  : 3\nu = TextContent("u")\n').replace(/\n/g, '\r\n')],
  ])('0et.28: %s', (_, p) => clean(p));
  it('0et.28: удержание снимается на end(), первое определение не задерживается', () => {
    const c = createCore({ ghosts: true });
    c.push('root = Stack([t])\nt = TextContent("first")\nt = $c\n  ? TextContent("yes")');
    expect(texts(c)).toEqual(['first']);
    c.end();
    expect(streamText('root = Stack([t])\nt = $c\n  ? 1')).toBe('root = Stack([t])\nt = $c\n  ? 1');
    expect(streamText('t = 1\nt = 2\n  ? 3')).toBe('t = 1\n');
    expect(streamText('t = 1\nt = ( 2\n+ 3')).toBe('t = 1\nt = ( 2\n+ 3'.slice(0, 6));
  });
  it('ссылки внутри видимых графика, Table, ListBlock, OverviewCardBlock сохраняют корневых призраков', () => {
    expect(ghostsAt('root = Stack([BarChart(["a"], [s1])])\ns1 = Series("x", d1)\n')).toContain('d1/~ghost');
    expect(ghostsAt('root = Stack([Table([c1])])\nc1 = Col("Name", names)\n')).toContain('names/~ghost');
    expect(ghostsAt('root = Stack([ListBlock([li1])])\nli1 = ListItem(title1)\n')).toContain('title1/~ghost');
    expect(ghostsAt('root = Stack([OverviewCardBlock([om1])])\nom1 = OverviewCardItem("m1", tx, "v")\n')).toContain('tx/~ghost');
  });
  it('галерея: logo/~ghost есть во вкладке Overview до прихода logo', () => {
    const g = fs.readFileSync(path.resolve(import.meta.dirname, '../../spec/gallery.oui'), 'utf8');
    expect(ghostsAt(g.slice(0, g.indexOf('\nlogo = ') + 1))).toContain('logo/~ghost');
  });
});
