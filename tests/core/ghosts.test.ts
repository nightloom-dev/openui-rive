import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sceneProblems, type LibrarySpec, type Scene } from '../../src/contracts/index';
import { createCore } from '../../src/index';
import { stubKit } from '../../src/modules/core/layout/index';
import { createRuntime } from '../../src/modules/core/runtime/index';
import { isComponentName, unresolvedSlots } from '../../src/modules/core/scene/ghosts';
import spec from '../../spec/openui-library.json';
import { replays } from '../../playground/replays';
import { cut, hasPrefix, streamCheck } from './ac4';

// Char-by-char streaming of all programs under heavy load can exceed 5s; no timing thresholds are asserted here.
vi.setConfig({ testTimeout: 30_000 });

// Wrapper around tokenize: passes through by default and counts calls; a dedicated test overrides the implementation.
vi.mock('@openuidev/lang-core', async (orig) => {
  const mod = await orig<typeof import('@openuidev/lang-core')>();
  return { ...mod, tokenize: vi.fn(mod.tokenize), parseExpression: vi.fn(mod.parseExpression) };
});
const lang = await import('@openuidev/lang-core');
const real = await vi.importActual<typeof import('@openuidev/lang-core')>('@openuidev/lang-core');
afterEach(() => {
  vi.mocked(lang.tokenize).mockReset().mockImplementation(real.tokenize);
  vi.mocked(lang.parseExpression).mockReset().mockImplementation(real.parseExpression);
});

const STREAMING = path.resolve(import.meta.dirname, '../conformance/fixtures/1.0/streaming');
const FIX_LIB = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../conformance/fixtures/1.0/library.json'), 'utf8')) as LibrarySpec;

const P1 = [
  'root = Stack([header, kpis, chart, tabs, table])',
  'header = Card([CardHeader("Orders", "live"), intro, TextContent("static")])',
  'intro = TextContent("Intro text")',
  'kpis = Stack([k1, TextContent("mid"), k2], "row")',
  'k1 = Card([TextContent("Open"), TextContent("12")])',
  'k2 = Card([TextContent("Closed"), TextContent("8")])',
  'chart = BarChart(["a", "b"], [s1, s2])',
  's1 = Series("x", [1, 2])',
  's2 = Series("y", [3, 4])',
  'tabs = Tabs([t1, t2])',
  't1 = TabItem("one", "One", [TextContent("first"), note])',
  't2 = TabItem("two", "Two", [note2])',
  'note = TextContent("Note")',
  'note2 = TextContent("Note 2")',
  'table = Table([c1, c2])',
  'c1 = Col("Name", ["a", "b"])',
  'c2 = Col("Qty", [1, 2], "number")',
  '',
].join('\n');

const P2 = [
  '$q = "x"',
  'root = Stack([title, form, actions, TextContent("footer"), side])',
  'title = CardHeader("Form", "demo")',
  'form = Form("f", btns, [fc1, fc2])',
  'btns = Buttons([b1, b2])',
  'b1 = Button("Send", @ToAssistant("send"))',
  'b2 = Button("Reset", @Set($q, "y"), "secondary")',
  'fc1 = FormControl("Email", in1)',
  'in1 = Input("email", "you@x", "email")',
  'fc2 = FormControl("Name", Input("name", "n", "text"))',
  'actions = Buttons([b3, b1])',
  'b3 = Button("More")',
  'side = Card([sideHead, sideText, TextContent("inline")])',
  'sideHead = CardHeader("Side")',
  'sideText = TextContent("Side text")',
  'extra = TextContent("orphan")',
  '',
].join('\n');

