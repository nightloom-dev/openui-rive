// openui_rive-0et.42: Select в ряду без wrap получает ширину по подписи (максимум измеренных значения, пунктов и placeholder) + поля артборда; ряды с wrap делит 0et.52.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { sceneProblems, type Scene } from '../../src/contracts/index';
import { createCore } from '../../src/index';
import { createMeasure } from '../../src/modules/web/kit';
import { cut, streamCheck } from './ac4';

const root = path.resolve(import.meta.dirname, '../..');
// space и focus.gap китов (kits/kitgen/themes.ts, editorial.ts): поле артборда с каждой стороны = space + gap, плюс шеврон 12 px
const KITS = { editorial: [8, 3], arcade: [8, 3], blueprint: [10, 4], hud: [6, 2] } as const;
const kitOf = (name: keyof typeof KITS) => ({
  tokens: { space: KITS[name][0], radius: 4, textScale: 1, springStiffness: 100, springDamping: 20, enterStagger: 30 },
  measure: createMeasure(JSON.parse(fs.readFileSync(path.join(root, `kits/${name}.metrics.json`), 'utf8'))),
});
const chrome = (name: keyof typeof KITS) => 2 * (KITS[name][0] + KITS[name][1]) + 12;
const LABELS = ['Base', 'Conservative', 'Aggressive', 'Choose scenario'];
// the layout guard keeps the frozen Sonnet program (Select in a row with two sliders); the new Opus recording is streamed below
const q4Row = fs.readFileSync(path.join(root, 'tests/core/fixtures/q4-revenue-sonnet.oui'), 'utf8');
const q4 = fs.readFileSync(path.join(root, 'playground/streams/q4-revenue.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l).chunk as string);

const ITEMS = 'SelectItem("conservative", "Conservative"), SelectItem("base", "Base"), SelectItem("aggressive", "Aggressive")';
const row = `root = Stack([Stack([TextContent("Price", "small-heavy"), Slider("price", "discrete", -10, 20, 1, [0], null, null, $price)], "column", "s"), Stack([TextContent("Growth", "small-heavy"), Slider("growth", "discrete", 0, 25, 1, [5], null, null, $growth)], "column", "s"), Stack([TextContent("Scenario", "small-heavy"), Select("scenario", [${ITEMS}], "Choose scenario", null, $scenario)], "column", "s")], "row", "l")`;

const outside = (s: Scene, w: number) => [...sceneProblems(s), ...s.nodes.flatMap((n) => n.primitive && (n.rect.x < -0.5 || n.rect.x + n.rect.w > w + 0.5 || n.rect.w <= 0 ? [`${n.key} @${w}`] : []))];
const select = (s: Scene) => s.nodes.find((n) => n.primitive === 'Select')!;
const open = (program: string, kit: keyof typeof KITS) => { const c = createCore(); c.setKit(kitOf(kit)); c.reset(program); return c; };

describe('Select: ширина по подписи', () => {
  for (const kit of Object.keys(KITS) as (keyof typeof KITS)[]) {
    const need = Math.max(...LABELS.map((t) => kitOf(kit).measure('Select', t, Infinity).w)) + chrome(kit);
    for (const w of [375, 720, 1280]) {
      it(`${kit} @${w}: ряд с двумя Slider — подпись не рвётся, сцена в пределах`, () => {
        const c = open(row, kit);
        expect(c.errors()).toEqual([]);
        const s = c.layout(w);
        expect(select(s).rect.w).toBeGreaterThanOrEqual(need + 1);
        expect(outside(s, w)).toEqual([]);
      });
      it(`${kit} @${w}: выбор длинного пункта не меняет ширину и не рвёт подпись`, () => {
        const c = open(row, kit);
        const before = select(c.layout(w)).rect.w;
        c.dispatch({ type: 'click', key: select(c.layout(w)).key });
        c.dispatch({ type: 'click', key: c.layout(w).nodes.find((n) => n.label === 'Conservative')!.key });
        const s = c.layout(w);
        expect(select(s).props.label).toBe('Conservative');
        expect(select(s).rect.w).toBe(before);
        expect(select(s).rect.w).toBeGreaterThanOrEqual(need + 1);
        expect(outside(s, w)).toEqual([]);
      });
    }
  }

  it('q4-revenue: Select реплея не уже подписи, ряд на 375+ в пределах сцены', () => {
    for (const kit of Object.keys(KITS) as (keyof typeof KITS)[]) for (const w of [375, 720, 1280]) {
      const c = open(q4Row, kit);
      const s = c.layout(w);
      expect(select(s).rect.w, `${kit} @${w}`).toBeGreaterThanOrEqual(Math.max(...LABELS.map((t) => kitOf(kit).measure('Select', t, Infinity).w)) + chrome(kit) + 1);
      expect(outside(s, w), `${kit} @${w}`).toEqual([]);
    }
  });

  it('в колонке Select растягивается на всю ширину, как раньше', () => {
    const c = createCore();
    c.reset(`root = Stack([Select("s", [${ITEMS}], "Choose")])`);
    const s = c.layout(400);
    expect(select(s).rect.w).toBe(400);
  });

  it('Select без пунктов и подписи не падает: нет измерительных детей, ширина колонки', () => {
    const c = createCore();
    c.reset('root = Stack([Select("s", [])])');
    expect(c.errors()).toEqual([]);
    expect(select(c.layout(300)).rect.w).toBe(300);
    expect(c.layout(300).nodes.map((n) => n.key).filter((k) => /\/w\d/.test(k))).toEqual([]);
  });

  for (const kit of Object.keys(KITS) as (keyof typeof KITS)[]) {
    it(`${kit}: короткий placeholder, длинные пункты — ширина не зависит от выбора и вмещает каждую подпись`, () => {
      const items = 'SelectItem("w", "Wombat"), SelectItem("l", "Lillies"), SelectItem("b", "Base"), SelectItem("c", "Conservative"), SelectItem("n", "iiiiiiiiiiiiiiiiiiii"), SelectItem("m", "WWWWWWWWW")';
      const c = open(`$scenario = "b"\nroot = Stack([Stack([TextContent("Scenario"), Select("scenario", [${items}], "Pick", null, $scenario)], "column", "s"), Stack([TextContent("x")], "column")], "row", "l")`, kit);
      const m = kitOf(kit).measure;
      const s0 = select(c.layout(720));
      expect(s0.props.label).toBe('Base');
      for (const t of ['Wombat', 'Lillies', 'Conservative', 'Pick', 'WWWWWWWWW']) expect(s0.rect.w, t).toBeGreaterThanOrEqual(m('Select', t, Infinity).w + chrome(kit) + 1);
      c.dispatch({ type: 'click', key: s0.key });
      c.dispatch({ type: 'click', key: c.layout(720).nodes.find((n) => n.label === 'Conservative')!.key });
      const s1 = select(c.layout(720));
      expect(s1.props.label).toBe('Conservative');
      expect(s1.rect.w).toBe(s0.rect.w);
    });
  }

  it('посимвольный стрим q4-revenue: AC-4 без нарушений', () => {
    const program = q4.join('');
    for (const ghosts of [true, false]) {
    const r = streamCheck(program, cut(program, 1), { width: 375, ghosts });
    expect(r.viol, `ghosts ${ghosts}`).toEqual([]);
    }
  }, 120_000);
});
