// Shared report.json writer: L1 (runner.test.ts) and L2 (interactions.test.ts) write their own keys while preserving others.
// Test files execute in parallel, so read-merge-write is guarded by a lock directory.
import fs from 'node:fs';

export function writeReport(file: string, part: Record<string, unknown>): void {
  const lock = `${file}.lock`;
  for (let waits = 0; ; waits++) {
    try { fs.mkdirSync(lock); break; } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
      // 4000 waits of 5 ms ≈ 20 s: a stale lock (>10 s) would already have been cleared by then
      if (waits >= 4000) throw new Error(`report.ts: lock ${lock} was not released after 4000 waits, report.json untouched`, { cause: e });
      // Lock older than 10 s is left over from a killed process: clear it, otherwise wait for the owner
      try { if (Date.now() - fs.statSync(lock).mtimeMs > 10_000) fs.rmSync(lock, { recursive: true, force: true }); } catch { /* owner already removed it */ }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);
    }
  }
  try {
    const old = fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>) : {};
    const all = { ...old, ...part };
    const sorted = Object.fromEntries(Object.entries(all).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
    fs.writeFileSync(file, JSON.stringify(sorted, null, 2) + '\n');
  } finally {
    fs.rmdirSync(lock);
  }
}
