// openui_rive-0et.52: дети-контейнеры ряда Stack/Card с wrap делят ряд (а не берут минимум по содержимому); листья остаются естественной ширины.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { sceneProblems, type Scene } from '../../src/contracts/index';
import { createCore } from '../../src/index';
import { stubKit } from '../../src/modules/core/layout/index';
import { createMeasure } from '../../src/modules/web/kit';
import { replays } from '../../playground/replays';
import { cut, streamCheck } from './ac4';

const metrics = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../../kits/editorial.metrics.json'), 'utf8'));
const KITS = { stub: undefined, editorial: { tokens: stubKit().tokens, measure: createMeasure(metrics) } } as const;
const heavy = replays.find((r) => r.name === 'charts-heavy')!.chunks.map((c) => c.text).join('');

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
const GAP = 24; // gap "l" = 3 токена × space 8

describe('charts-heavy: карточки ряда с wrap', () => {
  for (const [kn, kit] of Object.entries(KITS)) for (const w of [375, 720, 1280]) {
    it(`${kn} @${w}`, () => {
      const s = open(heavy, w, kit);
      expect(outside(s, w)).toEqual([]);
      for (const [a, b] of ROWS) {
        const [ra, rb] = [rect(s, a), rect(s, b)];
        if (w === 375) {
          expect([ra.w, rb.w]).toEqual([w, w]); // не помещаются рядом: перенос, каждая на всю ширину
          expect(rb.y).toBeGreaterThan(ra.y);
        } else {
          for (const r of [ra, rb]) expect(r.w).toBeGreaterThanOrEqual(0.45 * (w - GAP));
          expect(ra.w + GAP + rb.w).toBeCloseTo(w, 1); // ряд заполнен целиком
          expect(rb.y).toBe(ra.y);
        }
      }
    });
  }

  it('стрим посимвольно @720: ключи и примитивы стабильны', () => {
    expect(streamCheck(heavy, cut(heavy, 1), { width: 720 }).viol).toEqual([]);
  }, 60_000); // ~5700 кадров layout на заглушке кита (streamCheck создаёт своё ядро)

  it('Card(row, wrap): карточки-дети делят ряд Card', () => {
    const s = open('root = Card([Card([TextContent("A")]), Card([TextContent("B")])], "card", "row", "m", "stretch", "start", true)', 720);
    const [a, b] = s.nodes.filter((n) => n.primitive === 'Surface' && n.key !== 'root');
    expect(a!.rect.w).toBeCloseTo((720 - 2 * 16 - 16) / 2, 1);
    expect(b!.rect.y).toBe(a!.rect.y);
  });
});

describe('листья ряда с wrap не растягиваются', () => {
  const kids = ['Tag("alpha")', 'Tag("beta", "green")', 'Button("Go", @ToAssistant("g"))', 'Button("Second action", @ToAssistant("h"))'];
  const alone = (k: string, w: number) => open(`root = Stack([${k}], "row")`, w).nodes.find((n) => n.primitive === 'Tag' || n.primitive === 'Button')!.rect.w;
  for (const w of [375, 1280]) {
    it(`Stack(row, wrap) из Tag и Button @${w}: ширина как вне ряда`, () => {
      const s = open(`root = Stack([${kids.join(', ')}], "row", "s", "start", "start", true)`, w);
      const got = s.nodes.filter((n) => n.primitive === 'Tag' || n.primitive === 'Button');
      expect(got.map((n) => n.rect.w)).toEqual(kids.map((k) => alone(k, w)));
    });
  }
  it('Buttons и Tabs: ярлыки естественной ширины', () => {
    const b = open('root = Buttons([Button("Create new workspace", @ToAssistant("x")), Button("Import", @ToAssistant("y"))])', 1280);
    const t = open('root = Tabs([TabItem("a", "Overview page", [TextContent("x")]), TabItem("b", "Forecasts", [TextContent("y")])])', 1280);
    expect(b.nodes.filter((n) => n.primitive === 'Button').map((n) => n.rect.w)).toEqual(['Create new workspace', 'Import'].map((l) => alone(`Button("${l}", @ToAssistant("x"))`, 1280)));
    expect(t.nodes.filter((n) => n.role === 'tab').every((n) => n.rect.w < 200)).toBe(true);
  });
});