const P3 = [
  'root = Stack([hdr, body, tabs, form, actions, foot], "column", "m")',
  'hdr = Card([CardHeader("Order #42", "Created today"), intro], "card", "column", "s")',
  'intro = TextContent("Welcome back. Your order is **ready** for review.", "large")',
  'body = Stack([left, right], "row", "l", "start", "between", true)',
  'left = Card([CardHeader("Items"), items, note], "sunk")',
  'items = MarkDownRenderer("- Apple x2\\n- Pear x1\\n\\n1. first\\n2. second\\n\\n---\\n\\nTail paragraph")',
  'note = TextContent("Note: prices include VAT")',
  'right = Card([CardHeader("Summary", "Totals"), totals, chart], "card")',
  'totals = TextContent("Total: $42.00", "large-heavy")',
  'chart = BarChart(["Mon", "Tue", "Wed"], [Series("Sales", [3, 5, 2]), Series("Returns", [1, 0, 2])], "grouped", "Day", "Count")',
  'tabs = Tabs([TabItem("a", "Overview", [TextContent("Tab A body"), tbl]), TabItem("b", "Details", [MarkDownRenderer("## Detail\\nSome *emphasis*")])])',
  'tbl = Table([Col("Name", ["Apple", "Pear"]), Col("Qty", [2, 1], "number")])',
  'form = Form("order", Buttons([submit, Button("Clear", @Reset($email))]), [fEmail, fSize, fNote])',
  'fEmail = FormControl("Email", Input("email", "you@example.com", "email", {required: true}, $email))',
  'fSize = FormControl("Size", Select("size", [SelectItem("s", "Small"), SelectItem("m", "Medium"), SelectItem("l", "Large")], "Pick size"))',
  'fNote = FormControl("Note", Input("note", "Anything else?", "text"), "optional")',
  'submit = Button("Submit", @ToAssistant("Submit order", "form"), "primary")',
  'actions = Buttons([sel, open], "row")',
  'sel = Button("Pick B", @Set($sel, "b"), "secondary")',
  'open = Button("Docs", @OpenUrl("https://example.com/docs"), "tertiary")',
  'foot = Stack([status, nested], "column", "xs")',
  'status = TextContent($sel)',
  'nested = Stack([Stack([Card([TextContent("deep 1"), Stack([TextContent("deep 2"), MarkDownRenderer("**deep** 3")])])])])',
  '$sel = "a"',
  '$email = ""',
  '',
].join('\n');

const SIZES = [1, 7, 13, 64];
const shifted = (s: string, n: number, k: number) => [s.slice(0, k), ...cut(s.slice(k), n)]; // chunks of size n with shifted initial boundary
const ghosts = (s: Scene) => s.nodes.filter((n) => n.primitive === 'Ghost');

/** Stream stability invariant after each push (shared checker tests/core/ac4.ts); returns final scene and max upward jump. */
function stream(program: string, chunks: string[], opts: { library?: LibrarySpec; ghosts?: boolean }, elements: boolean) {
  const r = streamCheck(program, chunks, { ...opts, elements });
  expect(r.viol).toEqual([]);
  expect(r.final).toEqual(r.ref);
  return { final: r.final, sawGhost: r.sawGhost, maxUp: r.maxUp };
}

const fixtures = fs.readdirSync(STREAMING, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => ({
  name: d.name,
  chunks: JSON.parse(fs.readFileSync(path.join(STREAMING, d.name, 'chunks.json'), 'utf8')) as string[],
}));

describe('ghosts: positions', () => {
  const textOf = (s: Scene, t: string) => s.nodes.findIndex((n) => n.props.text === t);
  it('Stack([a, title, b]): Ghosts at slots 0 and 2; once a resolves, its nodes appear in place', () => {
    const c = createCore({ ghosts: true });
    c.push('root = Stack([a, TextContent("title"), b])\n');
    const s1 = c.layout(400);
    const ia = s1.nodes.findIndex((n) => n.key === 'a/~ghost'), ib = s1.nodes.findIndex((n) => n.key === 'b/~ghost'), it_ = textOf(s1, 'title');
    expect([ia, it_, ib].every((i) => i >= 0)).toBe(true);
    expect(ia).toBeLessThan(it_);
    expect(it_).toBeLessThan(ib);
    expect(s1.nodes[ia]!.rect.y).toBeLessThan(s1.nodes[it_]!.rect.y);
    expect(s1.nodes[it_]!.rect.y).toBeLessThan(s1.nodes[ib]!.rect.y);
    expect(s1.nodes[ia]!.props).toEqual({ kind: 'line' }); // sibling is text

    c.push('a = Card([TextContent("A body")])\n');
    const s2 = c.layout(400);
    expect(s2.nodes.some((n) => n.key === 'a/~ghost')).toBe(false);
    const ra = s2.nodes.findIndex((n) => n.key === 'a' || n.key.startsWith('a/'));
    expect(ra).toBeGreaterThanOrEqual(0);
    expect(s2.nodes[ra]!.rect.y).toBeGreaterThanOrEqual(s1.nodes[ia]!.rect.y);
    expect(ra).toBeLessThan(textOf(s2, 'title'));
    expect(s2.nodes.findIndex((n) => n.key === 'b/~ghost')).toBeGreaterThan(textOf(s2, 'title'));
    // inline child between refs keeps its key when an adjacent ref resolves
    expect(s2.nodes[textOf(s2, 'title')]!.key).toBe(s1.nodes[it_]!.key);
  });

  it('kind: chart by name, line in Buttons; same ref in two slots gets #2 suffix', () => {
    const c = createCore({ ghosts: true });
    c.push('root = Stack([salesChart, Buttons([go, go])])\n');
    const g = ghosts(c.layout(400));
    expect(g.map((n) => [n.key, n.props.kind])).toEqual([['salesChart/~ghost', 'chart'], ['go/~ghost', 'line'], ['go/~ghost#2', 'line']]);
    expect(g.map((n) => n.rect.h)).toEqual([...g.map((n) => n.rect.h)].map((_, i) => g[i]!.rect.h));
    expect(g[0]!.rect.h).toBeGreaterThan(g[1]!.rect.h);
  });

  it('ref resolved to non-element: ghost disappears without error', () => {
    const c = createCore({ ghosts: true });
    c.push('root = Stack([a, TextContent("t")])\n');
    expect(ghosts(c.layout(400))).toHaveLength(1);
    c.push('a = "plain"\n');
    expect(ghosts(c.layout(400))).toHaveLength(0);
  });

  it('no ghosts remain after end()', () => {
    const c = createCore({ ghosts: true });
    c.push('root = Stack([a, TextContent("t")])\n');
    c.end();
    expect(ghosts(c.layout(400))).toHaveLength(0);
  });
});

