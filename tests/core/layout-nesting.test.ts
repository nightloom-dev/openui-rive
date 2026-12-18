// Yoga layout time grows exponentially with subtree height under containers of indefinite (shrink-to-fit) width. Deep such containers without an explicit w
// receive a definite width (in a row: w 0 + grow; in a column: w 100%): only rect changes. Assertions are structural (keys, node count, scene bounds);
// timing checks provide generous safety bounds. Synchronous wasm cannot be aborted by timeouts, so heavy repros are guarded by
// the fast `stretches` precondition (which fails in milliseconds if stretching is disabled).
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
const blueprint: Kit = { tokens: stub.tokens, measure: createMeasure(JSON.parse(read('../../kits/blueprint.metrics.json'))) };
const nest = (n: number, open: (i: number) => string, close: (i: number) => string, leaf = 'TextContent("x")') =>
  Array.from({ length: n }, (_, i) => open(i)).join('') + leaf + Array.from({ length: n }, (_, i) => close(n - 1 - i)).join('');
const plain = (n: number) => nest(n, () => 'Stack([TextContent("t"),', () => '])');
const stk = (n: number, dir: (i: number) => string) => 'root = ' + nest(n, () => 'Stack([TextContent("t"),', (i) => `], "${dir(i)}")`);
const alt = (n: number, flat = false) => stk(n, (i) => (flat || i % 2 === 0 ? 'column' : 'row'));
// spine of n plain columns, each with a text sibling and k alternating subtrees of height h (below MAX_H until TALL threshold); flat uses the same nodes without alternation
const spine = (n: number, k: number, h: number, flat = false) => 'root = ' + nest(n, () => `Stack([TextContent("t"), ${Array.from({ length: k }, () => nest(h - 1, () => 'Stack([TextContent("t"),', (i) => `], "${flat || i % 2 === 0 ? 'column' : 'row'}")`)).join(', ')}, `, () => '])');
const lay = (p: string, w = 800, kit?: Kit) => { const c = createCore(); if (kit) c.setKit(kit); c.reset(p); const s = c.layout(w); return { c, s }; };
const sig = (s: Scene) => s.nodes.map((n) => `${n.key}:${n.primitive}`);
const deepErr = (c: ReturnType<typeof createCore>) => c.errors().filter((e) => e.code === 'max-depth');
const text = (id: string): VNode => ({ id, primitive: 'Text', text: { style: 'body', text: 'tt' } });
const chain = (h: number, style: VNode['style']): VNode => { // h Surface containers with ids c0..: keys root/c0/c1...
  let v: VNode = text('l');
  for (let i = h - 1; i >= 0; i--) v = { id: `c${i}`, primitive: 'Surface', style, children: [v] };
  return v;
};
const lone = (v: VNode, w = 800) => layoutScene({ id: '', style: { dir: 'row' }, children: [v] }, w, stub);

const stretches = lone(chain(13, undefined)).deep !== undefined && layoutScene({ id: '', style: { align: 'center' }, children: [chain(30, undefined)] }, 300, stub).deep !== undefined;

// without stretching, the blocks below would take minutes (Yoga exponential blowup) — guarded by precondition
it('deep container stretching is active (guards remaining suites in this file)', () => expect(stretches).toBe(true));

