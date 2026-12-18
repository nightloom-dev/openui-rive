import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { LibrarySpec } from '../../src/contracts/index';
import { createCore } from '../../src/index';
import { streamText } from '../../src/modules/core/runtime/runtime';
import { cut, streamCheck } from './ac4';

const FIX = path.resolve(import.meta.dirname, '../conformance/fixtures/1.0');
const FIX_LIB = JSON.parse(fs.readFileSync(path.join(FIX, 'library.json'), 'utf8')) as LibrarySpec;

/** Streams in chunks of size n (first boundary shifted by k) via streamCheck; returns violations and final vs reset mismatch. */
function violations(program: string, n = 1, k = 0, library?: LibrarySpec): string[] {
  const r = streamCheck(program, [program.slice(0, k), ...cut(program.slice(k), n)].filter(Boolean), { library });
  return [...r.viol, ...(JSON.stringify(r.final) === JSON.stringify(r.ref) ? [] : ['final != reset'])];
}
const MODES: [number, number][] = [[1, 0], [2, 0], [2, 1], [3, 0], [3, 2], [7, 0], [7, 3], [23, 0], [23, 5]];
const clean = (program: string, library?: LibrarySpec) => { for (const [n, k] of MODES) expect(violations(program, n, k, library), `chunks ${n}/${k}`).toEqual([]); };

const fixture = (dir: string, pre: string) => fs.readFileSync(path.join(FIX, dir, fs.readdirSync(path.join(FIX, dir)).find((x) => x.startsWith(pre))!, 'input.oui'), 'utf8');
const texts = (c: ReturnType<typeof createCore>) => c.layout(400).nodes.map((n) => n.props.text).filter((t) => typeof t === 'string');
const F = 'f = Form("f", bs, [fc])\nbs = Buttons([Button("Go")])\nfc = FormControl("L", Input("n"))\n';

describe('truncated trailing operator', () => {
  it('fixture grammar/004-comment-strip', () => clean(fixture('grammar', '004'), FIX_LIB));
  const T = '\nt = TextContent("a")\nu = TextContent("b")\n';
  it.each([
    ['// at EOF without newline', 'root = Stack([t, u]) // c'],
    ['// comment to end of line', 'root = Stack([t, u]) // c\n' + T],
    ['ternary ? :', '$a = true\nroot = $a ? Stack([t]) : Stack([u])' + T],
    ['comparison ==', '$a = 1\nroot = $a == 1 ? Stack([t]) : Stack([u])' + T],
    ['arithmetic + - * /', 'root = Stack([t, u])\n$a = 1 + 2 * 3 - 4 / 2' + T],
    ['"/" inside strings', 'root = Stack([t, u])\nt = TextContent("http://x")\nu = TextContent("a/b")\n'],
  ])('%s', (_, p) => clean(p));
  it('valid "a / b" and "//" inside strings are not trimmed', () => {
    const c = createCore({ ghosts: true });
    c.push('root = Stack([TextContent("a/');
    expect(texts(c)).toEqual(['a/']);
    c.push('b"), TextContent("http://x")])');
    expect(texts(c)).toEqual(['a/b', 'http://x']);
    const d = createCore({ ghosts: true });
    d.push('$a = 6\nroot = Stack([TextContent("" + $a / 3)])\n');
    expect(texts(d)).toEqual(['2']);
  });
  it('trailing "/" does not alter scene', () => {
    const a = createCore({ ghosts: true }), b = createCore({ ghosts: true });
    a.push('root = Stack([TextContent("x")]) /');
    b.push('root = Stack([TextContent("x")])');
    expect(a.layout(400)).toEqual(b.layout(400));
  });
  it('nothing is trimmed after end(): syntax errors remain errors', () => {
    const c = createCore({ ghosts: true });
    c.push('root = Stack([TextContent("x")]) /');
    c.end();
    expect(texts(c)).toEqual([]);
  });
});

