// Conformance case discovery and report aggregation: pure logic covered by selfcheck.test.ts.
import fs from 'node:fs';
import path from 'node:path';

const L1_FILES = ['input.oui', 'chunks.json', 'validation.json'];
const dirs = (...p: string[]) =>
  fs.readdirSync(path.join(...p), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();

/** Walk <area>/<case>. Skipped only when a directory has interactions.json and no L1 files; everything else runs. */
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

/** Report counts positively: passed includes only explicitly passing cases; all other discovered cases are failed. */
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

/** Which verdicts fail the run: exhaustive by type so a new verdict fails compilation (and selfcheck). */
export const RED: Record<Verdict, boolean> = { pass: false, known: false, fail: true, fixed: true };
export const isRed = (v: Verdict): boolean => RED[v];

/** Whether report.json may be written: bundled fixtures, REPORT set, clean structure, full run (failing cases are still recorded in failed). */
export function canWriteReport(o: { report?: string; fixtures?: string; problems: string[]; found: number; ran: number }): boolean {
  return !!o.report && !o.fixtures && o.problems.length === 0 && o.ran >= o.found;
}

/** componentId -> typeName for all elements in a Runtime tree (including nested props and arrays). */
export function idTypes(node: unknown, out = new Map<string, string>()): Map<string, string> {
  if (node && typeof node === 'object') {
    const o = node as { typeName?: unknown; componentId?: unknown };
    if (typeof o.typeName === 'string' && typeof o.componentId === 'string') out.set(o.componentId, o.typeName);
    for (const v of Object.values(node)) idTypes(v, out);
  }
  return out;
}

/** A componentId assigned at prefix k must persist to the end of the stream and keep the same typeName at prefix k+1. */
export function idChanges(trees: unknown[]): string[] {
  const maps = trees.map((t) => idTypes(t));
  return maps.slice(1).flatMap((m, k) => [...maps[k]!].filter(([id, t]) => m.get(id) !== t).map(([id, t]) => `prefix ${k} -> ${k + 1}: ${id} was ${t}, became ${m.get(id) ?? 'missing'}`));
}

/** Known bug ID for a case: first map that contains it (stream checks: STREAM_KNOWN, then shared KNOWN_FAILURES). */
export const bugOf = (id: string, ...maps: Record<string, string>[]) => maps.find((m) => m[id])?.[id];

/** Case verdict: diffs = mismatches, Error = runner exception (always broken); bug = entry from KNOWN_FAILURES. */
export function verdict(diffs: string[] | Error, bug: string | undefined): Verdict {
  const broken = diffs instanceof Error || diffs.length > 0;
  if (bug) return broken ? 'known' : 'fixed';
  return broken ? 'fail' : 'pass';
}

/** Structure violations: the fixtures README guarantees L1 in every case (skipped is invalid); every known-failure key must be an existing case. */
export function structureProblems(found: { cases: string[]; skipped: string[] }, knownFailures: Record<string, string>): string[] {
  return [
    ...(found.skipped.length ? [`directories without L1 files (interactions.json only): ${found.skipped.join(', ')}`] : []),
    ...Object.keys(knownFailures).filter((id) => !found.cases.includes(id)).map((id) => `KNOWN_FAILURES: no such case ${id}`),
  ];
}

/** Run a single case: runner exceptions are failures; passed is updated only on 'pass'. */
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
  return { verdict: v, message: v === 'fixed' ? `${id} passes: remove from KNOWN_FAILURES (${bug})` : `${id}\n  ${text}` };
}