describe.runIf(stretches)('repros: time budget and no Fallback at depth <= 200', () => {
  const cases: [string, string, number][] = [
    ['(a) row over n=80 column chain', `root = Stack([TextContent("t"), Stack([TextContent("t"), ${plain(80)}], "row")])`, 3000],
    ['(a) four nested rows over two 90-deep chains', 'root = ' + nest(4, () => 'Stack([TextContent("t"),', () => '], "row")', `Stack([${plain(90)}, ${plain(90)}])`), 3000],
    ['(b) row, row, column depth 198', stk(198, (i) => ['row', 'row', 'column'][i % 3]!), 3000],
    ['(c) center n=100', 'root = ' + nest(100, () => 'Stack([TextContent("t"),', () => '], "column", "s", "center")'), 3000],
    ['(c) start n=100', 'root = ' + nest(100, () => 'Stack([TextContent("t"),', () => '], "column", "s", "start")'), 3000],
    ['(c) end n=100', 'root = ' + nest(100, () => 'Stack([TextContent("t"),', () => '], "column", "s", "end")'), 3000],
    ['(c) Card center depth 25', 'root = ' + nest(25, () => 'Card([TextContent("t"),', () => '], "clear", "column", "s", "center")'), 3000],
    ['(c) Card center depth 60', 'root = ' + nest(60, () => 'Card([TextContent("t"),', () => '], "clear", "column", "s", "center")'), 3000],
    ['alternating d=36', alt(36), 3000],
    ['alternating d=150', alt(150), 3000],
    ['alternating d=198', alt(198), 3000],
    ['spine 150 columns x 1 subtree height 11', spine(150, 1, 11), 3000], // without stretching takes many seconds; 185x3 is tested structurally below
  ];
  for (const [name, p, limit] of cases) it(name, () => {
    const t = performance.now();
    const { c, s } = lay(p);
    expect(performance.now() - t).toBeLessThan(limit);
    expect(sceneProblems(s)).toEqual([]);
    expect(s.nodes.some((n) => n.primitive === 'Fallback')).toBe(false);
    expect(c.errors()).toEqual([expect.objectContaining({ code: 'max-depth', message: expect.not.stringContaining('Fallback') })]);
    expect(c.layout(800) && deepErr(c)).toHaveLength(1); // single entry per frame
  }, 20_000);
});

describe.runIf(stretches)('criteria: which containers get stretched', () => {
  it('row child deeper than 12 reports stretching, not Fallback; keys and node count unchanged', () => {
    const r = lone(chain(13, undefined));
    expect(r.deep).toBe('nesting too deep: deep auto-width containers stretched');
    expect(r.scene.nodes.map((n) => n.key)).toEqual([...Array.from({ length: 13 }, (_, i) => 'root/' + Array.from({ length: i + 1 }, (_, j) => `c${j}`).join('/')), 'root/' + Array.from({ length: 13 }, (_, j) => `c${j}`).join('/') + '/l']);
  });
  it('height <= 12, stretch column, self stretch, and explicit w are not candidates', () => {
    expect(lone(chain(11, undefined)).deep).toBeUndefined(); // height 12
    expect(lone(chain(12, undefined)).deep).toBeDefined(); // height 13 > MAX_H
    expect(layoutScene(chain(30, undefined), 800, stub).deep).toBeUndefined(); // column with stretch: definite width
    expect(layoutScene({ id: '', style: { align: 'center' }, children: [{ ...chain(30, { self: 'stretch' }), style: { self: 'stretch' } }] }, 800, stub).deep).toBeUndefined();
    const own = lone(chain(30, undefined)); // baseline comparison: stretched
    expect(own.deep).toBeDefined();
    const fixed = lone({ ...chain(30, undefined), style: { w: 40 } });
    expect(fixed.deep).toBeUndefined();
    expect(fixed.scene.nodes.find((n) => n.key === 'root/c0')!.rect.w).toBe(40 * stub.tokens.space);
  });
  it('align-center column: deep child gets w 100% and stays within parent bounds', () => {
    const t: VNode = { id: '', style: { align: 'center' }, children: [chain(30, undefined)] };
    const r = layoutScene(t, 300, stub);
    expect(r.deep).toBeDefined();
    expect(r.scene.nodes.find((n) => n.key === 'root/c0')!.rect.w).toBe(300);
  });
  it('deeper than 200 falls back to Fallback with diagnostic message', () => {
    const r = layoutScene(chain(205, undefined), 800, stub);
    expect(r.deep).toBe('nesting too deep: subtree replaced with Fallback');
  });
});