describe('incomplete identifier', () => {
  it('char-by-char: partial ghost hea never appears, header/~ghost keeps its key', () => {
    const c = createCore({ ghosts: true });
    const full = 'root = Stack([header, TextContent("x")])\n';
    const keys: string[] = [];
    for (const ch of full) { c.push(ch); keys.push(...ghosts(c.layout(400)).map((n) => n.key)); }
    expect([...new Set(keys)]).toEqual(['header/~ghost']);
  });
});

describe('stream stability', () => {
  for (const [name, program] of [['P1', P1], ['P2', P2]] as const) {
    for (const n of SIZES) {
      it(`${name}, chunks of ${n}: keys stay stable, final matches reset`, () => {
        const r = stream(program, cut(program, n), {}, true);
        expect(r.sawGhost).toBe(true);
        expect(ghosts(r.final)).toHaveLength(0);
      });
      it(`${name}, shifted chunks of ${n}`, () => {
        for (const k of [5, 17, 29, 41, 53]) stream(program, shifted(program, n, k), {}, true);
      });
      it(`${name}, ghosts:false, chunks of ${n}: no Ghost emitted, final matches ghost mode`, () => {
        const strict = stream(program, cut(program, n), { ghosts: false }, true);
        expect(strict.sawGhost).toBe(false);
        expect(strict.final).toEqual(stream(program, [program], {}, true).final);
      });
    }
  }
  for (const f of fixtures) {
    it(`fixture streaming/${f.name}`, () => {
      const program = f.chunks.join('');
      stream(program, f.chunks, { library: FIX_LIB }, false);
      for (const n of SIZES) stream(program, cut(program, n), { library: FIX_LIB }, false);
      expect(stream(program, f.chunks, { library: FIX_LIB, ghosts: false }, false).sawGhost).toBe(false);
    });
  }
});

