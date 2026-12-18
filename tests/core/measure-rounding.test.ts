// Yoga re-measures leaves at widths rounded down to float32 (61.599998 instead of 61.6) — without tolerance the measurer wraps single-line text.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Kit } from '../../src/contracts/index';
import { createCore } from '../../src/index';
import { layoutScene, stubKit } from '../../src/modules/core/layout/index';
import type { VNode } from '../../src/modules/core/types';

const st = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../../kits/blueprint.metrics.json'), 'utf8')).styles as Record<string, { size: number; lineHeight: number }>;

/** Kit double using blueprint metrics: 0.55 * size char width, greedy word wrap, lineHeight per line. */
const blueprint: Kit = {
  tokens: stubKit().tokens,
  measure(style, text, maxWidth) {
    const s = st[style] ?? st.body!, cw = s.size * 0.55, sp = cw;
    let lines = 1, cur = 0, w = 0;
    for (const word of text.split(' ')) {
      const ww = word.length * cw;
      if (cur > 0 && cur + sp + ww > maxWidth) { w = Math.max(w, cur); lines++; cur = ww; } else cur += (cur > 0 ? sp : 0) + ww;
    }
    return { w: Math.max(w, cur), h: s.lineHeight * lines };
  },
};
const KITS: [string, Kit][] = [['stub', stubKit()], ['blueprint', blueprint]];

const leaf = (id: string, text: string): VNode => ({ id, primitive: 'Text', text: { style: 'body', text } });
const natural = (kit: Kit, text: string) => kit.measure('body', text, Infinity);
/** Leaf under a root container (root width assigned by Yoga); returns the leaf rect. */
const place = (box: VNode, kit: Kit) => layoutScene({ id: '', style: { align: 'start' }, children: [box] }, 1280, kit).scene.nodes.find((n) => n.primitive === 'Text')!.rect;
const tabs = (labels: string[]) => `root = Stack([${labels.map((l) => `Button("${l}")`).join(', ')}], "row", "s", "stretch", "start", true)\n`;
const run = (program: string, width: number, kit: Kit) => { const c = createCore({ ghosts: false }); c.setKit(kit); c.reset(program); return c.layout(width); };

