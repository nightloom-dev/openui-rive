// Table column built with @Each(rows, x, Tag(...)) renders a Tag in every cell.
// BarChart(..., height) uses px rather than space units.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Kit, Scene } from '../../src/contracts/index';
import { createCore } from '../../src/index';
import { createMeasure } from '../../src/modules/web/kit';
import { cut, streamCheck } from './ac4';

const root = path.resolve(import.meta.dirname, '../..');
const stream = (n: string) => fs.readFileSync(path.join(root, `playground/streams/${n}.jsonl`), 'utf8').trim().split('\n').map((l) => JSON.parse(l).chunk as string).join('');
const measure = createMeasure(JSON.parse(fs.readFileSync(path.join(root, 'kits/blueprint.metrics.json'), 'utf8')));
const blueprint: Kit = { tokens: { space: 8, radius: 8, textScale: 1, springStiffness: 1, springDamping: 1, enterStagger: 0 }, measure };
const core = (program: string, kit?: Kit) => { const c = createCore(); if (kit) c.setKit(kit); c.reset(program); return c; };

const depts = ['Engineering', 'Design', 'Sales', 'Design'];
const tones = ['accent', 'positive', 'neutral', 'positive'];
const small = `root = Table([Col("Name", ["a", "b", "c", "d"]), Col("Department", @Each(depts, "d", Tag(d, null, "sm", d == "Engineering" ? "info" : d == "Design" ? "success" : "neutral")))])
depts = ${JSON.stringify(depts)}`;
const tags = (s: Scene) => s.nodes.filter((n) => n.primitive === 'Tag');