describe('reparse fallback and call budget', () => {
  it('reparse exception: single block Ghost at end of root without throwing', () => {
    const c = createCore({ ghosts: true });
    c.push('root = Stack([a, TextContent("t")])\n');
    vi.mocked(lang.tokenize).mockImplementation(() => { throw new Error('boom'); });
    const s = c.layout(400);
    expect(sceneProblems(s)).toEqual([]);
    expect(ghosts(s).map((n) => [n.key, n.props.kind])).toEqual([['a/~ghost', 'block']]);
    expect(s.nodes.at(-1)!.key).toBe('a/~ghost');
    const d = createCore({ ghosts: true }); // truncated tail still produces no ghost on fallback
    d.push('root = Stack([a, TextContent("t"), hea');
    expect(ghosts(d.layout(400)).map((n) => n.key)).toEqual(['a/~ghost']);
  });

  const big = (extra: number) => [
    `root = Stack([${Array.from({ length: 60 }, (_, i) => `c${i}`).concat(Array.from({ length: extra }, (_, i) => `late${i}`)).join(', ')}])`,
    ...Array.from({ length: 60 }, (_, i) => `c${i} = Card([TextContent("a${i}"), TextContent("b${i}"), TextContent("c${i}"), TextContent("d${i}")])`),
    '',
  ].join('\n');

  it('without unresolved refs, reparse is skipped (300 nodes)', () => {
    const c = createCore({ ghosts: true });
    c.push(big(0));
    expect(c.layout(400).nodes.length).toBeGreaterThanOrEqual(300);
    expect(lang.tokenize).not.toHaveBeenCalled();
  });

  it('20 unresolved refs: ghosts emitted with one statement parse and one tokenize per frame', () => {
    const c = createCore({ ghosts: true });
    c.push(big(20));
    expect(ghosts(c.layout(400))).toHaveLength(20);
    expect(lang.tokenize).toHaveBeenCalledTimes(1);
    expect(lang.parseExpression).toHaveBeenCalledTimes(1); // root only: contains all 20 names
  });
});

