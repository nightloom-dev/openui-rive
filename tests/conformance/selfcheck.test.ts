// Самопроверка раннера: обнаружение кейсов и подсчёт отчёта на временной копии каталога (фикстуры не трогаем).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildReport, discover } from './discover';

let root: string;
const mk = (id: string, ...files: string[]) => {
  fs.mkdirSync(path.join(root, id), { recursive: true });
  for (const f of files) fs.writeFileSync(path.join(root, id, f), '{}');
};
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'conf-'));
  mk('a/001-ok', 'input.oui', 'expected.json');
  mk('a/002-no-input', 'expected.json'); // вход потерян: это кейс, не пропуск
  mk('b/001-l2-only', 'interactions.json', 'expected.json');
  mk('b/002-both', 'input.oui', 'interactions.json', 'expected.json');
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe('conformance раннер: обнаружение и отчёт', () => {
  it('каталог без входа и без interactions.json — кейс (упадёт в прогоне)', () => {
    expect(discover(root).cases).toContain('a/002-no-input');
  });
  it('каталог только с interactions.json — skipped; с входом L1 — кейс', () => {
    const f = discover(root);
    expect(f.skipped).toEqual(['b/001-l2-only']);
    expect(f.cases).toContain('b/002-both');
    expect(f.l2WithInteractions).toBe(2);
  });
  it('кейс, не попавший в passed (исключение, не запущен), считается failed', () => {
    const r = buildReport(discover(root), new Set(['a/001-ok']), {});
    expect(r.passed).toBe(1);
    expect(r.failed).toEqual(['a/002-no-input', 'b/002-both']);
    expect(r.areas.a).toEqual({ passed: 1, total: 2 });
  });
  it('passed + failed + skipped = число обнаруженных каталогов', () => {
    const f = discover(root);
    const r = buildReport(f, new Set(['a/001-ok', 'b/002-both']), { 'a/002-no-input': 'bug-1' });
    expect(r.passed + r.failed.length + r.skipped.length).toBe(4);
    expect(r.knownFailures).toEqual({ 'a/002-no-input': 'bug-1' });
  });
});
