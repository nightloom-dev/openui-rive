// Обнаружение кейсов и подсчёт отчёта conformance: чистая логика, проверяется selfcheck.test.ts.
import fs from 'node:fs';
import path from 'node:path';

const L1_FILES = ['input.oui', 'chunks.json', 'validation.json'];
const dirs = (...p: string[]) =>
  fs.readdirSync(path.join(...p), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();

/** Обход <область>/<кейс>. Пропуск (skipped) — только каталог с interactions.json и без файлов L1; остальные идут в прогон. */
export function discover(root: string) {
  const all = dirs(root).flatMap((area) => dirs(root, area).map((name) => `${area}/${name}`));
  const has = (id: string, f: string) => fs.existsSync(path.join(root, id, f));
  const skipped = all.filter((id) => has(id, 'interactions.json') && !L1_FILES.some((f) => has(id, f)));
  return {
    cases: all.filter((id) => !skipped.includes(id)),
    skipped,
    l2WithInteractions: all.filter((id) => has(id, 'interactions.json')).length,
  };
}

/** Отчёт считается положительно: passed — только явно прошедшие; всё остальное обнаруженное — failed. */
export function buildReport(
  found: { cases: string[]; skipped: string[]; l2WithInteractions: number },
  passed: ReadonlySet<string>,
  knownFailures: Record<string, string>,
) {
  const areas: Record<string, { passed: number; total: number }> = {};
  for (const id of [...found.cases].sort()) {
    const a = (areas[id.split('/')[0]!] ??= { passed: 0, total: 0 });
    a.total++;
    if (passed.has(id)) a.passed++;
  }
  return {
    areas,
    failed: found.cases.filter((id) => !passed.has(id)).sort(),
    knownFailures: Object.fromEntries(Object.entries(knownFailures).sort(([a], [b]) => a.localeCompare(b))),
    l2WithInteractions: found.l2WithInteractions,
    passed: found.cases.filter((id) => passed.has(id)).length,
    skipped: [...found.skipped].sort(),
    total: found.cases.length,
  };
}

export type Verdict = 'pass' | 'known' | 'fail' | 'fixed';

/** Какой исход красит прогон: таблица по типу, новый исход без решения не скомпилируется (и ломает selfcheck). */
export const RED: Record<Verdict, boolean> = { pass: false, known: false, fail: true, fixed: true };
export const isRed = (v: Verdict): boolean => RED[v];

/** Можно ли писать report.json: свои фикстуры, REPORT, структура зелёная, прогон полный (падения кейсов отчёт не блокируют: они в failed). */
export function canWriteReport(o: { report?: string; fixtures?: string; problems: string[]; found: number; ran: number }): boolean {
  return !!o.report && !o.fixtures && o.problems.length === 0 && o.ran >= o.found;
}

/** componentId -> typeName всех элементов дерева Runtime (вызов компонента, в т.ч. внутри props и массивов). */
export function idTypes(node: unknown, out = new Map<string, string>()): Map<string, string> {
  if (node && typeof node === 'object') {
    const o = node as { typeName?: unknown; componentId?: unknown };
    if (typeof o.typeName === 'string' && typeof o.componentId === 'string') out.set(o.componentId, o.typeName);
    for (const v of Object.values(node)) idTypes(v, out);
  }
  return out;
}

/** Выданный на префиксе k componentId живёт до конца стрима и на префиксе k+1 принадлежит тому же typeName. */
export function idChanges(trees: unknown[]): string[] {
  const maps = trees.map((t) => idTypes(t));
  return maps.slice(1).flatMap((m, k) => [...maps[k]!].filter(([id, t]) => m.get(id) !== t).map(([id, t]) => `префикс ${k} -> ${k + 1}: ${id} был ${t}, стал ${m.get(id) ?? 'исчез'}`));
}

/** id бага кейса: первая карта, где он есть (стрим-проверки: STREAM_KNOWN, затем общие KNOWN_FAILURES). */
export const bugOf = (id: string, ...maps: Record<string, string>[]) => maps.find((m) => m[id])?.[id];

/** Решение по кейсу: diffs — расхождения, Error — исключение раннера (всегда провал); bug — id из KNOWN_FAILURES. */
export function verdict(diffs: string[] | Error, bug: string | undefined): Verdict {
  const broken = diffs instanceof Error || diffs.length > 0;
  if (bug) return broken ? 'known' : 'fixed';
  return broken ? 'fail' : 'pass';
}

/** Нарушения структуры: README фикстур гарантирует L1 в каждом кейсе (skipped недопустим); id бага должен быть кейсом. */
export function structureProblems(found: { cases: string[]; skipped: string[] }, knownFailures: Record<string, string>): string[] {
  return [
    ...(found.skipped.length ? [`каталоги без файлов L1 (только interactions.json): ${found.skipped.join(', ')}`] : []),
    ...Object.keys(knownFailures).filter((id) => !found.cases.includes(id)).map((id) => `KNOWN_FAILURES: нет такого кейса ${id}`),
  ];
}

/** Прогон одного кейса: исключение раннера — провал; passed пополняется только при 'pass'. */
export function judge(id: string, run: () => string[], bug: string | undefined, passed: Set<string>): { verdict: Verdict; message: string } {
  let diffs: string[] | Error;
  try {
    diffs = run();
  } catch (e) {
    diffs = e instanceof Error ? e : new Error(String(e));
  }
  const v = verdict(diffs, bug);
  if (v === 'pass') passed.add(id);
  const text = diffs instanceof Error ? `exception: ${diffs.message}` : diffs.join('\n  ');
  return { verdict: v, message: v === 'fixed' ? `${id} проходит: убери из KNOWN_FAILURES (${bug})` : `${id}\n  ${text}` };
}