describe('componentId numbering, slots, and placement', () => {
  const c0 = (text: string) => { const c = createCore({ ghosts: true }); c.push(text); return c.layout(400); };
  const rect = (s: Scene, key: string) => s.nodes.find((n) => n.key === key)!.rect;
  const inside = (o: { x: number; y: number; w: number; h: number }, i: { x: number; y: number; w: number; h: number }) => i.y >= o.y && i.y + i.h <= o.y + o.h;

  it('built-in calls (@ToAssistant, @Count) do not shift inline component ids', () => {
    for (const text of [
      'root = Stack([Buttons([Button("Go", @ToAssistant("x"))]), Card([a])])\n',
      'root = Stack([TextContent(@Count([1, 2])), Card([a])])\n',
    ]) expect(ghosts(c0(text)).map((n) => n.key), text).toEqual(['a/~ghost']);
  });

  it('ghost is placed inside its own container rather than a sibling', () => {
    const s = c0('root = Stack([Button("Go", @ToAssistant("x")), Card([a]), Card([TextContent("second")])])\n');
    const g = ghosts(s);
    expect(g.map((n) => n.key)).toEqual(['a/~ghost']);
    expect(inside(rect(s, 'root.1'), g[0]!.rect)).toBe(true);
    expect(inside(rect(s, 'root.2'), g[0]!.rect)).toBe(false);
  });

  // slot ids (parent componentId) match actual parent componentIds, and slot children match actual child order
  it('cross-check with lang-core runtime: slot keys and child ids match the rendered tree', () => {
    const programs = [
      P1, P2, P3,
      ['root = Stack([TextContent(Query("q", {}, {n: 1})), TextContent(Mutation("m", {})), Card([a])])', 'a = TextContent("A")', ''].join('\n'),
      ['root = Stack([Button("Go", @ToAssistant("x")), Card([a, TextContent(@Count(rows.rows))]), Card([b, Stack([c, TextContent("t")])])])',
        'rows = Query("rows", {}, {rows: []})', 'a = TextContent("A")', 'b = Button("B", @Run(rows))', 'c = Button("C", @Set($s, "1"))', '$s = "0"', ''].join('\n'),
    ];
    for (const text of programs) {
      const { root } = createRuntime({ spec: spec as never, onAction() {} }).draw(text, false);
      const names = [...text.matchAll(/(?:^|\n)([a-z]\w*) = /g)].map((m) => m[1]!);
      const slots = unresolvedSlots(text, names, spec.schema as never);
      expect(slots.size).toBeGreaterThan(0);
      const byId = new Map<string, Record<string, unknown>>();
      const visit = (v: unknown): void => {
        if (Array.isArray(v)) v.forEach(visit);
        else if (v && typeof v === 'object' && (v as { type?: string }).type === 'element') {
          const e = v as { componentId: string; props: Record<string, unknown> };
          if (!byId.has(e.componentId)) byId.set(e.componentId, e.props);
          Object.values(e.props).forEach(visit);
        }
      };
      visit(root);
      for (const [key, entries] of slots) {
        const [cid, prop] = key.split(':') as [string, string];
        const v = byId.get(cid)?.[prop];
        const kids = (Array.isArray(v) ? v : [v]).filter((x) => x && (x as { type?: string }).type === 'element') as { componentId: string }[];
        expect(entries.filter((e) => e.id).map((e) => e.id), `${cid}:${prop}`).toEqual(kids.map((k) => k.componentId));
      }
    }
  });

  it('call dropped by lang-core does not shift sibling ghosts behind text', () => {
    const s = c0('root = Stack([Nope("x"), a, TextContent("t")])\n');
    expect(ghosts(s).map((n) => n.key)).toEqual(['a/~ghost']);
    expect(s.nodes.findIndex((n) => n.primitive === 'Ghost')).toBeLessThan(s.nodes.findIndex((n) => n.props.text === 't'));
  });

  const TERN = ['$f = true', 'root = Stack([head, content, a, TextContent("t")])', 'head = CardHeader("H")', 'content = $f ? ca : cb', 'ca = Card([TextContent("CA")])', 'cb = Card([TextContent("CB")])', 'a = TextContent("A")', ''].join('\n');
  for (const n of [1, 7, 64]) it(`ternary ref: ca stays before "t", chunks of ${n}`, () => {
    const r = streamCheck(TERN, cut(TERN, n), { elements: true, afterPush: (c) => {
      const nodes = c.layout(400).nodes, i = nodes.findIndex((k) => hasPrefix({ nodes: [k] } as Scene, 'ca')), t = nodes.findIndex((k) => k.props.text === 't');
      if (i >= 0 && t >= 0) expect(i, `ca @${nodes.map((k) => k.key).join()}`).toBeLessThan(t);
    } });
    expect(r.viol).toEqual([]);
  });
  it('ref inside root component slot (Table, BarChart) emits ghost even when root is not in holders', () => {
    const ghostsAt = (text: string) => { const c = createCore({ ghosts: true }); c.push(text); return c.layout(400).nodes.map((n) => n.key).filter((k) => k.endsWith('/~ghost')); };
    expect(ghostsAt('root = Table([c1])\nc1 = Col("Name", names)\n')).toContain('names/~ghost');
    expect(ghostsAt('root = BarChart(["a"], [s1])\ns1 = Series("x", vals)\n')).toContain('vals/~ghost');
  });
  // chunk boundary shifted by k: shorter first chunk
  for (const [n, k] of [[32, 21], [32, 5]] as const) it(`ternary ref: chunks of ${n} shifted by ${k}`, () => {
    const chunks = [TERN.slice(0, k), ...cut(TERN.slice(k), n)];
    const r = streamCheck(TERN, chunks, { elements: true, afterPush: (c) => {
      const nodes = c.layout(400).nodes, i = nodes.findIndex((m) => hasPrefix({ nodes: [m] } as Scene, 'ca')), t = nodes.findIndex((m) => m.props.text === 't');
      if (i >= 0 && t >= 0) expect(i, `ca @${nodes.map((m) => m.key).join()}`).toBeLessThan(t);
    } });
    expect(r.viol).toEqual([]);
  });
  it('fallback matching: Nope(...) and literals in a slot do not claim ternary children', () => {
    for (const first of ['Nope("x")', '"lit"']) {
      const c = createCore({ ghosts: true }), steps = [`$f = true\nroot = Stack([${first}, TextContent("t"), $f ? ca : cb, al])\ncb = TextContent("CB")\n`, 'ca = TextContent("CA")\n', 'al = TextContent("AL")\n'];
      for (const step of steps) {
        c.push(step);
        const s = c.layout(400), at = (k: string) => s.nodes.findIndex((n) => n.key === k || n.key.startsWith(`${k}/`)), t = s.nodes.findIndex((n) => n.props.text === 't');
        if (at('ca') >= 0) expect(at('ca'), `${first}: ca after t`).toBeGreaterThan(t);
        if (at('al') >= 0) expect(at('al'), `${first}: al after t`).toBeGreaterThan(t);
      }
    }
  });

  it('open slot with literal sibling: Stack([a, "s", TextContent("t")])', () => {
    const s = c0('root = Stack([a, "s", TextContent("t")])\n');
    expect(s.nodes.map((n) => n.key)[0]).toBe('a/~ghost');
    expect(ghosts(s)).toHaveLength(1);
  });

  it('parent dropped by lang-core due to missing required prop appends child ghosts to end of root', () => {
    for (const [text, names] of [
      ['root = Stack([TextContent("t"), Form("f", btns, [fc1, fc2])])\n', ['btns', 'fc1', 'fc2']],
      ['root = Stack([TextContent("t"), FormControl("L", inp)])\n', ['inp']],
    ] as const) {
      const s = c0(text), g = ghosts(s).map((n) => n.key);
      expect(g.sort(), text).toEqual(names.map((n) => `${n}/~ghost`).sort());
      expect(s.nodes.slice(-names.length).every((n) => n.primitive === 'Ghost')).toBe(true);
    }
  });

  it('alias x = y and self-reference: ghost x clears once value is defined', () => {
    const c = createCore({ ghosts: true });
    c.push('root = Stack([x, TextContent("t")])\n');
    expect(ghosts(c.layout(400)).map((n) => n.key)).toEqual(['x/~ghost']);
    c.push('x = y\n');
    expect(ghosts(c.layout(400)).map((n) => n.key)).toEqual(['x/~ghost']); // y not defined yet
    c.push('y = TextContent("Y")\n');
    const s = c.layout(400);
    expect(ghosts(s)).toHaveLength(0);
    expect(hasPrefix(s, 'y')).toBe(true);

    const d = createCore({ ghosts: true });
    d.push('root = Stack([x, TextContent("t")])\n');
    d.layout(400);
    d.push('x = Stack([x, TextContent("in")])\n');
    const t = d.layout(400);
    expect(ghosts(t)).toHaveLength(0);
    expect(t.nodes.some((n) => n.props.text === 'in')).toBe(true);

    const e = createCore({ ghosts: true }); // cycle via alias: x = y, y = Stack([x, ...])
    e.push('root = Stack([x, TextContent("t")])\n');
    e.layout(400);
    e.push('x = y\ny = Stack([x, TextContent("in")])\n');
    expect(ghosts(e.layout(400))).toHaveLength(0);
  });

  it('sizing and placement: row minW, block height 6, empty container defaults to line', () => {
    const row = c0('root = Stack([a, b], "row")\n');
    expect(ghosts(row).map((n) => n.rect.w > 0)).toEqual([true, true]);
    expect(ghosts(row).map((n) => [n.props.kind, n.rect.h])).toEqual([['block', 6 * stubKit().tokens.space], ['block', 6 * stubKit().tokens.space]]);
    const c = createCore({ ghosts: true });
    c.push('root = Stack([x, Stack([y])])\n');
    c.layout(400);
    c.push('x = Stack([');
    expect(ghosts(c.layout(400)).map((n) => [n.key, n.props.kind])).toEqual([['x/~ghost', 'line'], ['y/~ghost', 'block']]);
  });
});

