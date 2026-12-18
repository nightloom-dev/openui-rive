// Block children in a wrapping Stack/Card row (Card, column Stack, Form, Table, charts) share row width within parent bounds; natural children (text, Tag, Button, TagBlock, Select...) keep natural width.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { sceneProblems, type Scene } from '../../src/contracts/index';
import { createCore } from '../../src/index';
import { stubKit } from '../../src/modules/core/layout/index';
import { createMeasure } from '../../src/modules/web/kit';
import { cut, streamCheck } from './ac4';

const metrics = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../../kits/blueprint.metrics.json'), 'utf8'));
const KITS = { stub: undefined, blueprint: { tokens: stubKit().tokens, measure: createMeasure(metrics) } } as const;
// Frozen Sonnet programs in fixtures/ guard wrapping row layout independently of updated replay recordings.
const fixture = (n: string) => fs.readFileSync(path.resolve(import.meta.dirname, `fixtures/${n}-sonnet.oui`), 'utf8');
const heavy = fixture('charts-heavy');

function outside(s: Scene, w: number): string[] {
  return [...sceneProblems(s), ...s.nodes.flatMap((n) => {
    const { x, w: nw, h } = n.rect;
    return n.primitive && (x < -0.5 || x + nw > w + 0.5 || nw <= 0 || h <= 0) ? [`${n.key} ${n.primitive} x=${x} w=${nw} @${w}`] : [];
  })];
}
const open = (p: string, w: number, kit?: (typeof KITS)[keyof typeof KITS]) => {
  const c = createCore({ ghosts: false });
  if (kit) c.setKit(kit);
  c.reset(p);
  return c.layout(w);
};
const rect = (s: Scene, key: string) => s.nodes.find((n) => n.key === key)!.rect;
const ROWS: [string, string][] = [['cardDau', 'cardRevenue'], ['cardTraffic', 'cardFeatures'], ['cardSignups', 'cardScatter']];
const GAP = 24; // gap "l" = 3 tokens * space 8

describe('charts-heavy: wrapping row cards', () => {
  for (const [kn, kit] of Object.entries(KITS)) for (const w of [375, 720, 1280]) {
    it(`${kn} @${w}`, () => {
      const s = open(heavy, w, kit);
      expect(outside(s, w)).toEqual([]);
      for (const [a, b] of ROWS) {
        const [ra, rb] = [rect(s, a), rect(s, b)];
        if (w === 375) {
          expect([ra.w, rb.w]).toEqual([w, w]); // do not fit side-by-side: wrap to full width
          expect(rb.y).toBeGreaterThan(ra.y);
        } else {
          for (const r of [ra, rb]) expect(r.w).toBeGreaterThanOrEqual(0.45 * (w - GAP));
          expect(ra.w + GAP + rb.w).toBeCloseTo(w, 1); // row filled completely
          expect(rb.y).toBe(ra.y);
        }
      }
    });
  }

  it('char-by-char stream @720: keys and primitives stay stable', () => {
    expect(streamCheck(heavy, cut(heavy, 1), { width: 720 }).viol).toEqual([]);
  }, 60_000); // ~5700 layout frames on stub kit

  it('Card(row, wrap): child cards share Card row width', () => {
    const s = open('root = Card([Card([TextContent("A")]), Card([TextContent("B")])], "card", "row", "m", "stretch", "start", true)', 720);
    const [a, b] = s.nodes.filter((n) => n.primitive === 'Surface' && n.key !== 'root');
    expect(a!.rect.w).toBeCloseTo((720 - 2 * 16 - 16) / 2, 1);
    expect(b!.rect.y).toBe(a!.rect.y);
  });
});

describe('wrapping row leaves do not stretch', () => {
  const kids = ['Tag("alpha")', 'Tag("beta", "green")', 'Button("Go", @ToAssistant("g"))', 'Button("Second action", @ToAssistant("h"))'];
  const alone = (k: string, w: number) => open(`root = Stack([${k}], "row")`, w).nodes.find((n) => n.primitive === 'Tag' || n.primitive === 'Button')!.rect.w;
  for (const w of [375, 1280]) {
    it(`Stack(row, wrap) of Tag and Button @${w}: widths match standalone`, () => {
      const s = open(`root = Stack([${kids.join(', ')}], "row", "s", "start", "start", true)`, w);
      const got = s.nodes.filter((n) => n.primitive === 'Tag' || n.primitive === 'Button');
      expect(got.map((n) => n.rect.w)).toEqual(kids.map((k) => alone(k, w)));
    });
  }
  it('Buttons and Tabs keep natural trigger widths', () => {
    const b = open('root = Buttons([Button("Create new workspace", @ToAssistant("x")), Button("Import", @ToAssistant("y"))])', 1280);
    const t = open('root = Tabs([TabItem("a", "Overview page", [TextContent("x")]), TabItem("b", "Forecasts", [TextContent("y")])])', 1280);
    expect(b.nodes.filter((n) => n.primitive === 'Button').map((n) => n.rect.w)).toEqual(['Create new workspace', 'Import'].map((l) => alone(`Button("${l}", @ToAssistant("x"))`, 1280)));
    expect(t.nodes.filter((n) => n.role === 'tab').every((n) => n.rect.w < 200)).toBe(true);
  });
});

