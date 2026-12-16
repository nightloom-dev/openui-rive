// L1-раннер conformance (SPEC §2.4, §8.1): обход tests/conformance/fixtures/1.0/<область>/<кейс>.
// Образец — thesysdev/openui packages/lang-core/src/__tests__/conformance.test.ts (MIT), коммит 760f25f.
// Отчёт tests/conformance/report.json пишется только при REPORT (npm run conformance).
import fs from 'node:fs';
import path from 'node:path';
import { parseStructuredRules, validate } from '@openuidev/lang-core';
import { afterAll, describe, expect, it } from 'vitest';
import type { LibrarySpec } from '../../src/modules/core/runtime';
import { createHarness } from './canonical';

const FIXTURES = path.join(__dirname, 'fixtures/1.0');
const REPORT = path.join(__dirname, 'report.json');
// Кейсы, где наш Runtime расходится с эталоном: id кейса -> id бага в bd. Виден в отчёте как failed.
const KNOWN_FAILURES: Record<string, string> = {};

const dirs = (...p: string[]) =>
  fs.readdirSync(path.join(FIXTURES, ...p), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
const spec = JSON.parse(fs.readFileSync(path.join(FIXTURES, 'library.json'), 'utf8')) as LibrarySpec;
const { check } = createHarness(spec);

function runValidation(raw: string): string[] {
  const { cases } = JSON.parse(raw) as { cases: { rules: unknown; value: unknown; valid: boolean }[] };
  return cases.flatMap(({ rules, value, valid }, i) => {
    const error = validate(value, parseStructuredRules(rules as never));
    return (error === undefined) === valid ? [] : [`case ${i} ${JSON.stringify(rules)} ${JSON.stringify(value)}: got ${JSON.stringify(error)}`];
  });
}

function runCase(id: string): string[] {
  const read = (f: string) => {
    const p = path.join(FIXTURES, id, f);
    return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : undefined;
  };
  const validation = read('validation.json');
  if (validation) return runValidation(validation);
  const chunks = read('chunks.json');
  return check(id, { input: read('input.oui'), patch: read('patch.oui'), chunks: chunks && JSON.parse(chunks) }, JSON.parse(read('expected.json')!));
}

const hasL1 = (id: string) => ['input.oui', 'chunks.json', 'validation.json'].some((f) => fs.existsSync(path.join(FIXTURES, id, f)));
const all = dirs().flatMap((area) => dirs(area).map((name) => `${area}/${name}`));
const cases = all.filter(hasL1);
const skipped = all.filter((id) => !hasL1(id)); // только interactions.json (L2)
const l2 = all.filter((id) => fs.existsSync(path.join(FIXTURES, id, 'interactions.json')));
const failed = new Set<string>();

describe('OpenUI conformance L1', () => {
  it.each(cases)('%s', (id) => {
    const diffs = KNOWN_FAILURES[id] ? [`known failure ${KNOWN_FAILURES[id]}`] : runCase(id);
    if (diffs.length) failed.add(id);
    if (diffs.length) expect.fail(`${id}\n  ${diffs.join('\n  ')}`);
  });

  afterAll(() => {
    if (!process.env.REPORT) return;
    const areas: Record<string, { passed: number; total: number }> = {};
    for (const id of cases) {
      const a = (areas[id.split('/')[0]!] ??= { passed: 0, total: 0 });
      a.total++;
      if (!failed.has(id)) a.passed++;
    }
    const sorted = Object.fromEntries(Object.entries(areas).sort(([a], [b]) => a.localeCompare(b)));
    const report = {
      areas: sorted,
      failed: [...failed].sort(),
      l2WithInteractions: l2.length,
      passed: cases.length - failed.size,
      skipped,
      total: cases.length,
    };
    fs.writeFileSync(REPORT, JSON.stringify(report, null, 2) + '\n');
  });
});
