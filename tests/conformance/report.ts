// Общий отчёт report.json: L1 (runner.test.ts) и L2 (interactions.test.ts) пишут свои ключи, чужие сохраняют.
// Файлы тестов идут параллельно, поэтому чтение-слияние-запись под блокировкой-каталогом.
import fs from 'node:fs';

export function writeReport(file: string, part: Record<string, unknown>): void {
  const lock = `${file}.lock`;
  for (let waits = 0; ; waits++) {
    try { fs.mkdirSync(lock); break; } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
      // 4000 ожиданий по 5 мс ≈ 20 с: устаревшая (>10 с) блокировка к этому времени уже снята бы
      if (waits >= 4000) throw new Error(`report.ts: блокировка ${lock} не снята за 4000 ожиданий, report.json не тронут`, { cause: e });
      // блокировка старше 10 с осталась от убитого процесса: снимаем, иначе ждём владельца
      try { if (Date.now() - fs.statSync(lock).mtimeMs > 10_000) fs.rmSync(lock, { recursive: true, force: true }); } catch { /* владелец успел снять */ }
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