describe('text atoms, Tag, Button, TagBlock in wrapping row behave like standalone', () => {
  const ROW = (kids: string) => `root = Stack([${kids}], "row", "s", "start", "start", true)`;
  const X = (s: Scene, p: string) => s.nodes.filter((n) => n.primitive === p);
  const A = 'Button("Edit", @ToAssistant("e"))', B = 'Button("Delete", @ToAssistant("d"))';
  for (const w of [240, 375, 720, 1280]) {
    it(`[TextContent, TextContent] @${w}: single line at natural widths`, () => {
      const s = open(ROW('TextContent("a"), TextContent("b")'), w), [a, b] = X(s, 'Text');
      expect(outside(s, w)).toEqual([]);
      expect(b!.rect.y).toBe(a!.rect.y);
      expect(b!.rect.x).toBeCloseTo(a!.rect.x + a!.rect.w + 8, 1);
    });
    it(`[TextContent, Tag] @${w}: tag sits beside text`, () => {
      const s = open(ROW('TextContent("Status:"), Tag("ok", "green")'), w), [t] = X(s, 'Text'), [g] = X(s, 'Tag');
      expect(g!.rect.y).toBe(t!.rect.y);
      expect(g!.rect.x).toBeCloseTo(t!.rect.x + t!.rect.w + 8, 1);
    });
    it(`[TagBlock, Buttons] @${w}: button immediately follows tags`, () => {
      const s = open(ROW('TagBlock(["a", "b"]), Buttons([Button("Go", @ToAssistant("g"))])'), w), tags = X(s, 'Tag'), [b] = X(s, 'Button');
      expect(b!.rect.y).toBe(tags[0]!.rect.y);
      expect(b!.rect.x).toBeLessThan(tags.at(-1)!.rect.x + tags.at(-1)!.rect.w + 9);
    });
    it(`Card > Card > Row[Card, Card] @${w}: children stay inside parent`, () => {
      const s = open('root = Card([Card([Stack([Card([TextContent("x")]), Card([TextContent("y")])], "row", "s", "start", "start", true)])])', w);
      const [, mid, ...kids] = X(s, 'Surface');
      expect(outside(s, w)).toEqual([]);
      for (const k of kids) expect(k.rect.x + k.rect.w).toBeLessThanOrEqual(mid!.rect.x + mid!.rect.w - 16 + 0.5);
    });
  }
  for (const w of [320, 375, 720, 1280]) it(`[TextContent, Button, Button] @${w}: all on one line`, () => {
    const s = open(ROW(`TextContent("3 selected"), ${A}, ${B}`), w);
    expect(new Set(s.nodes.filter((n) => n.primitive).map((n) => n.rect.y)).size).toBe(1);
  });
  it('Select with w = 100% does not split the row: Button wraps to next line', () => {
    for (const w of [375, 720]) {
      const s = open(ROW('Select("s", [SelectItem("a", "Alpha")], "Choose"), Button("Go", @ToAssistant("g"))'), w);
      expect(X(s, 'Select')[0]!.rect.w).toBe(w);
      expect(X(s, 'Button')[0]!.rect.y).toBeGreaterThan(0);
    }
  });
  it('q4-revenue: KPI cards share row at 720, stack at 320/375 (3 x 192 px do not fit)', () => {
    const q4 = fixture('q4-revenue');
    const ys = (w: number) => ['kpi1', 'kpi2', 'kpi3'].map((k) => rect(open(q4, w), k).y);
    expect(new Set(ys(720)).size).toBe(1);
    expect(new Set(ys(375)).size).toBe(3);
  });
  it('q4-revenue char-by-char stream @720', () => {
    const q4 = fixture('q4-revenue');
    expect(streamCheck(q4, cut(q4, 1), { width: 720 }).viol).toEqual([]);
  }, 60_000);

  it('q4-revenue @720: calculator columns share row without squashing fields', () => {
    const q4 = fixture('q4-revenue');
    const s = open(q4, 720);
    for (const k of ['priceCol.1', 'growthCol.1', 'scenarioCol.1/select']) expect(rect(s, k).w, k).toBeGreaterThanOrEqual(0.3 * 688);
  });
});

