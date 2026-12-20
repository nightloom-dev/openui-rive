// Hot-swap fuzzer (implementation in fuzz-hotswap.ts). The fast slice runs under `npm test`;
// full run: `FUZZ_N=50000 [FUZZ_SEED=1000] npx vitest run tests/web/fuzz-hotswap.test.ts`.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { fixedPrograms, runOnce, totals } from './fuzz-hotswap';

const programs = fixedPrograms();
const REPORT = 'tests/web/fuzz-hotswap-report.json';

it('fast slice: 80 runs, zero violations, exercises input and mid-stream kit swaps', async () => {
  const t = totals();
  for (let seed = 1; seed <= 80; seed++) await runOnce(seed, t, programs);
  expect(t.violations.slice(0, 5)).toEqual([]);
  expect(t.runs).toBeGreaterThanOrEqual(60);
  expect(t.checks).toBeGreaterThanOrEqual(2000);
  expect(t.inputs).toBeGreaterThan(0);
  expect(t.midSwaps).toBeGreaterThan(0);
  expect(t.swaps).toBeGreaterThan(t.runs - 1);
}, 60_000);

it.skipIf(!process.env.FUZZ_N)('full run: FUZZ_N checks starting from FUZZ_SEED', async () => {
  const want = Number(process.env.FUZZ_N) || 50000;
  const t = totals();
  const seed0 = Number(process.env.FUZZ_SEED) || 1000;
  for (let seed = seed0; t.checks < want; seed++) await runOnce(seed, t, programs);
  const row = { seed: seed0, checks: t.checks, runs: t.runs, swaps: t.swaps, inputs: t.inputs, violations: t.violations.length, date: new Date().toISOString() };
  const old = existsSync(REPORT) ? (JSON.parse(readFileSync(REPORT, 'utf8')) as unknown[]) : [];
  writeFileSync(REPORT, `${JSON.stringify([...old, row], null, 2)}\n`);
  expect(t.violations.slice(0, 5)).toEqual([]);
}, 600_000);
