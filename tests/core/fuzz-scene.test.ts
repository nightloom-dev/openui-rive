import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { fuzz, fuzzOne, emptyStats, repro, rng } from './fuzz-scene';

// Быстрый срез: фиксированные сиды. Полный прогон: `npm run fuzz` (FUZZ_N проверок, FUZZ_SEED — первый сид) пишет tests/core/fuzz-report.json.
const full = process.env.FUZZ_N !== undefined;
const N = Number(process.env.FUZZ_N ?? 600), SEED = Number(process.env.FUZZ_SEED ?? 1000), MIN_PROGRAMS = full ? 1000 : 50, MIN_INPUTS = full ? N / 500 : 20;
vi.setConfig({ testTimeout: full ? 3_600_000 : 60_000 });

/** Известные нарушения: вид + сиды (найдены полным прогоном с сида 1000) + id задачи bd. Прощается только описанный вид на этих сидах; любое другое нарушение — провал. */
const KNOWN = [
  { id: 'openui_rive-b49.100', kind: /^seed \d+ ghosts:true (\(с вводом\) )?порядок ключей изменился/,
    seeds: [1211, 1254, 1282, 1474, 1486, 1534, 1565, 1715, 1784, 1814, 1866, 1875, 1878, 1897, 1926, 1998] },
];
const known = (v: string) => { const seed = Number(/^seed (\d+) /.exec(v)?.[1]); return KNOWN.some((k) => k.seeds.includes(seed) && k.kind.test(v)); };

describe('фаззер сцены Core', () => {
  // b49.86: призрак ссылки, чей элемент уже в дереве, но в неактивной вкладке, держится до отрисовки (раньше исчезал без содержимого)
  it.each([1309, 1333])('сид %i: призрак не исчезает без содержимого', (seed) => {
    const { p, chunks } = repro(seed), st = emptyStats();
    fuzzOne(p, chunks, true, rng(seed ^ 0x9e3779b9), st, `seed ${seed}`);
    expect(st.violations.filter((v) => v.includes('исчез без содержимого'))).toEqual([]);
  });

  // b49.100: дубль призрака ссылки (1010) и порядок полей/кнопок Form у выброшенного вызова (1062, 1417, 1475, 1491, 1796, 1817, 1834) держат порядок ключей
  it.each([1010, 1062, 1417, 1475, 1491, 1796, 1817, 1834])('сид %i: порядок ключей призраков не меняется', (seed) => {
    const { p, chunks } = repro(seed), st = emptyStats();
    fuzzOne(p, chunks, true, rng(seed ^ 0x9e3779b9), st, `seed ${seed}`);
    expect(st.violations.filter((v) => v.includes('порядок ключей'))).toEqual([]);
  });

  it(full ? `полный прогон: ${N} проверок, сид ${SEED}` : `быстрый срез: >= ${N} проверок и >= ${MIN_PROGRAMS} программ, сид ${SEED}`, () => {
    const t = Date.now();
    const res = fuzz(N, SEED, MIN_PROGRAMS);
    const viol = full ? res.violations : res.violations.filter((v) => !known(v)); // полный прогон ничего не прячет
    const sec = (Date.now() - t) / 1000;
    if (full) {
      fs.writeFileSync(path.resolve(import.meta.dirname, 'fuzz-report.json'), JSON.stringify({ checks: res.checks, programs: res.programs, inputs: res.inputs, patches: res.patches, seconds: sec, seeds: res.seeds, violations: res.violations, date: new Date().toISOString() }, null, 2) + '\n');
    }
    expect(res.checks).toBeGreaterThanOrEqual(N);
    expect(res.programs).toBeGreaterThanOrEqual(MIN_PROGRAMS);
    expect(res.inputs, 'вводов посреди стрима').toBeGreaterThanOrEqual(MIN_INPUTS);
    expect(res.patches, 'патчей, изменивших сцену').toBeGreaterThan(0);
    expect(viol).toEqual([]);
  });
  for (const k of KNOWN) {
    const seed = k.seeds[0]!;
    const run = () => { const { p, chunks } = repro(seed), st = emptyStats(); for (const g of [true, false]) fuzzOne(p, chunks, g, rng(seed ^ 0x9e3779b9), st, `seed ${seed}`); return st.violations; };
    it(`сид ${seed} (${k.id}): нарушение есть и оно только известного вида`, () => {
      const v = run();
      expect(v.length).toBeGreaterThan(0);
      expect(v.filter((x) => !k.kind.test(x))).toEqual([]);
    });
    it.fails(`сид ${seed} (${k.id}): когда задача закрыта, нарушения нет`, () => { expect(run()).toEqual([]); });
  }
});
