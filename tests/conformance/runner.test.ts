// L1-раннер conformance (SPEC §2.4, §8.1): обход tests/conformance/fixtures/1.0/<область>/<кейс>.
// Образец — thesysdev/openui packages/lang-core/src/__tests__/conformance.test.ts (MIT), коммит 760f25f.
// Отчёт tests/conformance/report.json пишется только при REPORT (npm run conformance).
import fs from 'node:fs';
import path from 'node:path';
import { parseStructuredRules, validate } from '@openuidev/lang-core';
import { afterAll, describe, expect, it } from 'vitest';
import type { LibrarySpec } from '../../src/contracts';
import { createRuntime } from '../../src/modules/core/runtime';
import { createHarness, FUNCTIONS } from './canonical';
import { bugOf, buildReport, canWriteReport, discover, idChanges, isRed, judge, structureProblems } from './discover';
import { writeReport } from './report';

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
  it('структура фикстур', () => {
    const problems = structureProblems(found, KNOWN_FAILURES);
    if (problems.length) expect.fail(problems.join('\n'));
  });

  it.each(found.cases)('%s', (id) => {
    ran.add(id);
    const { verdict: v, message } = judge(id, () => runCase(id), KNOWN_FAILURES[id], passed); // known: зелёный прогон, в отчёте failed
    if (isRed(v)) expect.fail(message);
  });

  afterAll(() => {
    // Отчёт репо пишется только для собственных фикстур, при зелёной структуре и полном прогоне (падения кейсов пишутся честно: failed).
    const o = { report: process.env.REPORT, fixtures: process.env.OPENUI_FIXTURES, problems: structureProblems(found, KNOWN_FAILURES), found: found.cases.length, ran: ran.size };
    if (canWriteReport(o)) writeReport(REPORT, buildReport(found, passed, KNOWN_FAILURES));
    // Частичный прогон (-t, фильтр) не должен перезаписать отчёт ложным итогом.
    else if (o.report && !o.fixtures && o.ran < o.found) throw new Error(`REPORT: запущено ${o.ran} из ${o.found} кейсов, report.json не тронут`);
  });
});

// Сверх эталона (итог L1 не меняют): посимвольный стрим всех input.oui и стабильность componentId по префиксам.
// Известные расхождения этих проверок: id кейса -> id бага в bd.
const STREAM_KNOWN: Record<string, string> = {};
const read = (id: string, f: string) => {
  const p = path.join(FIXTURES, id, f);
  return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : undefined;
};
const prefixes = (chunks: string[]) => chunks.map((_, i) => chunks.slice(0, i + 1).join(''));
function treesOf(texts: string[]) {
  const rt = createRuntime({ spec, functions: FUNCTIONS, onAction: () => {} });
  try {
    return texts.map((t, i) => rt.draw(t, i < texts.length - 1).root);
  } finally {
    rt.dispose();
  }
}
const withChunks = found.cases.filter((id) => read(id, 'chunks.json'));
// ponytail: посимвольно, пока весь набор укладывается в ~2 с; дальше шаг по 7 символов.
const withInput = found.cases.filter((id) => read(id, 'input.oui') !== undefined && read(id, 'patch.oui') === undefined && !read(id, 'validation.json'));
const chars = (s: string) => [...s];

describe('OpenUI conformance L1: стрим сверх эталона', () => {
  it.each(withInput)('посимвольный стрим = эталон: %s', (id) => {
    const diffs = check(id, { chunks: chars(read(id, 'input.oui')!) }, JSON.parse(read(id, 'expected.json')!));
    const { verdict: v, message } = judge(id, () => diffs, bugOf(id, STREAM_KNOWN, KNOWN_FAILURES), new Set());
    if (isRed(v)) expect.fail(message);
  });

  it.each([...withChunks.map((id) => [id, prefixes(JSON.parse(read(id, 'chunks.json')!))] as const), ...withInput.map((id) => [id, prefixes(chars(read(id, 'input.oui')!))] as const)])(
    'componentId стабильны между префиксами: %s',
    (id, texts) => {
      const { verdict: v, message } = judge(id, () => idChanges(treesOf(texts)), STREAM_KNOWN[id], new Set());
      if (isRed(v)) expect.fail(message);
    },
  );
});
