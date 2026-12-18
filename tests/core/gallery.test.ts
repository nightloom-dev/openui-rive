// Gallery of all library components, T1 snapshot, renderer resilience, and char-by-char stream stability.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { sceneProblems, type Core, type LibrarySpec, type Scene } from '../../src/contracts/index';
import { createCore } from '../../src/index';
import { createRuntime } from '../../src/modules/core/runtime/index';
import type { ComponentFn, Ctx, El, VNode } from '../../src/modules/core/types';
import spec from '../../spec/openui-library.json';
import { cut, streamCheck } from './ac4';

// Registry override hook: boom.name forces a throw; bad_.mode injects deliberate stream bugs to verify checker detection.
const boom = vi.hoisted(() => ({ name: undefined as string | undefined }));
const bad_ = vi.hoisted(() => ({ mode: undefined as 'swap' | 'vanish' | undefined }));
vi.mock('../../src/modules/core/components/index', async (orig) => {
  const m = await orig<typeof import('../../src/modules/core/components/index')>();
  const thrower: ComponentFn = () => { throw new Error('boom'); };
  const retag = (n: VNode): VNode => ({ ...n, primitive: n.primitive === 'Text' ? 'Divider' : n.primitive, children: n.children?.map(retag) });
  return {
    ...m,
    renderElement: (el: El, ctx: Ctx, comps: Record<string, ComponentFn> = m.registry) => {
      const n = m.renderElement(el, ctx, { ...comps, ...(boom.name ? { [boom.name]: thrower } : {}) });
      if (el.typeName !== 'CardHeader' || !bad_.mode) return n;
      return bad_.mode === 'vanish' ? { id: '', owner: n.owner } : retag(n);
    },
  };
});

const read = (f: string) => fs.readFileSync(path.resolve(import.meta.dirname, f), 'utf8');
const gallery = read('../../spec/gallery.oui');
const t1 = read('../../spec/t1.oui');
const FIXTURES = path.resolve(import.meta.dirname, '../conformance/fixtures/1.0');
const TABS = ['overview', 'text', 'charts', 'forms', 'layout', 'cards'];
const OPTS = [{}, { ghosts: false }];

const FIX_LIB = JSON.parse(read('../conformance/fixtures/1.0/library.json')) as LibrarySpec;

/** Universal scene invariants: valid contract, no Fallback, valid finite non-zero rects. */
function bad(s: Scene, allowFallback = false): string[] {
  const out = sceneProblems(s).map((p) => `problem: ${p}`);
  for (const n of s.nodes) {
    if (!allowFallback && n.primitive === 'Fallback') out.push(`Fallback ${n.key}`);
    const { x, y, w, h } = n.rect;
    if (![x, y, w, h].every(Number.isFinite)) out.push(`NaN ${n.key}`);
    else if (n.primitive && (w === 0 || h === 0)) out.push(`zero rect ${n.key} ${n.primitive}`);
  }
  return out;
}

/** Finds a tab trigger key by its TabItem statement name (only the active tab is rendered). */
const tabKey = (s: Scene, name: string) => s.nodes.find((n) => n.role === 'tab' && n.key.endsWith(`/${name}`))?.key;
const tabName = (t: string) => `t${t[0]!.toUpperCase()}${t.slice(1)}`;

/** Visits every gallery tab: clicks trigger and runs layout. */
function eachTab(c: Core, w: number, f: (tab: string, s: Scene) => void) {
  for (const t of TABS) {
    const key = tabKey(c.layout(w), tabName(t));
    expect(key, `tab ${t}`).toBeDefined();
    c.dispatch({ type: 'click', key: key! });
    f(t, c.layout(w));
  }
}