describe.runIf(stretches)('long path (> 40 levels): stretch threshold drops to 3', () => {
  // m plain columns over a row with a candidate: path length through candidate = m + 1 + candidate height
  const tallAt = (m: number, cand: VNode): VNode => {
    let v: VNode = { id: 'r', style: { dir: 'row' }, children: [cand] };
    for (let i = m - 1; i >= 0; i--) v = { id: `p${i}`, primitive: 'Surface', children: [v] };
    return v;
  };
  it('threshold boundary on long path: height 3 skipped, height 4 stretched', () => {
    expect(layoutScene(tallAt(37, chain(2, undefined)), 800, stub).deep).toBeUndefined();
    expect(layoutScene(tallAt(37, chain(3, undefined)), 800, stub).deep).toBeDefined();
  });
  it('TALL boundary: path 40 uses threshold 12, path 41 uses threshold 3', () => {
    expect(layoutScene(tallAt(35, chain(3, undefined)), 800, stub).deep).toBeUndefined();
    expect(layoutScene(tallAt(36, chain(3, undefined)), 800, stub).deep).toBeDefined();
  });
  it('shallow row child beside a deep branch is not stretched', () => {
    const r: VNode = { id: '', style: { dir: 'row' }, children: [chain(4, undefined), chain(60, { w: 10 })] };
    expect(layoutScene(r, 800, stub).deep).toBeUndefined();
  });
  it('spine: keys and node count match non-alternating spine', () => {
    for (const [n, k] of [[150, 1], [185, 3]] as const) {
      const a = lay(spine(n, k, 11)), b = lay(spine(n, k, 11, true));
      expect(sig(a.s)).toEqual(sig(b.s));
      expect(a.s.nodes.length).toBe(b.s.nodes.length);
      expect(a.c.errors()).toEqual([expect.objectContaining({ code: 'max-depth', message: expect.stringContaining('stretched') })]);
    }
  }, 60_000);
});

describe.runIf(stretches)('wrapper with out-of-flow children (modal) is not stretched', () => {
  const t = (id: string): VNode => ({ id, primitive: 'Text', text: { style: 'body', text: 'tt' } });
  const modal: VNode = { id: 'm', children: [{ id: 'scrim', overlay: true, children: [chain(13, undefined)] }] }; // like Modal: { id: '', [scrim overlay] }, height 15 > 12
  const row = (...c: VNode[]): VNode => ({ id: '', style: { dir: 'row', justify: 'center' }, children: c });
  it('siblings in a justify-center row do not shift and no stretching occurs', () => {
    const a = layoutScene(row(t('a'), modal, t('b')), 800, stub), b = layoutScene(row(t('a'), t('b')), 800, stub);
    expect(a.deep).toBeUndefined();
    for (const k of ['root/a', 'root/b']) expect(a.scene.nodes.find((n) => n.key === k)!.rect).toEqual(b.scene.nodes.find((n) => n.key === k)!.rect);
  });
  it('normal child + modal: modal height ignored; deep normal child + overlay is stretched', () => {
    const ov = (c: VNode): VNode => ({ id: 'scrim', overlay: true, children: [c] });
    expect(layoutScene(row(t('a'), { id: 'm', children: [t('b'), ov(chain(13, undefined))] }), 800, stub).deep).toBeUndefined();
    expect(layoutScene(row(t('a'), { id: 'm', children: [chain(13, undefined), ov(t('x'))] }), 800, stub).deep).toBeDefined();
  });
  it('absolute child is also out-of-flow', () => {
    const abs: VNode = { id: 'm', children: [{ ...chain(13, undefined), style: { absolute: true } }] };
    expect(layoutScene(row(t('a'), abs, t('b')), 800, stub).deep).toBeUndefined();
  });
});

