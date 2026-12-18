import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { sceneProblems, type Kit } from '../../src/contracts/index';
import { createCore } from '../../src/index';
import { stubKit } from '../../src/modules/core/layout/index';
import { createMeasure } from '../../src/modules/web/kit/measure';

const stub = stubKit();
const blueprint: Kit = { tokens: stub.tokens, measure: createMeasure(JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../../kits/blueprint.metrics.json'), 'utf8'))) };
const cards = (n: number) => 'root = ' + 'Card([TextContent("hello world text"), '.repeat(n) + 'TextContent("x")' + '], "card", "column", "s", "center")'.repeat(n);
// two texts per level: previously n=39 @320 produced NaN via float32 height overflow
const cards2 = (n: number) => 'root = ' + 'Card([TextContent("hello world text"), TextContent("second"), '.repeat(n) + 'TextContent("x")' + '], "card", "column", "s", "center")'.repeat(n);

// Deeply nested paddings exhaust width (0 content-box) — shrink-to-fit Yoga heights stay finite and within bounds.
describe('nested centered Cards with padding: finite rects', () => {
  for (const [name, kit] of [['stub', undefined], ['blueprint', blueprint]] as const)
    for (const [prog, make] of [['cards', cards], ['cards2', cards2]] as const)
    for (const n of [10, 39, 45, 60])
      for (const w of [320, 600])
        it(`${name} ${prog} ${n} @${w}`, () => {
          const c = createCore(); if (kit) c.setKit(kit); c.reset(make(n));
          const s = c.layout(w);
          const bad = s.nodes.filter((x) => !Object.values(x.rect).every((v) => Number.isFinite(v)) || x.rect.y + x.rect.h > s.height + 0.5);
          expect(bad.map((x) => x.key)).toEqual([]); // finite and within scene bounds
          expect(sceneProblems(s)).toEqual([]);
        });
});