/** Deterministic LCG PRNG without Math.random. */
function lcg(seed: number) { let x = seed; return () => (x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 2 ** 32; }

describe('float32 rounding tolerance for text wrapping in a wrapping row', () => {
  it('Stack row wrap + stretch: button stays single-line (stub 35.6, not 55.2) in Stack and Card', () => {
    for (const w of [240, 320, 600, 1280]) {
      for (const p of [tabs(['Forms', 'Layout', 'Save']), `root = Card([${tabs(['Cancel', 'Save']).slice(7, -1)}])\n`]) {
        const btn = run(p, w, stubKit()).nodes.filter((n) => n.primitive === 'Button');
        expect(btn.length).toBeGreaterThan(0);
        for (const b of btn) expect(b.rect.h, `${w} ${b.label}`).toBeCloseTo(35.6, 6);
      }
    }
    for (const b of run(tabs(['Forms', 'Layout']), 600, blueprint).nodes.filter((n) => n.primitive === 'Button')) expect(b.rect.h).toBeLessThan(40);
  });

  it('layoutScene: wrapping row with text leaf matching row width stays single-line', () => {
    for (const [name, kit] of KITS) for (const t of ['x', 'xxxxxxx', 'Forms', 'Layout tab']) {
      const nat = natural(kit, t), one = kit.measure('body', t, Infinity).h;
      const row: VNode = { id: '', style: { dir: 'row', wrap: true, w: `${nat.w}px` }, children: [leaf('a', t)] };
      expect(place(row, kit).h, `${name} ${t}`).toBeCloseTo(one, 2);
    }
  });

  it('property: across 200 strings with row width >= natural width, leaf in wrapping row matches column height', () => {
    const rnd = lcg(23), words = ['a', 'Forms', 'Layout', 'Cards', 'x1', 'Tab', 'Overview', 'qq'];
    let checked = 0;
    for (let i = 0; i < 200; i++) {
      const text = Array.from({ length: 1 + Math.floor(rnd() * 4) }, () => words[Math.floor(rnd() * words.length)]!).join(' ') + 'z'.repeat(Math.floor(rnd() * 9));
      const [, kit] = KITS[i % 2]!;
      const nat = natural(kit, text).w, extra = [0, 0, 0.001, 0.4, 20][i % 5]!;
      const rowW = nat + extra;
      const mk = (dir: 'row' | 'column', wrap: boolean): VNode => ({ id: '', style: { dir, wrap, w: `${rowW}px`, align: 'start' }, children: [leaf('a', text)] });
      const row = { rect: place(mk('row', true), kit) }, col = { rect: place(mk('column', false), kit) };
      expect(row.rect.h, `${text} ${rowW}`).toBe(col.rect.h);
      expect(row.rect.h).toBeCloseTo(kit.measure('body', text, Infinity).h, 2);
      expect(row.rect.w).toBeLessThanOrEqual(rowW + 0.011);
      checked++;
    }
    expect(checked).toBe(200);
  });

  it('legitimate wrapping still occurs: paragraph in narrow card at 240 and text 0.5 px wider than available', () => {
    const para = 'Lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua';
    for (const [name, kit] of KITS) {
      const s = { rect: place({ id: '', style: { w: '120px' }, children: [leaf('p', para)] }, kit) };
      expect(s.rect.h, name).toBe(kit.measure('body', para, 120).h);
      expect(s.rect.h).toBeGreaterThan(natural(kit, para).h * 3);
      const t = 'Forms Layout', nat = natural(kit, t).w, one = natural(kit, t).h;
      for (const d of [0.02, 0.1, 0.5]) {
        const wide = { rect: place({ id: '', style: { dir: 'row', wrap: true, w: `${nat - d}px` }, children: [leaf('a', t)] }, kit) };
        expect(wide.rect.h, `${name} ${d} px narrower`).toBeGreaterThan(one * 1.5);
        expect(wide.rect.w).toBeLessThanOrEqual(nat - d + 0.011);
      }
    }
  });

  it('measure cache does not bleed across boxes of nat±0.3 or distinct same-length texts in one layout', () => {
    for (let n = 1; n <= 40; n++) {
      const t = Array.from({ length: 2 + (n % 3) }, (_, i) => 'w'.repeat(1 + ((n + i) % 4))).join(' '), kit = blueprint;
      const { w: nat, h: one } = natural(kit, t);
      const box = (id: string, w: number): VNode => ({ id, style: { w: `${w}px` }, children: [leaf('a', t)] });
      const rects = layoutScene({ id: '', style: { align: 'start' }, children: [box('a', nat - 0.3), box('b', nat + 0.3)] }, 1280, kit).scene.nodes.filter((x) => x.primitive === 'Text');
      expect(rects[0]!.rect.h, `${t} narrower by 0.3`).toBeGreaterThan(one * 1.5);
      expect(rects[1]!.rect.h, `${t} wider by 0.3`).toBeCloseTo(one, 2);
      const u = 'x'.repeat(t.length), r2 = layoutScene({ id: '', children: [{ id: 'c', style: { w: `${nat - 0.3}px` }, children: [leaf('a', t), leaf('b', u)] }] }, 1280, kit).scene.nodes.filter((x) => x.primitive === 'Text');
      expect(r2[1]!.rect.h).toBe(kit.measure('body', u, nat - 0.3).h);
    }
  });

  it('zero available width: stub kit produces a single line', () => {
    const cols = Array.from({ length: 30 }, (_, i) => `Col("C${i}", ["v${i}"])`).join(', ');
    expect(run(`root = Table([${cols}])\n`, 240, stubKit()).height).toBeLessThan(1000);
    expect(place({ id: '', style: { w: '0px' }, children: [leaf('a', 'Hello world')] }, stubKit()).h).toBeCloseTo(22.4, 6);
  });
});
