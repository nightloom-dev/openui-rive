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