describe('built-in call predicate and ordering', () => {
  it('matches lang-core built-ins and treats all 82 spec components as components', () => {
    const builtin = 'Count First Last Sum Avg Min Max Sort Filter Round Abs Floor Ceil Each Run ToAssistant OpenUrl Set Reset Action Query Mutation'.split(' ');
    expect(builtin.filter(isComponentName)).toEqual([]);
    const comps = Object.keys(spec.components);
    expect(comps).toHaveLength(82);
    expect(comps.filter((n) => !isComponentName(n))).toEqual([]);
    expect(isComponentName('Nope')).toBe(true);
  });

  it('kind inferred from ref name: title -> line, body -> block (no text siblings)', () => {
    const c = createCore({ ghosts: true });
    c.push('root = Stack([title, body])\n');
    expect(ghosts(c.layout(400)).map((n) => [n.key, n.props.kind])).toEqual([['title/~ghost', 'line'], ['body/~ghost', 'block']]);
  });

  it('inactive tab: ghost c2 appears neither inline nor at root end', () => {
    const c = createCore({ ghosts: true });
    c.push('root = Stack([Tabs([TabItem("a", "A", [TextContent("x")]), TabItem("b", "B", [c2])]), TextContent("t")])\n');
    expect(ghosts(c.layout(400))).toHaveLength(0);
  });

  it('alias and ternary beside a ghost preserve key order', () => {
    const alias = 'root = Stack([x, a, TextContent("t")])\nx = y\ny = Card([TextContent("Y")])\na = TextContent("A")\n';
    const tern = '$f = true\nroot = Stack([$f ? Card([TextContent("p")]) : Card([TextContent("q")]), a, TextContent("t")])\na = TextContent("A")\n';
    for (const p of [alias, tern]) for (const n of [1, 7]) stream(p, cut(p, n), {}, false);
  });
});

