import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { sceneProblems, type Kit } from '../../src/contracts/index';
import { createCore } from '../../src/index';
import { stubKit } from '../../src/modules/core/layout/index';
import { createMeasure } from '../../src/modules/web/kit/measure';

const stub = stubKit();
const editorial: Kit = { tokens: stub.tokens, measure: createMeasure(JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../../kits/editorial.metrics.json'), 'utf8'))) };
const cards = (n: number) => 'root = ' + 'Card([TextContent("hello world text"), '.repeat(n) + 'TextContent("x")' + '], "card", "column", "s", "center")'.repeat(n);
// два текста на уровень: на main n=39 @320 даёт NaN (переполнение float32 той же лавины высот)
const cards2 = (n: number) => 'root = ' + 'Card([TextContent("hello world text"), TextContent("second"), '.repeat(n) + 'TextContent("x")' + '], "card", "column", "s", "center")'.repeat(n);

// 0et.73: падинги глубокой вложенности съедают ширину (content-box 0) — Yoga в shrink-to-fit давал высоты до 1e38; rect конечны и в разумных пределах.
describe('вложенные центрированные Card с padding: rect конечны', () => {
  for (const [name, kit] of [['stub', undefined], ['editorial', editorial]] as const)
    for (const [prog, make] of [['cards', cards], ['cards2', cards2]] as const)
    for (const n of [10, 39, 45, 60])
      for (const w of [320, 600])
        it(`${name} ${prog} ${n} @${w}`, () => {
          const c = createCore(); if (kit) c.setKit(kit); c.reset(make(n));
          const s = c.layout(w);
          const bad = s.nodes.filter((x) => !Object.values(x.rect).every((v) => Number.isFinite(v)) || x.rect.y + x.rect.h > s.height + 0.5);
          expect(bad.map((x) => x.key)).toEqual([]); // конечны и внутри сцены (на main уже n=10 @320 — узел 2e5 px в сцене 781 px)
          expect(sceneProblems(s)).toEqual([]);
        });
});
