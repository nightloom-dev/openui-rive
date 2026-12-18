// writeReport: слияние ключей и устойчивость к блокировке (на временном файле, не на настоящем report.json).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { writeReport } from './report';

let dir: string;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rep-')); });
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('writeReport', () => {
  it('сохраняет чужие ключи и сортирует', () => {
    const f = path.join(dir, 'r.json');
    writeReport(f, { b: 1 });
    writeReport(f, { a: 2 });
    expect(fs.readFileSync(f, 'utf8')).toBe('{\n  "a": 2,\n  "b": 1\n}\n');
  });
  it('устаревшая блокировка (убитый процесс) не подвешивает запись', () => {
    const f = path.join(dir, 'r.json');
    fs.mkdirSync(`${f}.lock`);
    const old = new Date(Date.now() - 60_000);
    fs.utimesSync(`${f}.lock`, old, old);
    writeReport(f, { x: 1 });
    expect(JSON.parse(fs.readFileSync(f, 'utf8'))).toEqual({ x: 1 });
    expect(fs.existsSync(`${f}.lock`)).toBe(false);
  });
  it('ошибка mkdir, кроме EEXIST, пробрасывается, а не крутится вечно', () => {
    expect(() => writeReport(path.join(dir, 'нет', 'r.json'), {})).toThrow(/ENOENT/);
  });
});