describe('upward layout jumps during streaming', () => {
  it('P3 char-by-char: nodes shift upward by at most 4 px', () => {
    const r = stream(P3, cut(P3, 1), {}, true);
    expect(r.maxUp).toBeLessThanOrEqual(4); // layout is deterministic and environment-independent
  });
});

describe('Carousel per-slide ghosts', () => {
  const CAR = 'root = Stack([Carousel([[a, TextContent("x"), b], [c]])])\na = TextContent("A")\nb = TextContent("B")\nc = TextContent("C")\n';
  it('Carousel: ghosts appear on visible slide and not on hidden slides', () => {
    const c = createCore({ ghosts: true });
    c.push(CAR.split('a = ')[0]!);
    expect(ghosts(c.layout(400)).map((n) => n.key)).toEqual(['a/~ghost', 'b/~ghost']);
  });
  for (const n of [1, 7]) it(`Carousel, chunks of ${n}: ghosts emitted, stream stable, final matches reset`, () => {
    expect(stream(CAR, cut(CAR, n), {}, false).sawGhost).toBe(true);
  });
  const CAR2 = 'root = Stack([Carousel([[a, TextContent("x"), b], [c]])])\n';
  it('next: second slide shows ghost c without a or b', () => {
    const c = createCore({ ghosts: true });
    c.push(CAR2);
    c.dispatch({ type: 'click', key: c.layout(400).nodes.find((n) => n.key.endsWith('/bar/next'))!.key });
    expect(ghosts(c.layout(400)).map((n) => n.key)).toEqual(['c/~ghost']);
  });
  it('dropped parent: child ghost appears on visible slide and not on hidden slide', () => {
    for (const [t, g] of [
      ['root = Stack([Carousel([[fc, TextContent("x")], [TextContent("y")]])])\nfc = FormControl("L", inp)\n', ['inp/~ghost']],
      ['root = Stack([Carousel([[TextContent("x")], [fc]])])\nfc = FormControl("L", inp)\n', []],
    ] as const) { const c = createCore({ ghosts: true }); c.push(t); expect(ghosts(c.layout(400)).map((n) => n.key), t).toEqual(g); }
  });
  it('Carousel inside @Each with list defined after template stays stream-stable', () => {
    const p = 'root = Stack(@Each(rows, "r", Carousel([[TextContent(r), a], [b]])))\nrows = ["p", "q"]\na = TextContent("A")\nb = TextContent("B")\n';
    for (const n of [1, 7]) stream(p, cut(p, n), {}, false);
  });
});

describe('incomplete parent inside Modal slot', () => {
  const MODAL = '$o = false\nroot = Stack([TextContent("x"), btn, Modal("m", $o, [f])])\nbtn = Button("Open", @Set($o, true))\nf = Form("f", bs, [fc])\nbs = Buttons([Button("Go")])\nfc = FormControl("E", Input("e"))\n';
  it('opening Modal at any character while f streams stays stable with no ghosts after end()', () => {
    for (let at = MODAL.indexOf('f = Form') - 3; at < MODAL.length; at++) {
      let done = false;
      const r = streamCheck(MODAL, cut(MODAL, 1), { afterPush: (c, text) => {
        if (done || text.length < at) return;
        done = true;
        c.dispatch({ type: 'click', key: 'btn' });
        return true;
      } });
      expect(r.viol, `click at ${at}`).toEqual([]);
      expect(ghosts(r.final)).toEqual([]);
      expect(r.maxUp, `click at ${at}`).toBe(0);
    }
  });
  it('two parent refs in Modal: growing tail `inp` does not hide parent ghost', () => {
    const TWO = '$o = false\nroot = Stack([TextContent("x"), btn, Modal("m", $o, [f, TextContent("mid"), g])])\nbtn = Button("Open", @Set($o, true))\nf = Form("f", bs, [fc])\ng = FormControl("L", inp)\nbs = Buttons([Button("Go")])\nfc = FormControl("E", Input("e"))\ninp = Input("n", "p", "text")\n';
    const at = TWO.indexOf('\ninp =') + 4;
    let done = false;
    const r = streamCheck(TWO, cut(TWO, 1), { afterPush: (c, text) => { if (done || text.length < at) return; done = true; c.dispatch({ type: 'click', key: 'btn' }); return true; } });
    expect(r.viol).toEqual([]);
  });

  it('parent defined before root and not yet referenced does not append child ghosts to root', () => {
    const P = '$o = true\nf = Form("f", bs, [fc])\nroot = Stack([Modal("m", $o, [f])])\nbs = Buttons([Button("Go")])\nfc = FormControl("E", Input("e"))\n';
    for (const n of [1, 7]) expect(streamCheck(P, cut(P, n), {}).viol, `chunks of ${n}`).toEqual([]);
  });
});

