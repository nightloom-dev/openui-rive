// writeReport: слияние ключей и устойчивость к блокировке (на временном файле, не на настоящем report.json).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { writeReport } from './report';

let dir: string;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rep-')); });
afterEach(() => { vi.restoreAllMocks(); fs.rmSync(dir, { recursive: true, force: true }); });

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
    vi.spyOn(Atomics, 'wait').mockReturnValue('timed-out');
    const old = new Date(Date.now() - 60_000);
    fs.utimesSync(`${f}.lock`, old, old);
    writeReport(f, { x: 1 });
    expect(JSON.parse(fs.readFileSync(f, 'utf8'))).toEqual({ x: 1 });
    expect(fs.existsSync(`${f}.lock`)).toBe(false);
  });
  it('обычный файл на месте устаревшей блокировки снимается, запись проходит', () => {
    const f = path.join(dir, 'r.json');
    fs.writeFileSync(`${f}.lock`, 'мусор');
    vi.spyOn(Atomics, 'wait').mockReturnValue('timed-out');
    const old = new Date(Date.now() - 60_000);
    fs.utimesSync(`${f}.lock`, old, old);
    writeReport(f, { x: 1 });
    expect(JSON.parse(fs.readFileSync(f, 'utf8'))).toEqual({ x: 1 });
    expect(fs.existsSync(`${f}.lock`)).toBe(false);
  });
  it('свежая чужая блокировка-каталог уважается: запись ждёт владельца, а не снимает её', () => {
    const f = path.join(dir, 'r.json');
    fs.mkdirSync(`${f}.lock`);
    const wait = vi.spyOn(Atomics, 'wait').mockImplementation(() => {
      expect(fs.existsSync(`${f}.lock`)).toBe(true); // ещё на месте во время ожидания
      fs.rmdirSync(`${f}.lock`); // владелец закончил
      return 'ok';
    });
    writeReport(f, { y: 1 });
    expect(wait).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fs.readFileSync(f, 'utf8'))).toEqual({ y: 1 });
    wait.mockRestore();
  });
  it('блокировку не снять (свежая, ожидание замокано): исключение, report.json не тронут', () => {
    const f = path.join(dir, 'r.json');
    fs.mkdirSync(`${f}.lock`);
    vi.spyOn(Atomics, 'wait').mockReturnValue('timed-out');
    expect(() => writeReport(f, { z: 1 })).toThrow(/не снята за 4000 ожиданий/);
    expect(fs.existsSync(f)).toBe(false);
  });
  it('ошибка mkdir, кроме EEXIST, пробрасывается, а не крутится вечно', () => {
    expect(() => writeReport(path.join(dir, 'нет', 'r.json'), {})).toThrow(/ENOENT/);
  });
});
