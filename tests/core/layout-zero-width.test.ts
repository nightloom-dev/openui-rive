// Row where long text consumes available width beside a centered Stack with Card: Stack must not collapse to width 0 and push descendants below scene height.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { sceneProblems, type Kit } from '../../src/contracts/index';
import { createCore } from '../../src/index';
import { stubKit } from '../../src/modules/core/layout/index';
import { createMeasure } from '../../src/modules/web/kit/measure';

const stub = stubKit();
const blueprint: Kit = { tokens: stub.tokens, measure: createMeasure(JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../../kits/blueprint.metrics.json'), 'utf8'))) };
const long = 'TextContent("' + 'word '.repeat(200) + '")';
const link = (n: number): string => n === 0 ? 'TextContent("end")' : `Stack([${long}, Stack([Card([TextContent("t${n}"), ${link(n - 1)}], "card", "column", "s", "center")], "column", "s", "center")], "row")`;

describe('zero-width container in a row: all nodes stay within scene height', () => {
  for (const [name, kit] of [['stub', stub], ['blueprint', blueprint]] as const)
    for (const n of [8, 20])
      for (const w of [320, 600])
        it(`${name} links${n} @${w}`, () => {
          const c = createCore(); c.setKit(kit); c.reset(`root = ${link(n)}`);
          const s = c.layout(w);
          expect(sceneProblems(s)).toEqual([]);
          expect(s.nodes.filter((x) => !(x.rect.y + x.rect.h <= s.height + 0.5)).map((x) => x.key)).toEqual([]);
        });
});

// Padded hug Card inside a row: minW 1 (8 px) would defeat 2*pad+1 and produce a 0 content-box
const deep = (n: number): string => 'Card([TextContent("hello world text"), '.repeat(n) + 'TextContent("x")' + '], "card", "column", "s", "center")'.repeat(n);
describe('row: long text + deep centered Card', () => {
  for (const [name, kit] of [['stub', stub], ['blueprint', blueprint]] as const)
    for (const n of [20, 40])
      for (const w of [240, 320, 600])
        it(`${name} ${n} @${w}`, () => {
          const c = createCore(); c.setKit(kit); c.reset(`root = Stack([${long}, ${deep(n)}], "row")`);
          const s = c.layout(w);
          expect(s.nodes.filter((x) => !(x.rect.y + x.rect.h <= s.height + 0.5)).map((x) => x.key)).toEqual([]);
        });
});

// EMEA/APAC dashboard with 14 nested rows at 600 — text nodes keep non-zero width and stay within scene height
const DASH = `root = Stack([title, kpis])
title = TextContent("Ops dashboard", "large-heavy")
kpis = Stack([emea, apac], "row")
emea = Card([CardHeader("EMEA", "Q4 2026"), emeaRow])
apac = Card([CardHeader("APAC", "Q4 2026"), TextContent("No data yet")])
emeaRow = Stack([sales, ops], "row")
ops = Stack([TextContent("Operations"), TextContent("All systems normal")])
sales = Stack([TextContent("Sales"), salesRow])
salesRow = Stack([rev, churn], "row")
churn = Stack([TextContent("Churn"), TextContent("2.1%")])
rev = Stack([TextContent("Revenue"), revRow])
revRow = Stack([TextContent("$1.2M"), plan], "row")
plan = Stack([TextContent("vs plan"), planRow])
planRow = Stack([Tag("up"), weeks], "row")
weeks = Stack([TextContent("Weekly"), weekRow])
weekRow = Stack([TextContent("wk1 +1%"), TextContent("wk2 +3%"), TextContent("wk3 -1%")], "row")
`;
// same dashboard nested deeper: 8 additional rows under weeks
const DEEP = DASH.replace('weekRow = Stack([TextContent("wk1 +1%"), TextContent("wk2 +3%"), TextContent("wk3 -1%")], "row")',
  'weekRow = Stack([TextContent("wk1 +1%"), d0], "row")\n' + Array.from({ length: 8 }, (_, i) => `d${i} = Stack([TextContent("lvl ${i}"), Stack([TextContent("a${i}"), ${i < 7 ? `d${i + 1}` : 'TextContent("end")'}], "row")])`).join('\n'));
describe('dashboard with 14 nested rows', () => {
  for (const [name, kit] of [['stub', stub], ['blueprint', blueprint]] as const)
    for (const w of [320, 600])
      it(`${name} @${w}`, () => {
        const c = createCore(); c.setKit(kit); c.reset(DEEP);
        const s = c.layout(w);
        expect(sceneProblems(s)).toEqual([]);
        expect(s.nodes.filter((n) => (n.primitive === 'Text' || n.primitive === 'Tag') && n.rect.w < 0.5).map((n) => n.key)).toEqual([]);
        expect(s.nodes.filter((n) => !(n.rect.y + n.rect.h <= s.height + 0.5)).map((n) => n.key)).toEqual([]);
      });
});
