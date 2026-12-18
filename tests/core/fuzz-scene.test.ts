import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { fuzz, fuzzOne, emptyStats, repro, rng } from './fuzz-scene';

// Fast slice: fixed seeds. Full run: `npm run fuzz` (FUZZ_N checks, FUZZ_SEED starting seed) writes tests/core/fuzz-report.json.
const full = process.env.FUZZ_N !== undefined;
const N = Number(process.env.FUZZ_N ?? 600), SEED = Number(process.env.FUZZ_SEED ?? 1000), MIN_PROGRAMS = full ? 1000 : 50, MIN_INPUTS = full ? N / 500 : 20;
vi.setConfig({ testTimeout: full ? 3_600_000 : 60_000 });

/** Known violations: pattern + seeds (found in full run from seed 1000) + tracking id. Only the described kind on these seeds is allowed; any other violation fails. */
const KNOWN = [
  { id: 'ghost-key-order', kind: /^seed \d+ ghosts:true (\(with input\) )?key order changed/,
    seeds: [1211, 1254, 1282, 1474, 1486, 1534, 1565, 1715, 1784, 1814, 1866, 1875, 1878, 1897, 1926, 1998] },
];
const known = (v: string) => { const seed = Number(/^seed (\d+) /.exec(v)?.[1]); return KNOWN.some((k) => k.seeds.includes(seed) && k.kind.test(v)); };

describe('Core scene fuzzer', () => {
  // A reference ghost whose element is already in an inactive tab persists until rendered (regression for disappearing without content)
  it.each([1309, 1333])('seed %i: ghost does not disappear without content', (seed) => {
    const { p, chunks } = repro(seed), st = emptyStats();
    fuzzOne(p, chunks, true, rng(seed ^ 0x9e3779b9), st, `seed ${seed}`);
    expect(st.violations.filter((v) => v.includes('disappeared without content'))).toEqual([]);
  });

  // Duplicate reference ghosts (1010) and Form fields/buttons order on dropped calls (1062, 1417, 1475, 1491, 1796, 1817, 1834) preserve key order
  it.each([1010, 1062, 1417, 1475, 1491, 1796, 1817, 1834])('seed %i: ghost key order stays stable', (seed) => {
    const { p, chunks } = repro(seed), st = emptyStats();
    fuzzOne(p, chunks, true, rng(seed ^ 0x9e3779b9), st, `seed ${seed}`);
    expect(st.violations.filter((v) => v.includes('key order'))).toEqual([]);
  });

  it(full ? `full run: ${N} checks, seed ${SEED}` : `fast slice: >= ${N} checks and >= ${MIN_PROGRAMS} programs, seed ${SEED}`, () => {
    const t = Date.now();
    const res = fuzz(N, SEED, MIN_PROGRAMS);
    const viol = full ? res.violations : res.violations.filter((v) => !known(v)); // full run reports everything
    const sec = (Date.now() - t) / 1000;
    if (full) {
      fs.writeFileSync(path.resolve(import.meta.dirname, 'fuzz-report.json'), JSON.stringify({ checks: res.checks, programs: res.programs, inputs: res.inputs, patches: res.patches, seconds: sec, seeds: res.seeds, violations: res.violations, date: new Date().toISOString() }, null, 2) + '\n');
    }
    expect(res.checks).toBeGreaterThanOrEqual(N);
    expect(res.programs).toBeGreaterThanOrEqual(MIN_PROGRAMS);
    expect(res.inputs, 'mid-stream inputs').toBeGreaterThanOrEqual(MIN_INPUTS);
    expect(res.patches, 'patches that modified the scene').toBeGreaterThan(0);
    expect(viol).toEqual([]);
  });
  for (const k of KNOWN) {
    const seed = k.seeds[0]!;
    const run = () => { const { p, chunks } = repro(seed), st = emptyStats(); for (const g of [true, false]) fuzzOne(p, chunks, g, rng(seed ^ 0x9e3779b9), st, `seed ${seed}`); return st.violations; };
    it(`seed ${seed} (${k.id}): produces only the known violation kind`, () => {
      const v = run();
      expect(v.length).toBeGreaterThan(0);
      expect(v.filter((x) => !k.kind.test(x))).toEqual([]);
    });
    it.fails(`seed ${seed} (${k.id}): once fixed, produces no violations`, () => { expect(run()).toEqual([]); });
  }
});