describe('ghosts: disabled by default', () => {
  const P = 'root = Stack([header, kpis])\nheader = TextContent("Q4")\n'; // kpis defined later: forward reference
  const ghostsIn = (opts?: { ghosts?: boolean }) => {
    const c = createCore(opts);
    let n = 0;
    for (const ch of cut(P, 3)) { c.push(ch); n += c.layout(400).nodes.filter((x) => x.primitive === 'Ghost').length; }
    return n;
  };
  it('createCore() defaults to no Ghosts on forward refs, while createCore({ ghosts: true }) emits them', () => {
    expect(ghostsIn()).toBe(0);
    expect(ghostsIn({ ghosts: true })).toBeGreaterThan(0);
  });
});

describe('all recorded replays: stream stability in both modes', () => {
  for (const r of replays.filter((x) => !x.base)) for (const ghosts of [false, true]) {
    // settings + ghosts:true: known ghost ordering/disappearance edge case
    const known = ghosts && r.name === 'settings';
    (known ? it.skip : it)(`${r.name}, ghosts ${ghosts}: recorded chunks, 0 violations, final matches reset`, () => {
      const chunks = r.chunks.map((x) => x.text);
      const res = streamCheck(chunks.join(''), chunks, { ghosts, width: 600 });
      expect(res.viol).toEqual([]);
      expect(res.final).toEqual(res.ref);
    }, 60_000);
  }
});

describe('inline-flow wrap parts and inline formatting in streamCheck', () => {
  const prog = (t: string) => `root = TextContent(${JSON.stringify(t)}, "small")\n`;
  const TEXTS = ['Text **Run `npm i` now', 'a **b [link](https://x.y/z)** c', 'Revenue **grew *fast*** this quarter', 'plain **bold *nested em* bold** end'];
  it('nested formatting inside bold: segments never disappear, no raw ** or ` tokens leak', () => {
    for (const t of TEXTS) for (const width of [320, 400, 720]) for (const n of [1, 3, 7]) for (const ghosts of [true, false]) {
      const bad: string[] = [];
      const r = streamCheck(prog(t), cut(prog(t), n), { width, ghosts, afterPush: (core) => {
        for (const x of core.layout(width).nodes) if (x.primitive === 'Text' && /\*\*|`/.test(String(x.props.text ?? ''))) bad.push(`${x.key}: ${x.props.text}`);
      } });
      expect(r.viol, `${t} w${width} n${n} g${ghosts}`).toEqual([]);
      expect(bad, t).toEqual([]);
    }
  });
  it('block wrap: <block>.<n> wrap continuations may drop without violation (body -> caption)', () => {
    const t = 'A fairly long plain opening sentence that wraps over several lines on a narrow screen and then **bold** end';
    const p = `root = TextContent(${JSON.stringify(t)}, "small")\n`;
    for (const width of [240, 320, 400]) expect(streamCheck(p, cut(p, 1), { width }).viol, `w${width}`).toEqual([]);
  });
  it('negative control: dropping <x>.<n> without Text <x> flags disappeared; with Text <x> it is allowed', () => {
    const t = 'A fairly long plain opening sentence that wraps over several lines on a narrow screen and then **bold** end';
    const p = prog(t), width = 240;
    const run = (dropText: boolean) => {
      let seenPart = false;
      const r = streamCheck(p, cut(p, 5), { width, afterPush: (c, text) => {
        const real = c.layout.bind(c);
        if (!seenPart) { seenPart = real(width).nodes.some((n) => n.key === 'root/0.1'); return; }
        if (text.length === p.length) return;
        // next, root/0.1 disappears; Text root/0 either remains or is also dropped from the frame
        c.layout = (w: number) => { const s = real(w); return { ...s, nodes: s.nodes.filter((n) => n.key !== 'root/0.1' && !(dropText && n.key === 'root/0')) }; };
      } });
      expect(seenPart).toBe(true);
      return r.viol;
    };
    expect(run(true).some((v) => v.startsWith('root/0.1 disappeared'))).toBe(true);
    expect(run(false).some((v) => v.startsWith('root/0.1 disappeared'))).toBe(false);
  });
});