describe.runIf(stretches)('structure: content and keys match non-alternating layout', () => {
  it('keys and primitives match a pure column', () => {
    for (const n of [10, 16, 24, 40]) {
      const a = lay(alt(n)), b = lay(alt(n, true));
      expect(sig(a.s)).toEqual(sig(b.s));
      expect(a.s.nodes.length).toBe(n + 1);
    }
  });
  it('Card: keys and primitives match a pure column (stretched Card keeps owner)', () => {
    const card = (n: number, flat = false) => 'root = ' + nest(n, () => 'Card([TextContent("t"),', (i) => `], "card", "${flat || i % 2 === 0 ? 'column' : 'row'}")`);
    for (const n of [16, 30]) expect(sig(lay(card(n)).s)).toEqual(sig(lay(card(n, true)).s));
  });
  it('gallery (all tabs and Modal) and t1 at 320/600/1280 with stub and blueprint trigger no stretching', () => {
    for (const kit of [stub, blueprint]) for (const w of [320, 600, 1280]) {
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

describe('playground replays (charts-heavy: depth 5) are not stretched', () => {
  it('all full replays at 320/600/1280 with stub and blueprint', () => {
    const full = replays.filter((r) => !r.base);
    expect(full.length).toBeGreaterThan(5);
    for (const r of full) for (const kit of [stub, blueprint]) for (const w of [320, 600, 1280]) {
      const c = createCore(); c.setKit(kit); c.reset(r.chunks.map((x) => x.text).join('')); c.end(); c.layout(w);
      expect(deepErr(c), `${r.name} @${w}`).toEqual([]);
    }
  }, 60_000);
});

// dashboard: regions x weeks, 6 nested rows of week column + next level
const week = (k: number) => `Stack([TextContent("W${k}"), TextContent("${k}0 k"), TextContent("${k}2 ord")])`;
const dash = 'root = ' + nest(6, (i) => `Stack([CardHeader("Region ${i + 1}"), Stack([${week(i + 1)}, Stack([`, () => '])], "row")])', week(7));
describe.runIf(stretches)('dashboard with 6 nested rows', () => {
  for (const [kn, kit] of [['stub', stub], ['blueprint', blueprint]] as const) for (const w of [600, 1280]) {
    it(`${kn} @${w}: everything stays within scene bounds and siblings do not overlap`, () => {
      const { c, s } = lay(dash, w, kit);
      expect(c.errors()).toEqual([expect.objectContaining({ code: 'max-depth', message: expect.stringContaining('stretched') })]);
      expect(sceneProblems(s)).toEqual([]);
      const out = s.nodes.filter((n) => n.rect.x < -0.5 || n.rect.x + n.rect.w > w + 0.5);
      expect(out.map((n) => `${n.key} x=${n.rect.x} w=${n.rect.w}`)).toEqual([]);
      const texts = s.nodes.filter((n) => n.primitive === 'Text');
      expect(texts).toHaveLength(6 + 7 * 3);
      expect(texts.filter((n) => !(n.rect.w > 0)).map((n) => n.key)).toEqual([]); // stretched nodes do not collapse to 0 width
      for (const a of texts) for (const b of texts) {
        if (a === b) continue;
        const ox = Math.min(a.rect.x + a.rect.w, b.rect.x + b.rect.w) - Math.max(a.rect.x, b.rect.x), oy = Math.min(a.rect.y + a.rect.h, b.rect.y + b.rect.h) - Math.max(a.rect.y, b.rect.y);
        expect(ox > 0.5 && oy > 0.5, `${a.key} x ${b.key}`).toBe(false);
      }
    });
  }
});

describe.runIf(stretches)('stream: 0 stability violations (keys and primitives stable)', () => {
  it('dashboard char-by-char', () => {
    expect(streamCheck(dash, cut(dash, 1)).viol).toEqual([]);
  }, 120_000);
  for (const n of [12, 40]) it(`alternating depth ${n} char-by-char`, () => {
    const p = alt(n);
    expect(streamCheck(p, cut(p, 1)).viol).toEqual([]);
  }, 120_000);
});
