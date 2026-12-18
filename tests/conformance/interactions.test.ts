// L2-раннер conformance (SPEC §2.4, §8.2): interactions.json через настоящий путь событий Core (dispatch -> onHostAction).
// Правила сверки — tests/conformance/fixtures/1.0/README.md, «Action and form cases».
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { createCore } from '../../src/index';
import type { ActionEvent } from '../../src/contracts/index';
import { createHarness, FUNCTIONS } from './canonical';
import { buildReport, canWriteReport, discover, isRed, judge, structureProblems } from './discover';
import { writeReport } from './report';
import type { LibrarySpec } from '../../src/modules/core/runtime';

const FIXTURES = path.resolve(process.env.OPENUI_FIXTURES ?? path.join(__dirname, 'fixtures/1.0'));
const REPORT = path.join(__dirname, 'report.json');
// Кейсы, где наш Core расходится с эталоном: id кейса -> id бага в bd. Виден в отчёте как failed.
const KNOWN_FAILURES: Record<string, string> = {};

const library = JSON.parse(fs.readFileSync(path.join(FIXTURES, 'library.json'), 'utf8')) as LibrarySpec;
const { same } = createHarness(library);

const found = discover(FIXTURES);
const has = (id: string, f: string) => fs.existsSync(path.join(FIXTURES, id, f));
const ids = [...found.cases, ...found.skipped].filter((id) => has(id, 'interactions.json')).sort();
const passed = new Set<string>();
const ran = new Set<string>();

type Step = { click: string } | { type: [string, string] } | { tool: string; result: unknown };
type Dict = Record<string, unknown>;

// Асинхронные действия (Query/Mutation — промисы): setImmediate срабатывает после слива всей очереди микрозадач.
const settle = () => new Promise<void>((r) => setImmediate(r));

async function runCase(id: string): Promise<string[]> {
  const read = (f: string) => fs.readFileSync(path.join(FIXTURES, id, f), 'utf8');
  const { interactions, expected } = JSON.parse(read('interactions.json')) as { interactions: Step[]; expected: Dict };
  const results = new Map<string, unknown>();
  const tools: NonNullable<Parameters<typeof createCore>[0]>['tools'] = {};
  const calls: { tool: string; args: unknown }[] = [];
  const setTool = (name: string, result: unknown) => {
    results.set(name, result);
    tools[name] ??= async (args) => {
      calls.push({ tool: name, args });
      return results.get(name);
    };
  };
  const firstUser = interactions.findIndex((s) => !('tool' in s));
  const split = firstUser === -1 ? interactions.length : firstUser;
  for (const s of interactions.slice(0, split)) setTool((s as { tool: string }).tool, (s as { result: unknown }).result);

  const core = createCore({ library, ghosts: false, tools, functions: FUNCTIONS });
  const hostActions: { event?: ActionEvent }[] = [];
  core.onHostAction((a) => hostActions.push(a));
  if (has(id, 'chunks.json')) {
    for (const c of JSON.parse(read('chunks.json')) as string[]) core.push(c);
    core.end();
  } else core.reset(read('input.oui'));
  const frame = async () => { core.layout(360); await settle(); core.layout(360); await settle(); };
  await frame();
  const diffs: string[] = [];
  for (const s of interactions.slice(split)) {
    const node = (key: string) => core.layout(360).nodes.find((n) => n.key === key);
    if ('tool' in s) setTool(s.tool, s.result);
    else if ('click' in s) {
      if (node(s.click)?.role !== 'button') diffs.push(`click ${s.click}: в сцене нет кнопки с таким ключом`);
      core.dispatch({ type: 'click', key: s.click });
    } else {
      if (node(s.type[0])?.primitive !== 'Input') diffs.push(`type ${s.type[0]}: в сцене нет Input с таким ключом`);
      core.dispatch({ type: 'input', key: s.type[0], value: s.type[1], caret: s.type[1].length });
    }
    await frame();
    if ('type' in s) { // каретка, как её присылает хост, видна в узле поля (не часть expected, но часть пути ввода)
      const caret = core.layout(360).nodes.find((n) => n.key === s.type[0])?.props.caret;
      if (caret !== s.type[1].length) diffs.push(`caret ${s.type[0]}: expected ${s.type[1].length}, got ${caret}`);
    }
  }

  if (hostActions.some((a) => !a.event)) diffs.push('onHostAction без event');
  const events = hostActions.flatMap((a) => (a.event ? [a.event] : []));
  if ('events' in expected) {
    const want = expected.events as Dict[];
    // перечисленные ключи; README: "formName": null — ключа нет или он null
    const ok = want.length === events.length && want.every((w, i) => Object.entries(w).every(([k, v]) => same(v, (events[i] as unknown as Dict)[k] ?? (k === 'formName' ? null : undefined))));
    if (!ok) diffs.push(`events: expected ${JSON.stringify(want)}, got ${JSON.stringify(events)}`);
  }
  if ('state' in expected) {
    const state = core.state();
    for (const [k, v] of Object.entries(expected.state as Dict)) if (!same(v, state[k])) diffs.push(`state ${k}: expected ${JSON.stringify(v)}, got ${JSON.stringify(state[k])}`);
  }
  if ('toolCalls' in expected) {
    const got = calls.filter((c, i) => i === 0 || !same(c, calls[i - 1])); // подряд идущие одинаковые вызовы считаются один раз
    if (!same(expected.toolCalls, got)) diffs.push(`toolCalls: expected ${JSON.stringify(expected.toolCalls)}, got ${JSON.stringify(got)}`);
  }
  return diffs;
}

// Структура L2: число найденных кейсов, минимум 12 на своих фикстурах, id бага — настоящий кейс. Непустой список — отчёт не пишется.
const problems = [
  ...structureProblems(found, {}),
  ...(ids.length === found.l2WithInteractions ? [] : [`найдено ${ids.length} кейсов, обход насчитал ${found.l2WithInteractions}`]),
  ...(process.env.OPENUI_FIXTURES || ids.length >= 12 ? [] : [`кейсов с interactions.json ${ids.length} < 12`]),
  ...Object.keys(KNOWN_FAILURES).filter((id) => !ids.includes(id)).map((id) => `KNOWN_FAILURES: нет такого кейса ${id}`),
];

describe('OpenUI conformance L2', () => {
  it('структура: не меньше 12 кейсов с interactions.json', () => {
    expect(problems).toEqual([]);
  });

  it.each(ids)('%s', async (id) => {
    ran.add(id);
    const diffs = await runCase(id).catch((e: unknown) => (e instanceof Error ? e : new Error(String(e))));
    const { verdict: v, message } = judge(id, () => { if (diffs instanceof Error) throw diffs; return diffs; }, KNOWN_FAILURES[id], passed);
    if (isRed(v)) expect.fail(message);
  });

  afterAll(() => {
    const o = { report: process.env.REPORT, fixtures: process.env.OPENUI_FIXTURES, problems, found: ids.length, ran: ran.size };
    if (canWriteReport(o)) {
      const { areas, failed, knownFailures, passed: n, total } = buildReport({ cases: ids, skipped: [], l2WithInteractions: ids.length }, passed, KNOWN_FAILURES);
      writeReport(REPORT, { l2: { areas, failed, knownFailures, passed: n, total } });
    } else if (o.report && !o.fixtures && o.ran < o.found) throw new Error(`REPORT: запущено ${o.ran} из ${o.found} кейсов L2, report.json не тронут`);
  });
});