describe('Table: @Each column', () => {
  for (const w of [320, 720]) for (const [name, kit] of [['stub', undefined], ['blueprint', blueprint]] as const) {
    it(`Tag in every row with expected label and tone @${w} ${name}`, () => {
      const c = core(small, kit);
      expect(c.errors()).toEqual([]);
      const t = tags(c.layout(w));
      expect(t.map((n) => n.props.label)).toEqual(depts);
      expect(t.map((n) => n.props.tone)).toEqual(tones);
      expect(new Set(t.map((n) => n.key)).size).toBe(depts.length);
      for (const n of t) expect(n.rect.w).toBeGreaterThan(0);
    });
  }
  for (const [name, n] of [['table', 15], ['support-dashboard', 16]] as const) {
    it(`replay ${name}: @Each column cells are non-empty (${n} Tags)`, () => {
      expect(tags(core(stream(name)).layout(720)).filter((t) => /\/r\d+\//.test(t.key))).toHaveLength(n);
    });
  }
  it('char-by-char stream: 0 stability violations (data after table)', () => {
    expect(streamCheck(small, cut(small, 1)).viol).toEqual([]);
  });
  const before = (tpl: string) => `depts = ["Engineering", "Design", "Sales"]\nroot = Table([Col("Name", ["a", "b", "c"]), Col("D", @Each(depts, "d", ${tpl}))])`;
  for (const [name, tpl] of [['Tag', 'Tag(d, null, "sm", "info")'], ['Button', 'Button(d, @ToAssistant(d))'], ['Stack', 'Stack([Tag(d), TextContent(d)])']] as const) {
    it(`stream: data before table, ${name} in template`, () => {
      const p = before(tpl);
      expect(streamCheck(p, cut(p, 1)).viol).toEqual([]);
      const c = core(p); expect(c.errors()).toEqual([]);
      expect(c.layout(400).nodes.filter((n) => ['Tag', 'Button'].includes(n.primitive)).length).toBeGreaterThanOrEqual(3);
    });
  }
  it('support-dashboard: char-by-char stream at 720, ghosts on/off, stub and blueprint', () => {
    const p = stream('support-dashboard');
    for (const ghosts of [true, false]) for (const kit of [undefined, blueprint]) {
      const afterPush = kit && ((c: { setKit(k: Kit): void }) => { c.setKit(kit); });
      expect(streamCheck(p, cut(p, 1), { width: 720, ghosts, afterPush }).viol, `ghosts ${ghosts} kit ${!!kit}`).toEqual([]);
    }
  }, 120_000);
  const mixed = `rows = [{ok: true, d: "E"}, {ok: false, d: "F"}, {ok: true, d: "G"}]\nroot = Table([Col("D", @Each(rows, "x", x.ok ? Tag(x.d) : "—"))])`;
  it('ternary Tag / "—": each row renders independently and streams cleanly', () => {
    const s = core(mixed).layout(400);
    const cellAt = (r: number) => s.nodes.filter((n) => n.key.includes(`/r${r}/`) && (n.props.label ?? n.props.text) !== '');
    expect(cellAt(0).map((n) => n.props.label ?? n.props.text)).toEqual(['E']);
    expect(cellAt(1).map((n) => n.props.text)).toEqual(['—']);
    expect(cellAt(2).map((n) => n.props.label ?? n.props.text)).toEqual(['G']);
    expect(streamCheck(mixed, cut(mixed, 1)).viol).toEqual([]);
  });
  it('mixed literal ["s1", Tag, "s3"]: rows render in place', () => {
    const s = core(`root = Table([Col("D", ["s1", Tag("F"), "s3"])])`).layout(400);
    const r = (i: number) => s.nodes.filter((n) => n.key.includes(`/r${i}/`) && (n.props.label ?? n.props.text) !== '').map((n) => n.props.label ?? n.props.text);
    expect([r(0), r(1), r(2)]).toEqual([['s1'], ['F'], ['s3']]);
  });
  it('ref to Tag in cell: ghosts on/off, any declaration order, 0 violations', () => {
    const t = 'root = Table([Col("N", ["a","b","c"]), Col("D", [Tag("A"), t1, Tag("C")])])\n';
    for (const p of [`${t}t1 = Tag("B")\n`, `${t}t2 = Tag("Z")\nt1 = Tag("B")\n`, `${t}t1 = Tag("B")\nt2 = Tag("Z")\n`])
      for (const ghosts of [true, false]) expect(streamCheck(p, cut(p, 1), { ghosts, width: 720 }).viol, `${ghosts} ${p.slice(-20)}`).toEqual([]);
  });
  it('ref to composite component in last cell: ghost holds key while component is empty', () => {
    const p = 'root = Table([Col("N", ["a","b","c"]), Col("D", [Tag("A"), Tag("B"), t1])])\nt1 = Stack([Tag("C"), x])\nx = TextContent("q")\n';
    for (const ghosts of [true, false]) expect(streamCheck(p, cut(p, 1), { ghosts, width: 720 }).viol, `${ghosts}`).toEqual([]);
  });
  it('ref to composite component at start and middle (Stack, Card): 0 violations', () => {
    const col = (a: string, b: string, c: string) => `root = Table([Col("N", ["a","b","c"]), Col("D", [${a}, ${b}, ${c}])])\n`;
    const T = (x: string) => `Tag("${x}")`;
    for (const p of [
      `${col(T('A'), 't1', T('C'))}t1 = Stack([Tag("B"), x])\nx = TextContent("q")\n`,
      `${col('t1', T('B'), T('C'))}t1 = Stack([Tag("A"), x])\nx = TextContent("q")\n`,
      `${col(T('A'), 't1', T('C'))}t1 = Card([Tag("B")])\n`,
    ]) for (const ghosts of [true, false]) expect(streamCheck(p, cut(p, 1), { ghosts, width: 720 }).viol, `${ghosts} ${p.slice(-30)}`).toEqual([]);
  });
  it('@Each during streaming emits elements once 2+ exist; literal arrays wait until end()', () => {
    const each = 'root = Table([Col("D", @Each(["x", "y"], "d", Tag(d)))])\n';
    const lit = 'root = Table([Col("D", [Tag("A"), Tag("B")])])\n';
    const tagsAt = (p: string, end: boolean) => { const c = createCore(); c.push(p); if (end) c.end(); return tags(c.layout(400)).length; };
    expect([tagsAt(each, false), tagsAt(lit, false), tagsAt(lit, true)]).toEqual([2, 0, 2]);
  });
  it('plain table: streaming frames with empty array render empty Text cells as before', () => {
    const p = 'root = Table([Col("A", ["x", "y"]), Col("B", tickets.id)])\ntickets = [{id: 1}, {id: 2}]';
    const c = core(p.slice(0, p.indexOf('\ntickets')));
    expect(c.layout(400).nodes.filter((n) => /\/r\d+\//.test(n.key) && n.primitive === 'Text').length).toBeGreaterThanOrEqual(2);
    expect(streamCheck(p, cut(p, 1)).viol).toEqual([]);
  });
});

describe('BarChart height in px', () => {
  const barH = (h: string) => core(`root = BarChart(["a"], [Series("s", [1])], "grouped", "x", "y"${h})`).layout(720).nodes.find((n) => n.primitive === 'Chart')!.rect.h;
  it('height in px clamped to 80..800; omitted defaults to 200', () => {
    expect([barH(', 240'), barH(', 80'), barH(', 10'), barH(', 99999'), barH('')]).toEqual([240, 80, 80, 800, 200]);
  });
  it('support-dashboard @720: scene height stays reasonable', () => {
    expect(core(stream('support-dashboard'), blueprint).layout(720).height).toBeLessThan(1500);
  });

it('@Each: row 0 Tag persists when ternary in row 1 turns the second element into a string', () => {
  // ctx.local retains the @Each column decision: on `{n: 12` only one element remains, preventing Tag r0 from vanishing.
  const p = 'root = Table([Col("N", ["a","b"]), Col("D", @Each(rows, "x", x.n < 5 ? Tag("" + x.n) : "-"))])\nrows = [{n: 1}, {n: 12}]\n';
  for (const ghosts of [true, false]) expect(streamCheck(p, cut(p, 1), { ghosts, width: 720 }).viol.filter((v) => v.includes('/r0/'))).toEqual([]);
});
});
