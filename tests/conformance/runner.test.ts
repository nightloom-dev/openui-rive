// L1-раннер conformance (SPEC §2.4, §8.1): обход tests/conformance/fixtures/1.0/<область>/<кейс>.
// Образец — thesysdev/openui packages/lang-core/src/__tests__/conformance.test.ts (MIT), коммит 760f25f.
// Отчёт tests/conformance/report.json пишется только при REPORT (npm run conformance).
import fs from 'node:fs';
import path from 'node:path';
import { parseStructuredRules, validate } from '@openuidev/lang-core';
import { afterAll, describe, expect, it } from 'vitest';
import type { LibrarySpec } from '../../src/modules/core/runtime';
import { createHarness } from './canonical';
import { buildReport, discover } from './discover';

// OPENUI_FIXTURES — другая копия фикстур (как в эталоне; для проверки раннера на копии).
const FIXTURES = path.resolve(process.env.OPENUI_FIXTURES ?? path.join(__dirname, 'fixtures/1.0'));
const REPORT = path.join(__dirname, 'report.json');
// Кейсы, где наш Runtime расходится с эталоном: id кейса -> id бага в bd. Виден в отчёте как failed.
const KNOWN_FAILURES: Record<string, string> = {};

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

const found = discover(FIXTURES);
const passed = new Set<string>();
const ran = new Set<string>();

describe('OpenUI conformance L1', () => {
  it.each(found.cases)('%s', (id) => {
    ran.add(id);
    let diffs: string[];
    try {
      diffs = runCase(id);
    } catch (e) {
      diffs = [`exception: ${e instanceof Error ? e.message : String(e)}`];
    }
    const bug = KNOWN_FAILURES[id];
    if (bug) {
      // Известный сбой: в отчёте failed при зелёном прогоне; начал проходить — красный.
      if (!diffs.length) expect.fail(`${id} проходит: убери из KNOWN_FAILURES (${bug})`);
      return;
    }
    if (diffs.length) expect.fail(`${id}\n  ${diffs.join('\n  ')}`);
    passed.add(id);
  });

  afterAll(() => {
    if (!process.env.REPORT) return;
    // Частичный прогон (-t, фильтр) не должен перезаписать отчёт ложным итогом.
    if (ran.size < found.cases.length) throw new Error(`REPORT: запущено ${ran.size} из ${found.cases.length} кейсов, report.json не тронут`);
    fs.writeFileSync(REPORT, JSON.stringify(buildReport(found, passed, KNOWN_FAILURES), null, 2) + '\n');
  });
});
