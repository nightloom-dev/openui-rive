// applyPatch: incremental statement merge during streaming patches and final merge.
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
// small deterministic LCG PRNG without Math.random
const rng = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const randomCut = (s: string, next: () => number) => {
  const out: string[] = [];
  for (let i = 0; i < s.length;) { const n = 1 + Math.floor(next() * 12); out.push(s.slice(i, i + n)); i += n; }
  return out;
};
// stream/justPatched are patch telemetry fields absent in batch mode (tests/core/stream-telemetry.test.ts)
const json = (s: Scene) => JSON.stringify(s, (k, v) => (k === 'stream' || k === 'justPatched' ? undefined : v));
const byLabel = (s: Scene, label: string) => s.nodes.find((n) => n.label === label)!;

function make(program: string, opts: Record<string, unknown> = {}) {
  const c = createCore(opts);
  c.reset(program);
  return c;
}
/** Final patch result: scene and $state must match a fresh core initialized with mergeStatements(base, patch). */
function expectMerged(c: ReturnType<typeof createCore>, base: string, patch: string, opts: Record<string, unknown> = {}) {
  const ref = make(mergeStatements(base, patch), opts);
  expect(json(c.layout(400))).toBe(json(ref.layout(400)));
  // deleting a declaration via `$x = null` leaves the key in store; exclude it from the comparison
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

describe('applyPatch: editing/ fixtures', () => {
  for (const id of cases) {
    const input = read(id, 'input.oui'), patch = read(id, 'patch.oui');
    const expected = JSON.parse(read(id, 'expected.json'));
    const splits: [string, string[]][] = [['by 1', cut(patch, 1)], ['by 7', cut(patch, 7)], ['by lines', lines(patch)], ['single chunk', [patch]]];
    it(`${id}: result matches conformance fixture`, () => {
      expect(harness.check(id, { input, patch }, expected)).toEqual([]);
    });
    it.each(splits)(`${id}: chunks %s`, (_, chunks) => {
      const c = make(input, { library: fixtureLib });
      stream(c, chunks);
      expectMerged(c, input, patch, { library: fixtureLib });
    });
  }
});

const BASE = 'root = Stack([a, b])\na = TextContent("A")\nb = TextContent("B")\n';

describe('applyPatch: during streaming', () => {
  it('merge trails by one statement: previous merges once next starts or done arrives', () => {
    const c = make(BASE);
    const before = c.layout(400);
    const wake = vi.fn();
    c.onChange(wake);
    c.applyPatch('a = TextCont', false); // phase settled -> streaming: one notification
    c.applyPatch('ent("A2")', false);
    c.applyPatch('\n', false); // line closed, but statement boundary is tentative
    expect(c.layout(400).nodes).toEqual(before.nodes);
    expect(wake).toHaveBeenCalledTimes(1);
    c.applyPatch('b = T', false); // next statement started
    expect(wake).toHaveBeenCalledTimes(2);
    expect(json(c.layout(400))).toContain('"A2"');
    const mid = c.layout(400);
    c.applyPatch('ext', false); // chunk without newly completed statement: no onChange, same scene
    expect(wake).toHaveBeenCalledTimes(2);
    expect(c.layout(400)).toBe(mid);
    c.applyPatch('Content("B2")', false);
    expect(wake).toHaveBeenCalledTimes(2);
    expect(json(c.layout(400))).not.toContain('"B2"');
    c.applyPatch('', true);
    expect(wake).toHaveBeenCalledTimes(3);
    expect(json(c.layout(400))).toContain('"B2"');
  });

  it('boundary confirms on first character of next statement body regardless of chunking', () => {
    const c = make(BASE);
    c.applyPatch('a = TextContent("A2")\n', false);
    c.applyPatch('b =', false);
    expect(c.layout(400).nodes.map((n) => n.props.text)).toEqual(['A', 'B']);
    c.applyPatch(' Text', false); // chunk without \n or =: a is now confirmed complete
    expect(c.layout(400).nodes.map((n) => n.props.text)).toEqual(['A2', 'B']);
    c.applyPatch('Content(', false);
    c.applyPatch('"B2")', false);
    expect(c.layout(400).nodes.map((n) => n.props.text)).toEqual(['A2', 'B']);
    c.applyPatch('', true);
    expect(c.layout(400).nodes.map((n) => n.props.text)).toEqual(['A2', 'B2']);
  });

  it('chunk with two newlines: next chunk without \\n still confirms the boundary', () => {
    const c = make(BASE);
    c.applyPatch('a = TextContent("A2")\nb = TextContent("B2")\nc =', false);
    expect(c.layout(400).nodes.map((n) => n.props.text)).toEqual(['A2', 'B']);
    c.applyPatch(' Text', false);
    expect(c.layout(400).nodes.map((n) => n.props.text)).toEqual(['A2', 'B2']);
  });

  it.each([['\n'], ['\r\n'], ['\n\n'], [' \n  ']])('newline in standalone whitespace chunk %j does not delay merge until done', (nl) => {
    const c = make(BASE);
    for (const ch of ['a = TextContent("A2")', nl, 'b', ' =']) c.applyPatch(ch, false);
    expect(c.layout(400).nodes.map((n) => n.props.text)).toEqual(['A', 'B']);
    c.applyPatch(' TextContent("B2")', false); // b has a body now: a is complete
    expect(c.layout(400).nodes.map((n) => n.props.text)).toEqual(['A2', 'B']);
    c.applyPatch(')', false);
    expect(c.layout(400).nodes.map((n) => n.props.text)).toEqual(['A2', 'B']);
  });

  it('no-op merge that leaves text unchanged does not trigger extra onChange', () => {
    const c = make(BASE);
    const before = c.layout(400), wake = vi.fn();
    c.onChange(wake);
    c.applyPatch('a = TextContent("A")\nb = T', false); // a unchanged: text identical, only phase notification fires
    expect(wake).toHaveBeenCalledTimes(1);
    expect(c.layout(400).nodes).toEqual(before.nodes);
    expect(c.layout(400).nodes.some((n) => n.justPatched)).toBe(false);
  });

  it('multiline statement does not merge until brackets close', () => {
    const c = make(BASE);
    const before = c.layout(400);
    c.applyPatch('root = Stack([\n', false);
    c.applyPatch('a,\n', false);
    c.applyPatch('b\n', false);
    const open = c.layout(400); // streaming phase
    expect(open.nodes).toEqual(before.nodes);
    c.applyPatch('])\n', false);
    expect(c.layout(400)).toBe(open); // closed, but still the last statement
    c.applyPatch('a = TextContent("A3")\n', false);
    expect(c.layout(400)).not.toBe(open); // merged before done
    c.applyPatch('', true);
    expectMerged(c, BASE, 'root = Stack([\na,\nb\n])\na = TextContent("A3")\n');
  });

  it('x = null deletes x and only nodes unreachable from root', () => {
    const base = 'root = Stack([a, b, c])\n$s = 1\na = TextContent("A")\nb = TextContent("B")\nc = TextContent("C")\nd = TextContent("D")\n';
    const c = make(base);
    c.applyPatch('b = null\nz = T', false);
    const texts = c.layout(400).nodes.map((n) => n.props.text);
    expect(texts).toEqual(['A', 'C']); // d is unreachable and omitted, b is deleted
    c.applyPatch('', true);
    expectMerged(c, base, 'b = null\nz = T');
    expect(c.state().$s).toBe(1);
  });

  it('intermediate state merges from base: line 1 removes ref, line 2 restores it', () => {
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
  'root = Stack([Card([CardHeader("Dashboard"), tabs, chart, tbl]), form])',
  'tabs = Tabs([TabItem("a", "Alpha", [TextContent("alpha body")]), TabItem("b", "Beta", [TextContent("beta body")])])',
  'chart = BarChart(["W1", "W2"], [Series("Rev", [10, 20])])',
  'tbl = Table([Col("Name", ["x", "y"]), Col("N", [1, 2], "number")])',
  'form = Form("f", Buttons([Button("Send", @ToAssistant("send"))]), [FormControl("E", Input("email", "inform", "text", null, $q))])',
  '',
].join('\n');
const WEEKS = 'chart = BarChart(["W1", "W2", "W3"], [Series("Rev", [11, 22, 33])])\nnote = Separator()\n';

describe('applyPatch: dashboard weekly patch', () => {
  it('keys preserved, chart props updated, UI state and $state retained', () => {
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
    expect(mid[1]).not.toBe(before); // update visible before done
    const old = pick(before, true), now = pick(after, true);
    expect(now.length).toBeGreaterThan(old.length);
    const same = old.filter((o) => now.some((n) => n.key === o.key));
    expect(same.length).toBeGreaterThan(0);
    expect(same.some((o) => JSON.stringify([o.props, o.chart]) !== JSON.stringify((({ props, chart }) => [props, chart])(now.find((n) => n.key === o.key)!)))).toBe(true);
    expect(c.state().$q).toBe('a@b.c');
    // active tab and input are preserved so compare the patched chart subtree against a fresh core
    const plain = (ns: Scene['nodes']) => JSON.stringify(ns.map((n) => ({ ...n, justPatched: undefined })));
    expect(plain(pick(after, true))).toBe(plain(pick(make(mergeStatements(DASH, WEEKS)).layout(400), true)));
  });
});

describe('applyPatch: edge cases', () => {
  it('before first push/reset (empty base)', () => {
    const c = createCore();
    stream(c, lines(BASE));
    c.end();
    expect(json(c.layout(400))).toBe(json(make(BASE).layout(400)));
  });

  it('during an unfinished push: patch applies to text so far and push continues', () => {
    const c = createCore();
    c.push('root = Stack([a, b])\na = TextContent("A")\nb = TextContent("B")\n');
    c.applyPatch('a = TextContent("A2")\n', true);
    c.push('c = TextContent("C")\n');
    c.end();
    expect(c.layout(400).nodes.map((n) => n.props.text)).toEqual(['A2', 'B']);
    expect(c.errors().map((e) => e.code)).not.toContain('parse-failed');
  });

  it('push mid-patch is not lost: patch rebases on updated text', () => {
    const c = createCore();
    c.push('root = Stack([a, b])\na = TextContent("A")\n');
    c.applyPatch('a = TextContent("A2")\n', false);
    c.push('b = TextContent("B")\n');
    c.applyPatch('', true);
    c.end();
    expect(c.layout(400).nodes.map((n) => n.props.text)).toEqual(['A2', 'B']);
  });

  it('two consecutive patches', () => {
    const c = make(BASE);
    stream(c, lines('a = TextContent("A2")\n'));
    stream(c, lines('b = TextContent("B2")\n'));
    expect(c.layout(400).nodes.map((n) => n.props.text)).toEqual(['A2', 'B2']);
  });

  it('empty done and patch with no completed statement before done', () => {
    const c = make(BASE);
    const wake = vi.fn();
    c.onChange(wake);
    c.applyPatch('', true);
    expectMerged(c, BASE, '');
    c.applyPatch('a = TextContent("A', false);
    c.applyPatch('3")', false);
    expect(json(c.layout(400))).not.toContain('A3');
    c.applyPatch('', true); // final statement without \n merges on done
    expect(json(c.layout(400))).toContain('A3');
  });

  it('reset mid-patch discards buffered patch text', () => {
    const c = make(BASE);
    c.applyPatch('a = TextContent("OLD")\nb = TextContent("O', false);
    c.reset(BASE);
    c.applyPatch('B2")\n', true);
    expect(c.layout(400).nodes.map((n) => n.props.text)).toEqual(['A', 'B']);
  });

  it('push after patch continues on a new line', () => {
    const c = make('root = Stack([a, b, c])\na = TextContent("A")\n');
    c.applyPatch('b = TextContent("B")', true);
    c.push('c = TextContent("C")\n');
    expect(c.layout(400).nodes.map((n) => n.props.text)).toEqual(['A', 'B', 'C']);
  });

  it('apostrophe inside a string literal does not break patch merge', () => {
    const patch = 'a = TextContent("it\'s")\n';
    const c = make(BASE);
    stream(c, cut(patch, 3));
    expectMerged(c, BASE, patch);
  });
});

describe('applyPatch: language statement boundaries', () => {
  const B2 = '$dark = false\nroot = Stack([a, b])\na = TextContent("A")\nb = TextContent("B")\n';
  /** at each step unchanged node keys stay intact and scene never empties */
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
  it('multiline ternary root does not clear the scene', () => {
    const c = steps(B2, ['root = $dark\n', '  ? Stack([b])\n', '  : Stack([a, b])\n']);
    c.applyPatch('', true);
    expectMerged(c, B2, 'root = $dark\n  ? Stack([b])\n  : Stack([a, b])\n');
  });
  it('ternary expression split after `?` at end of line', () => {
    const c = steps(B2, ['s = $dark ?\n', '  1 : 2\n']);
    c.applyPatch('', true);
    expectMerged(c, B2, 's = $dark ?\n  1 : 2\n');
  });
  it('unmatched quote in prose before fence does not break merge', () => {
    const chunks = ['Resized the 5" tile:\n', '```openui\n', 'root = Stack([a, TextContent("x\n', 'y"), b])\n', '```\n'];
    const c = steps(BASE, chunks.slice(0, 4));
    c.applyPatch(chunks[4]!, true);
    expectMerged(c, BASE, chunks.join(''));
  });
  it('fence and apostrophe in prose do not delay merge until done', () => {
    const c = make(BASE);
    const before = c.layout(400);
    for (const ch of ["Sure, don't worry:\n", '```openui\n', 'a = TextContent("A2")\n', 'b = Tex']) c.applyPatch(ch, false);
    expect(c.layout(400)).not.toBe(before);
    expect(json(c.layout(400))).toContain('"A2"');
  });
  it('perf guard: 400-line patch streamed char-by-char finishes well within timeout', () => {
    const patch = Array.from({ length: 400 }, (_, i) => `n${i} = TextContent("v${i}")\n`).join('') + 'root = Stack([n0, n399])\n';
    const c = make(BASE);
    const t = performance.now();
    stream(c, cut(patch, 1));
    console.info(`[patch] 400 lines char-by-char: ${Math.round(performance.now() - t)} ms`);
    expectMerged(c, BASE, patch);
  });
});

describe('applyPatch: push and repeated patches', () => {
  it('push mid-patch preserves statements: base is appended rather than replaced', () => {
    const c = createCore();
    c.push(BASE);
    const patch = 'root = Stack([a])\nroot = Stack([a, b])\n';
    c.applyPatch('root = Stack([a])\nroot = S', false); // root merged: b garbage-collected from text
    expect(c.layout(400).nodes.map((n) => n.props.text)).toEqual(['A']);
    c.push('z = TextContent("Z")\n');
    c.applyPatch('tack([a, b])\n', true);
    c.end();
    expectMerged(c, BASE + 'z = TextContent("Z")\n', patch);
    expect(c.layout(400).nodes.map((n) => n.props.text)).toEqual(['A', 'B']);
  });
  it('two patches closed with done: patch buffer resets between them', () => {
    const c = make(BASE);
    c.applyPatch('root = Stack([a])\n', true);
    c.applyPatch('root = Stack([a, b])\n', true);
    expect(c.layout(400).nodes.map((n) => n.props.text)).toEqual(['A']);
  });
});

describe('applyPatch: replaying the same patch after reset', () => {
  it('completed part of previous patch is cleared so replaying it is visible before done', () => {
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

describe('applyPatch: seeded random chunking', () => {
  const programs: [string, string][] = [
    [BASE, 'root = Stack([a, b, c])\na = TextContent("A2")\nc = TextContent("C")\n'],
    [BASE, 'root = Stack([\n  b,\n  a\n])\nb = null\n'],
    [DASH, WEEKS + 'tbl = Table([Col("Name", ["x"])])\n'],
    [BASE, 'Sure! here:\n```openui\na = TextContent("A2")\n```\nBye'],
  ];
  for (const [base, patch] of [...programs, ...cases.map((id): [string, string] => [read(id, 'input.oui'), read(id, 'patch.oui')])]) {
    it(`50 splits: ${JSON.stringify(patch.slice(0, 24))}`, () => {
      const next = rng(42);
      for (let i = 0; i < 50; i++) {
        const c = make(base);
        stream(c, randomCut(patch, next));
        expectMerged(c, base, patch);
      }
    });
  }
});