describe('incomplete redefinition holds previous definition', () => {
  it('fixture evaluation/004-duplicate-later-wins', () => clean(fixture('evaluation', '004'), FIX_LIB));
  const at = (...parts: string[]) => { const c = createCore({ ghosts: true }); const out: string[][] = []; for (const p of parts) { c.push(p); out.push(texts(c) as string[]); } return out; };
  it('t = T / t = TextContent("new text: keeps previous until newline, then switches while preserving key', () => {
    const c = createCore({ ghosts: true }), keys: string[][] = [];
    for (const p of ['root = Stack([t])\nt = TextContent("first")\n', 't = T', 'extContent("new', ' text")', '\n']) { c.push(p); keys.push(c.layout(400).nodes.map((n) => n.key)); }
    expect(keys[1]).toEqual(keys[0]);
    expect(keys[2]).toEqual(keys[0]);
    expect(keys[3]).toEqual(keys[0]);
    expect(keys[4]).toEqual(keys[0]);
    expect(at('root = Stack([t])\nt = TextContent("first")\n', 't = TextContent("new', ' text")', '\n')).toEqual([['first'], ['first'], ['first'], ['new text']]);
  });
  it('end() applies the final definition even without trailing newline', () => {
    const c = createCore({ ghosts: true });
    c.push('root = Stack([t])\nt = TextContent("first")\nt = TextContent("last")');
    expect(texts(c)).toEqual(['first']);
    c.end();
    expect(texts(c)).toEqual(['last']);
  });
  it('first definition without prior binding renders partially as usual', () => {
    expect(at('root = Stack([t])\n', 't = TextContent("par')).toEqual([[], ['par']]);
  });
  it('redefining root and $var', () => {
    clean('root = Stack([TextContent("a")])\nroot = Stack([TextContent("b")])\n');
    clean('$q = "x"\nroot = Stack([TextContent($q)])\n$q = "yy"\n');
    expect(at('$q = "x"\nroot = Stack([TextContent($q)])\n', '$q = "y')).toEqual([['x'], ['x']]);
    expect(at('root = Stack([TextContent("a")])\n', 'root = Stack([TextContent("b")')).toEqual([['a'], ['a']]);
  });
});