describe('gallery: 82 components', () => {
  it('uses every component in the library spec (parsed AST)', () => {
    const rt = createRuntime({ spec: spec as unknown as LibrarySpec, onAction() {} });
    const used = new Set<string>();
    const walk = (v: unknown): void => {
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === 'object') {
        const e = v as El;
        if (typeof e.typeName === 'string') used.add(e.typeName);
        Object.values(e.props ?? v).forEach(walk);
      }
    };
    walk(rt.draw(gallery, false).root);
    expect(Object.keys(spec.components)).toHaveLength(82);
    expect(Object.keys(spec.components).filter((n) => !used.has(n))).toEqual([]);
  });

  for (const opts of OPTS) for (const w of [1280, 600, 320]) {
    it(`reset+layout(${w}) ${JSON.stringify(opts)}: every tab has no Fallback, problems, or errors`, () => {
      const c = createCore(opts);
      c.reset(gallery);
      expect(bad(c.layout(w))).toEqual([]);
      eachTab(c, w, (t, s) => expect(bad(s), t).toEqual([]));
      expect(c.errors()).toEqual([]);
    });
  }

  it('Modal: closed by default; button opens (images, close button), "Close" closes it', () => {
    const c = createCore();
    c.reset(gallery);
    const modal = (s: Scene) => s.nodes.filter((n) => n.key.startsWith('demoModal'));
    expect(modal(c.layout(1280))).toEqual([]);
    c.dispatch({ type: 'click', key: c.layout(1280).nodes.find((n) => n.label === 'Open dialog')!.key });
    const open = c.layout(1280);
    expect(bad(open)).toEqual([]);
    expect(modal(open).filter((n) => n.primitive === 'Image')).toHaveLength(2); // Image and ImageBlock
    c.dispatch({ type: 'click', key: modal(open).find((n) => n.label === 'Close')!.key });
    expect(modal(c.layout(1280))).toEqual([]);
  });

  it('@ToAssistant from form reaches onHostAction', async () => {
    const c = createCore();
    const host = vi.fn();
    c.onHostAction(host);
    c.reset(gallery);
    c.dispatch({ type: 'click', key: tabKey(c.layout(1280), 'tForms')! });
    const send = () => c.dispatch({ type: 'click', key: c.layout(1280).nodes.find((n) => n.label === 'Create account')!.key });
    send(); // required fields empty: submission is blocked (forms-validation.test.ts)
    for (const [label, value] of [['Ada Lovelace', 'Ada'], ['ada@example.com', 'ada@x.io']] as [string, string][]) {
      c.dispatch({ type: 'input', key: c.layout(1280).nodes.find((n) => n.label === label)!.key, value, caret: value.length });
    }
    send();
    await vi.waitFor(() => expect(host).toHaveBeenCalled());
    expect(host.mock.calls[0]![0]).toMatchObject({ action: 'ToAssistant' });
  });

  it('no action-less buttons: every Button has @Set/@ToAssistant/@OpenUrl', () => {
    expect(gallery.match(/Button\("[^"]*"\)/g) ?? []).toEqual([]);
  });
});

describe('charts with zeros (minW/minH)', () => {
  const zero = (chart: string) => {
    const c = createCore();
    c.reset(`root = Stack([${chart}])\n`);
    return c.layout(400);
  };
  for (const chart of [
    'BarChart(["a", "b"], [Series("s", [10, 0])])',
    'HorizontalBarChart(["a", "b"], [Series("s", [10, 0])])',
    'SingleStackedBarChart(["a", "b"], [10, 0])',
  ]) it(`${chart.split('(')[0]}: zero value still yields a sized node`, () => {
    const s = zero(chart);
    expect(s.nodes.filter((n) => n.primitive === 'Bar' || n.primitive === 'Chart')).not.toHaveLength(0);
    expect(bad(s)).toEqual([]);
  });

  it('SingleStackedBarChart: zero segments do not push row beyond content box', () => {
    const right = (s: Scene) => Math.max(...s.nodes.filter((n) => n.primitive === 'Bar').map((n) => n.rect.x + n.rect.w));
    const wide = zero('SingleStackedBarChart(["a", "b", "c", "d", "e", "f", "g", "h"], [50, 0, 0, 0, 0, 0, 0, 50])');
    expect(bad(wide)).toEqual([]);
    expect(right(wide)).toBeLessThanOrEqual(right(zero('SingleStackedBarChart(["a", "b"], [50, 50])')) + 0.01);
  });
});

describe('T1 snapshot', () => {
  it('key -> primitive snapshot for both tabs, no Fallback, Markdown -> Text h1-h3/body/code', async () => {
    const c = createCore();
    c.reset(t1);
    const snap = (s: Scene) => s.nodes.map((n) => `${n.key} → ${n.primitive}`).join('\n');
    const sales = c.layout(1280);
    expect(bad(sales)).toEqual([]);
    expect(c.errors()).toEqual([]);
    await expect(snap(sales)).toMatchFileSnapshot('./gallery-t1.snap.txt');
    const md = sales.nodes.filter((n) => n.key.startsWith('md/') && n.primitive === 'Text');
    expect(md.map((n) => n.props.style)).toEqual(['h1', 'h2', 'h3', 'body', 'code']);
    // Table and Col live in the second tab
    c.dispatch({ type: 'click', key: tabKey(sales, 'tOrders')! });
    const orders = c.layout(1280);
    expect(bad(orders)).toEqual([]);
    await expect(snap(orders)).toMatchFileSnapshot('./gallery-t1-orders.snap.txt');
    expect(orders.nodes.some((n) => n.props.text === 'Apple')).toBe(true);
  });
});

/** Streams gallery: clicks each tab as soon as its trigger appears; after end(), returns to the first tab to match reset. */
function galleryStream(size: number, opts: { ghosts?: boolean }) {
  let next = 1;
  const r = streamCheck(gallery, cut(gallery, size), {
    ...opts, zeroRect: true,
    afterPush: (c) => {
      const key = next < TABS.length ? tabKey(c.layout(400), tabName(TABS[next]!)) : undefined;
      if (!key) return;
      c.dispatch({ type: 'click', key });
      next++;
      return true;
    },
  });
  expect(next, 'all tabs appeared in stream').toBe(TABS.length);
  r.core.dispatch({ type: 'click', key: tabKey(r.core.layout(400), tabName(TABS[0]!))! });
  return { viol: r.viol, final: r.core.layout(400), ref: r.ref };
}

describe('gallery streaming', () => {
  // strict mode lays out frames slower than ghost mode, so it uses larger chunks
  for (const [opts, size] of [[{}, 97], [{}, 7], [{ ghosts: false }, 97], [{ ghosts: false }, 19]] as const) {
    it(`chunks of ${size} ${JSON.stringify(opts)}: all tabs, 0 violations, final matches reset+end`, () => {
      const r = galleryStream(size, opts);
      expect(r.viol).toEqual([]);
      expect(r.final).toEqual(r.ref);
    }, 120_000);
  }
  for (const opts of OPTS) it(`T1 char-by-char ${JSON.stringify(opts)}`, () => {
    const r = streamCheck(t1, cut(t1, 1), { ...opts, zeroRect: true });
    expect(r.viol).toEqual([]);
    expect(r.final).toEqual(r.ref);
  }, 60_000);

  // Fixture cases known to fail due to bugs outside components (reason as value); test fails once fixed so the entry can be removed.
  const KNOWN: Record<string, string> = {};
  const cases = fs.readdirSync(FIXTURES, { withFileTypes: true }).filter((d) => d.isDirectory())
    .flatMap((a) => fs.readdirSync(path.join(FIXTURES, a.name)).map((n) => `${a.name}/${n}`))
    .filter((id) => fs.existsSync(path.join(FIXTURES, id, 'input.oui')));
  it('sufficient fixture programs with input.oui exist and most produce a non-empty scene', () => {
    expect(cases.length).toBeGreaterThan(30);
    const nonEmpty = cases.filter((id) => {
      const c = createCore({ library: FIX_LIB });
      c.reset(read(path.join(FIXTURES, id, 'input.oui')));
      return c.layout(400).nodes.length > 0;
    });
    expect(nonEmpty.length / cases.length).toBeGreaterThan(0.7);
  });
  // fixture programs target fixture library.json (Metric, Tag...); with openuiLibrary their scenes would be empty or partial
  for (const id of cases) it(`fixture ${id}: char-by-char stream on fixture library has 0 stability violations`, () => {
    const program = read(path.join(FIXTURES, id, 'input.oui'));
    for (const ghosts of [true, false]) {
    const r = streamCheck(program, cut(program, 1), { library: FIX_LIB, ghosts });
    if (KNOWN[id]) expect(r.viol, KNOWN[id]).not.toEqual([]);
    else expect(r.viol, `ghosts ${ghosts}`).toEqual([]);
    }
  }, 30_000);

  describe('checker negative control: deliberate stream bugs are caught', () => {
    const program = 'root = Stack([CardHeader("Title", "Sub"), TextContent("b")])\n';
    for (const [mode, what] of [['swap', 'changed primitive'], ['vanish', 'disappeared']] as const) {
      it(`node ${mode === 'swap' ? 'changes primitive' : 'disappears'} between frames`, () => {
        try {
          const r = streamCheck(program, cut(program, 3), { afterPush: (_c, text) => { bad_.mode = text.length >= 45 ? mode : undefined; } });
          expect(r.viol.some((v) => v.includes(what)), r.viol.join('\n')).toBe(true);
        } finally { bad_.mode = undefined; }
      });
    }
    it('same stream without injection is clean', () => {
      expect(streamCheck(program, cut(program, 3)).viol).toEqual([]);
    });
  });
});

describe('resilience', () => {
  it('component in spec but missing from registry renders Fallback with its name while rest of scene stays intact', () => {
    // parser drops names outside the spec (errors/001), so Nope is added to the spec without a registry entry
    const library = { ...spec, components: { ...spec.components, Nope: { signature: 'Nope(text: string)' } }, schema: { ...spec.schema, properties: { ...spec.schema.properties, Nope: { $ref: '#/$defs/Nope' } }, $defs: { ...spec.schema.$defs, Nope: { properties: { text: { type: 'string' } } } } } };
    const c = createCore({ library });
    c.reset('root = Stack([TextContent("before"), Nope("a"), TextContent("after")])\n');
    const s = c.layout(400);
    expect(bad(s, true)).toEqual([]);
    expect(s.nodes.filter((n) => n.primitive === 'Fallback').map((n) => n.props.text)).toEqual(['Nope']);
    expect(s.nodes.filter((n) => n.primitive === 'Text').map((n) => n.props.text)).toEqual(['before', 'after']);
    expect(c.errors()).toEqual([]);
  });

  it('name outside spec: parser drops call, rest stays intact, errors() reports unknown-component after end()', () => {
    const c = createCore();
    c.push('root = Stack([TextContent("before"), Nope("a"), TextContent("after")])\n');
    expect(c.errors()).toEqual([]);
    c.end();
    const s = c.layout(400);
    expect(bad(s)).toEqual([]);
    expect(s.nodes.filter((n) => n.primitive === 'Text').map((n) => n.props.text)).toEqual(['before', 'after']);
    expect(c.errors().map((e) => e.code)).toContain('unknown-component');
  });

  it('malformed input never crashes layout', () => {
    const deep = `root = ${'Stack(['.repeat(200)}TextContent("deep")${'])'.repeat(200)}\n`;
    const junk = ['\u0000\u0001\uD800￿\x7f binary', 'root = Stack([TextContent("a"', 'root = Stack([TextContent("a")', 'root = "unclosed', 'root = Stack(',
      'x'.repeat(20_000), '', '   \n\t  ', 'a = TextContent("a")', 'root = Stack([a])\na = Stack([a])', 'root = Stack([root])', 'a = Stack([a])\nroot = a', deep, '}{ ))) ==='];
    for (const text of junk) {
      for (const end of [false, true]) {
        const c = createCore();
        if (end) c.reset(text);
        else c.push(text);
        expect(sceneProblems(c.layout(300)), text.slice(0, 20)).toEqual([]);
        c.end();
        expect(sceneProblems(c.layout(300)), text.slice(0, 20)).toEqual([]);
        expect(() => c.errors()).not.toThrow();
      }
    }
  });

  it('truncating gallery.oui every 97 chars: reset and streaming with/without end(), all tabs', () => {
    // lays out every tab already present in the truncated prefix
    const allTabs = (c: Core, at: string) => {
      for (const t of TABS) {
        const key = tabKey(c.layout(400), tabName(t));
        if (key) c.dispatch({ type: 'click', key });
        expect(sceneProblems(c.layout(400)), `${t} ${at}`).toEqual([]);
      }
    };
    for (let i = 0; i <= gallery.length; i += 97) {
      const prefix = gallery.slice(0, i);
      const c = createCore();
      c.reset(prefix);
      allTabs(c, `reset @${i}`);
      const d = createCore();
      d.push(prefix);
      allTabs(d, `stream @${i}`);
      expect(d.errors()).toEqual([]);
      d.end();
      allTabs(d, `end @${i}`);
    }
  }, 60_000);

  it('throwing component renders Fallback with its name, other nodes stay intact, errors() empty until end()', () => {
    boom.name = 'CardHeader';
    try {
      const c = createCore();
      c.push('root = Stack([CardHeader("a"), TextContent("kept")])\n');
      const s = c.layout(400);
      expect(sceneProblems(s)).toEqual([]);
      expect(s.nodes.filter((n) => n.primitive === 'Fallback').map((n) => n.props.text)).toEqual(['CardHeader']);
      expect(s.nodes.some((n) => n.primitive === 'Text' && n.props.text === 'kept')).toBe(true);
      expect(c.errors()).toEqual([]);
      c.end();
      expect(c.layout(400).nodes.filter((n) => n.primitive === 'Fallback')).toHaveLength(1);
      expect(c.errors()).toEqual([{ code: 'render-error', statementId: 'root', message: 'boom' }]);
    } finally { boom.name = undefined; }
  });
});
