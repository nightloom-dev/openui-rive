// Conformance report (tests/conformance/report.json, written by the runners) as the numbers the page shows.
export interface Level {
  areas: Record<string, { passed: number; total: number }>;
  failed: string[];
  knownFailures?: Record<string, string>;
  skipped?: string[];
  passed: number;
  total: number;
}
export type Report = Level & { l2?: Level };

/** `clean`: all passed and nothing failed on purpose (known failures) or skipped; only then the page shows it green. */
export interface Tally { pass: number; total: number; clean: boolean }

const groups = (l: Level) => Object.entries(l.areas).map(([name, a]) => ({ name, pass: a.passed, total: a.total })).sort((a, b) => a.name.localeCompare(b.name));

const tallyOf = (l: Level): Tally => ({
  pass: l.passed,
  total: l.total,
  clean: l.passed === l.total && !l.failed.length && !Object.keys(l.knownFailures ?? {}).length && !(l.skipped ?? []).length,
});

export function summarize(r: Report) {
  const levels = [['L1', r], ['L2', r.l2]] as const;
  return {
    l1: tallyOf(r),
    l2: r.l2 ? tallyOf(r.l2) : null, // null: shown as "L2 —"
    groups: groups(r),
    l2Groups: r.l2 ? groups(r.l2) : [],
    // The runner lists a known failure in both `failed` and `knownFailures`: one entry here, marked.
    failed: levels.flatMap(([lv, l]) => [...new Set([...(l?.failed ?? []), ...Object.keys(l?.knownFailures ?? {})])]
      .map((id) => `${lv} ${id}${l?.knownFailures?.[id] ? ` (known: ${l.knownFailures[id]})` : ''}`)),
    // Cases the runner did not run: shown so the totals do not look better than they are.
    notes: levels.flatMap(([lv, l]) => (l?.skipped ?? []).map((id) => `${lv} skipped ${id}`)),
  };
}

export const tally = (label: string, t: Tally | null) => (t ? `${label} ${t.pass}/${t.total}` : `${label} —`);

/** Bench report (`npm run bench` output saved as playground/bench/report.json): `remounts` is optional. A badge exists only for a measured number. */
export interface BenchFacts { fps?: number; remounts?: number }
export const benchBadges = (b: BenchFacts | undefined) => [
  ...(b?.fps === undefined ? [] : [{ testid: 'badge-fps', text: `${Math.round(b.fps)} FPS`, ok: b.fps >= 58 }]),
  ...(b?.remounts === undefined ? [] : [{ testid: 'badge-remounts', text: `${b.remounts} remounts`, ok: b.remounts === 0 }]),
];