describe('ghosts appear only in the rendered subtree', () => {
  const cases: Record<string, string> = {
    'inactive Tabs item': 'root = Stack([Tabs([TabItem("a","A",[TextContent("x")]), TabItem("b","B",[f])])])\n' + F,
    'closed Modal': 'root = Stack([TextContent("x"), Modal("m", $o, [f])])\n$o = false\n' + F,
    'collapsed Accordion': 'root = Stack([Accordion([AccordionItem("a", "A", [f])])])\n' + F,
    'inactive Carousel slide': 'root = Stack([Carousel([[TextContent("x")], [f]])])\n' + F,
    'false ternary branch': 'root = Stack([$a ? f : TextContent("n")])\n$a = false\n' + F,
  };
  for (const [name, p] of Object.entries(cases)) it(name, () => { clean(p); });
  it('Tabs emits no root ghosts while tab is inactive', () => {
    const c = createCore({ ghosts: true });
    c.push(cases['inactive Tabs item']!.split('bs = ')[0]!);
    expect(c.layout(400).nodes.filter((n) => n.primitive === 'Ghost')).toEqual([]);
  });
  it('visible reference gets a ghost replaced by content', () => {
    const c = createCore({ ghosts: true });
    c.push('root = Stack([Tabs([TabItem("a","A",[f])])])\nf = Stack([bs])\n');
    expect(c.layout(400).nodes.some((n) => n.key === 'bs/~ghost')).toBe(true);
    c.push('bs = TextContent("go")\n');
    expect(texts(c)).toContain('go');
  });
  it('after switching tabs, refs in the newly active tab resolve normally', () => {
    const prog = cases['inactive Tabs item']!, cut = prog.indexOf('bs = ');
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

describe('trailing expressions, multiline redefinitions, and ghosts', () => {
  const ghostsAt = (prog: string) => { const c = createCore({ ghosts: true }); c.push(prog); return c.layout(400).nodes.filter((n) => n.primitive === 'Ghost').map((n) => n.key); };
  it('grammar/004 with inline child before refs', () => clean('root = Stack([CardHeader("H"), t, u, v]) // the page\n# a note line\nt = TextContent("a // x")\nu = TextContent("b")\nv = TextContent("c")\n'));
  it.each(['/', '+', '-', '*', '%', '?', '&', '|', '&&', '||', '.', '<', '>', '==', '!=', '<=', '!', '=', ':', ' ?'])('trailing "%s" does not alter Stack([t, TextContent, u]) scene', (op) => {
    const base = 'root = Stack([t, TextContent("x"), u])', a = createCore({ ghosts: true }), b = createCore({ ghosts: true });
    a.push(base + op);
    b.push(base);
    expect(a.layout(400)).toEqual(b.layout(400));
  });
  it('held root redefinition with references', () => clean('root = Stack([a, TextContent("x"), b])\nroot = Stack([a, TextContent("x"), b])\na = TextContent("A")\nb = TextContent("B")\n'));
  it('ternary and decimal numbers: trailing ? : and .', () => {
    clean('root = Stack([TextContent("" + x)])\nx = 1 ? 2 : 3\n');
    clean('root = Stack([TextContent("" + 1.5)])\n');
  });
  it('streamText trims only the operator while preserving spaces', () => {
    expect(streamText('x = "a" + 1 *')).toBe('x = "a" + 1 ');
    expect(streamText('x = "a" + 1 * ')).toBe('x = "a" + 1 ');
  });
  it('incomplete array element expression waits for `,`/`]`: chart point values never spike', () => {
    const p = '$g = 30\nroot = LineChart(["a", "b", "c"], [Series("s", [@Round(100 * (1 + $g / 100 * 1 / 3)), @Round(100 * (1 + $g / 100 * 2 / 3)), @Round(100 * (1 + $g / 100))])])\n';
    const final = [110, 120, 130], c = createCore({ ghosts: false });
    for (const ch of p) {
      c.push(ch);
      const v = c.layout(400).nodes.find((n) => n.chart)?.chart?.series[0]?.values ?? [];
      expect(v).toEqual(final.slice(0, v.length));
    }
    c.end();
    expect(c.layout(400).nodes.find((n) => n.chart)?.chart?.series[0]?.values).toEqual(final);
    expect(streamText('x = [$a[1 + 1')).toBe('x = ['); // `[` after identifier is indexing: outer array element stays held
    expect(streamText('x = Stack([Button("b", @Reset($a')).toBe('x = Stack([Button("b", @Reset($a'); // component element streams normally
  });
  it('redefinition with a different component holds old until newline, then Callout, final matches reset', () => {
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
  it('multiline redefinition: first definition stays rendered, final matches reset', () => {
    const c = createCore({ ghosts: true });
    c.push(ML.split('t = $c')[0]!);
    expect(texts(c)).toEqual(['first']);
    c.push(ML.split('first")\n')[1]!);
    c.end();
    const ref = createCore({ ghosts: true });
    ref.reset(ML);
    expect(c.layout(400)).toEqual(ref.layout(400));
  });
  it('multiline redefinition without parens does not drop node', () => { expect(violations(ML)).toEqual([]); });
  const R = 'root = Stack([t])\nt = TextContent("first")\n';
  it.each([
    ['three-line ternary', '$c = true\n' + R + 't = $c\n  ? TextContent("yes")\n  : TextContent("no")\n'],
    ['8-line ternary chain', '$a = 3\n' + R + 't = $a == 1\n  ? TextContent("one")\n  : $a == 2\n  ? TextContent("two")\n  : $a == 3\n  ? TextContent("three")\n  : TextContent("other")\n'],
    ['line break after binary operator', '$s = 0\nroot = Stack([TextContent($s)])\n$s = 2 +\n  3\nu = TextContent("u")\n'],
    ['multiline parenthesized call', R + 't = TextContent(\n  "a" +\n  "b"\n)\nu = TextContent("u")\n'],
    ['multiline $state value', '$s = 1\nroot = Stack([TextContent($s)])\n$s = true\n  ? 2\n  : 3\n'],
    ['two consecutive redefinitions', '$s = 0\nroot = Stack([TextContent($s)])\n$s = true\n  ? 2\n  : 3\n$s = false\n  ? 4\n  : 5\n'],
    ['blank line and trailing comment', '$s = 0\nroot = Stack([TextContent($s)])\n$s = true\n  ? 2\n  : 3\n\n// c\nu = TextContent("u")\n'],
    ['CRLF', ('$c = true\n' + R + 't = $c\n  ? TextContent("yes")\n  : TextContent("no")\n').replace(/\n/g, '\r\n')],
    ['CRLF, $state and next statement', ('$s = 0\nroot = Stack([TextContent($s)])\n$s = true\n  ? 2\n  : 3\nu = TextContent("u")\n').replace(/\n/g, '\r\n')],
  ])('multiline redef: %s', (_, p) => clean(p));
  it('multiline hold releases on end(), first definition is not delayed', () => {
    const c = createCore({ ghosts: true });
    c.push('root = Stack([t])\nt = TextContent("first")\nt = $c\n  ? TextContent("yes")');
    expect(texts(c)).toEqual(['first']);
    c.end();
    expect(streamText('root = Stack([t])\nt = $c\n  ? 1')).toBe('root = Stack([t])\nt = $c\n  ? 1');
    expect(streamText('t = 1\nt = 2\n  ? 3')).toBe('t = 1\n');
    expect(streamText('t = 1\nt = ( 2\n+ 3')).toBe('t = 1\nt = ( 2\n+ 3'.slice(0, 6));
  });
  it('refs inside visible chart, Table, ListBlock, OverviewCardBlock keep root ghosts', () => {
    expect(ghostsAt('root = Stack([BarChart(["a"], [s1])])\ns1 = Series("x", d1)\n')).toContain('d1/~ghost');
    expect(ghostsAt('root = Stack([Table([c1])])\nc1 = Col("Name", names)\n')).toContain('names/~ghost');
    expect(ghostsAt('root = Stack([ListBlock([li1])])\nli1 = ListItem(title1)\n')).toContain('title1/~ghost');
    expect(ghostsAt('root = Stack([OverviewCardBlock([om1])])\nom1 = OverviewCardItem("m1", tx, "v")\n')).toContain('tx/~ghost');
  });
  it('gallery: logo/~ghost appears in Overview tab before logo arrives', () => {
    const g = fs.readFileSync(path.resolve(import.meta.dirname, '../../spec/gallery.oui'), 'utf8');
    expect(ghostsAt(g.slice(0, g.indexOf('\nlogo = ') + 1))).toContain('logo/~ghost');
  });
});