describe('growing blocks and natural nodes beside Tag("t")', () => {
  const T = 'Tag("t")', S = (e: string) => `root = Stack([${e}, ${T}], "row", "s", "start", "start", true)`;
  const cols = '["Oct", "Nov"], [Series("A", [1, 2])]';
  const BLOCKS: Record<string, string> = {
    Form: 'Form("f", Buttons([Button("Go", @ToAssistant("g"))]), [FormControl("N", Input("n", "x"))])',
    Table: 'Table([Col("A", ["x", "y"]), Col("B", [1, 2], "number")])',
    BarChart: `BarChart(${cols})`, LineChart: `LineChart(${cols})`, AreaChart: `AreaChart(${cols})`, RadarChart: `RadarChart(${cols})`,
    PieChart: 'PieChart(["a", "b"], [1, 2])', RadialChart: 'RadialChart(["a", "b"], [1, 2])', HorizontalBarChart: `HorizontalBarChart(${cols})`,
    SingleStackedBarChart: 'SingleStackedBarChart(["a", "b"], [1, 2])', ScatterChart: 'ScatterChart([ScatterSeries("S", [Point(1, 2), Point(2, 3)])])',
    'Stack-column': 'Stack([TextContent("x")], "column")', 'Stack(row, wrap)': 'Stack([TextContent("x")], "row", "s", "start", "start", true)',
  };
  for (const [name, e] of Object.entries(BLOCKS)) it(`${name} grows: tag sits right of block @1280`, () => {
    const s = open(S(e), 1280);
    expect(outside(s, 1280)).toEqual([]);
    expect(s.nodes.find((x) => x.primitive === 'Tag')!.rect.x).toBeGreaterThan(600); // tag placed past 600 px
  });
  it('Stack(row) without wrap keeps natural width', () => {
    const s = open(S('Stack([TextContent("x")], "row")'), 1280);
    expect(s.nodes.find((x) => x.primitive === 'Tag')!.rect.x).toBeLessThan(100);
  });

  // Every gallery component (first occurrence) beside a tag: nothing overflows and no non-empty text has zero width.
  const gallery = fs.readFileSync(path.resolve(import.meta.dirname, '../../spec/gallery.oui'), 'utf8').replace(/^root = /m, 'gal = ');
  const calls = new Map<string, string>();
  for (const m of gallery.matchAll(/\b([A-Z][A-Za-z]+)\(/g)) {
    if (calls.has(m[1]!) || /[A-Za-z0-9_"']/.test(gallery[m.index! - 1] ?? ' ') && gallery[m.index! - 1] !== ' ') continue;
    let d = 0, q = '', i = m.index! + m[1]!.length;
    for (; i < gallery.length; i++) {
      const ch = gallery[i]!;
      if (q) { if (ch === '\\') i++; else if (ch === q) q = ''; } else if (ch === '"' || ch === "'") q = ch; else if (ch === '(') d++; else if (ch === ')' && --d === 0) break;
    }
    calls.set(m[1]!, gallery.slice(m.index!, i + 1));
  }
  it('gallery component expressions discovered', () => expect(calls.size).toBeGreaterThan(60));
  for (const w of [375, 1280]) for (const [name, e] of calls) it(`${name} in wrapping row @${w}: no zero width`, () => {
    const s = open(`${gallery}\n${S(e)}`, w);
    expect(outside(s, w)).toEqual([]);
    expect(s.nodes.filter((n) => n.key.startsWith('root.') && n.primitive === 'Text' && n.rect.w === 0 && (n.props as { text?: string } | undefined)?.text)).toEqual([]);
  });

  // NATURAL: element width in a wrapping row matches a non-wrapping row; full-width types push the tag onto the next line.
  const FULL = new Set(['Select', 'Image', 'Separator']);
  const frame = (e: string, wrap: boolean) => {
    const s = open(`${gallery}\nroot = Stack([${e}, Tag("t")], "row", "s", "start", "start", ${wrap})`, 1280);
    const tag = s.nodes.filter((n) => n.primitive === 'Tag').at(-1)!, mine = s.nodes.filter((n) => n.primitive && n.key.startsWith('root.') && n !== tag);
    return { tag, w: Math.max(...mine.map((n) => n.rect.x + n.rect.w)) - Math.min(...mine.map((n) => n.rect.x)) };
  };
  // List duplicated intentionally (not importing NATURAL) so removing a type from NATURAL still fails this check.
  const NATURAL = ['TextContent', 'MarkDownRenderer', 'CardHeader', 'Text', 'BoldText', 'Label', 'InlineHeader', 'Tag', 'TagBlock', 'Button', 'Buttons', 'IconButton', 'Icon', 'Select', 'Image', 'Callout', 'TextCallout', 'CodeBlock', 'Separator'];
  for (const name of NATURAL) it(`NATURAL ${name}: keeps natural width in wrapping row`, () => {
    const e = calls.get(name);
    expect(e, `missing expression for ${name} in gallery`).toBeDefined();
    const on = frame(e!, true);
    if (FULL.has(name)) expect(on.tag.rect.y).toBeGreaterThan(0);
    else expect(on.w).toBeCloseTo(frame(e!, false).w, 0);
  });
  it('Input with w = 100% does not shrink: Button wraps to next line', () => {
    const s = open(S('Input("q", "Search")').replace(T, 'Button("Go", @ToAssistant("g"))'), 375);
    expect(s.nodes.find((n) => n.primitive === 'Input')!.rect.w).toBe(375);
    expect(s.nodes.find((n) => n.primitive === 'Button')!.rect.y).toBeGreaterThan(0);
  });
});
