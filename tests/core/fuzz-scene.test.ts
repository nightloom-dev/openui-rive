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
  { id: 'openui_rive-b49.9', kind: /^seed \d+ ghosts:true (\(с вводом\) )?порядок ключей изменился/,
    seeds: [1010, 1014, 1028, 1038, 1058, 1067, 1068, 1098, 1122, 1125, 1157, 1189, 1195, 1211, 1226, 1233, 1254, 1268, 1278, 1282, 1287, 1305, 1318, 1381, 1395, 1410, 1412, 1417, 1427, 1435, 1439, 1460, 1467, 1474, 1475, 1480, 1486, 1491, 1500, 1509, 1519, 1523, 1534, 1535, 1565, 1654, 1655, 1658, 1663, 1715, 1726, 1784, 1796, 1813, 1814, 1817, 1818, 1834, 1840, 1866, 1872, 1875, 1878, 1896, 1897, 1909, 1916, 1918, 1926, 1943, 1945, 1949, 1952, 1987, 1993, 1998] },
];
const known = (v: string) => { const seed = Number(/^seed (\d+) /.exec(v)?.[1]); return KNOWN.some((k) => k.seeds.includes(seed) && k.kind.test(v)); };

describe('фаззер сцены Core', () => {
  // b49.86: призрак ссылки, чей элемент уже в дереве, но в неактивной вкладке, держится до отрисовки (раньше исчезал без содержимого)
  it.each([1309, 1333])('сид %i: призрак не исчезает без содержимого', (seed) => {
    const { p, chunks } = repro(seed), st = emptyStats();
    fuzzOne(p, chunks, true, rng(seed ^ 0x9e3779b9), st, `seed ${seed}`);
    expect(st.violations.filter((v) => v.includes('исчез без содержимого'))).toEqual([]);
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
