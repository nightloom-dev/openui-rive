// Фаззер hot-swap (логика — fuzz-hotswap.ts). Быстрый срез идёт в `npm test`; полный — `FUZZ_N=50000 [FUZZ_SEED=1] npx vitest run tests/web/fuzz-hotswap.test.ts`.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { fixedPrograms, runOnce, totals } from './fuzz-hotswap';

const programs = fixedPrograms();
const REPORT = 'tests/web/fuzz-hotswap-report.json';

/** Сиды с известным нарушением (задача в bd): имя нарушения -> сид. Любое другое нарушение на том же сиде — провал. */
const KNOWN: { seed: number; violation: string; task: string }[] = [];

it('быстрый срез: 80 прогонов, нарушений нет, ввод и смена посреди стрима были', async () => {
  const t = totals();
  const known = new Set(KNOWN.map((k) => k.seed));
  for (let seed = 1; seed <= 80; seed++) if (!known.has(seed)) await runOnce(seed, t, programs);
  expect(t.violations.slice(0, 5)).toEqual([]);
  expect(t.runs).toBeGreaterThanOrEqual(60);
  expect(t.checks).toBeGreaterThanOrEqual(2000);
  expect(t.inputs).toBeGreaterThan(0);
  expect(t.midSwaps).toBeGreaterThan(0);
  expect(t.swaps).toBeGreaterThan(t.runs - 1);
}, 60_000);

for (const k of KNOWN) {
  it.fails(`известное нарушение ${k.task}: сид ${k.seed}, ${k.violation}`, async () => {
    const t = totals();
    await runOnce(k.seed, t, programs);
    expect(t.violations.length).toBeGreaterThan(0);
    expect(t.violations.every((v) => v.startsWith(`${k.violation}:`))).toBe(true);
  });
}

it.skipIf(!process.env.FUZZ_N)('полный прогон: FUZZ_N проверок с FUZZ_SEED', async () => {
  const want = Number(process.env.FUZZ_N) || 50000;
  const t = totals();
  for (let seed = Number(process.env.FUZZ_SEED) || 1000; t.checks < want; seed++) await runOnce(seed, t, programs);
  const row = { checks: t.checks, runs: t.runs, swaps: t.swaps, inputs: t.inputs, violations: t.violations.length, date: new Date().toISOString() };
  const old = existsSync(REPORT) ? (JSON.parse(readFileSync(REPORT, 'utf8')) as unknown[]) : [];
  writeFileSync(REPORT, `${JSON.stringify([...old, row], null, 2)}\n`);
  expect(t.violations.slice(0, 5)).toEqual([]);
}, 600_000);
