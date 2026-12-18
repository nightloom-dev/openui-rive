// writeReport: key merging and lock resilience (uses a temporary file, not the real report.json).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { writeReport } from './report';

let dir: string;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rep-')); });
afterEach(() => { vi.restoreAllMocks(); fs.rmSync(dir, { recursive: true, force: true }); });

describe('writeReport', () => {
  it('preserves existing keys and sorts them', () => {
    const f = path.join(dir, 'r.json');
    writeReport(f, { b: 1 });
    writeReport(f, { a: 2 });
    expect(fs.readFileSync(f, 'utf8')).toBe('{\n  "a": 2,\n  "b": 1\n}\n');
  });
  it('stale lock (from a killed process) does not block writes', () => {
    const f = path.join(dir, 'r.json');
    fs.mkdirSync(`${f}.lock`);
    vi.spyOn(Atomics, 'wait').mockReturnValue('timed-out');
    const old = new Date(Date.now() - 60_000);
    fs.utimesSync(`${f}.lock`, old, old);
    writeReport(f, { x: 1 });
    expect(JSON.parse(fs.readFileSync(f, 'utf8'))).toEqual({ x: 1 });
    expect(fs.existsSync(`${f}.lock`)).toBe(false);
  });
  it('regular file at a stale lock path is removed and the write succeeds', () => {
    const f = path.join(dir, 'r.json');
    fs.writeFileSync(`${f}.lock`, 'junk');
    vi.spyOn(Atomics, 'wait').mockReturnValue('timed-out');
    const old = new Date(Date.now() - 60_000);
    fs.utimesSync(`${f}.lock`, old, old);
    writeReport(f, { x: 1 });
    expect(JSON.parse(fs.readFileSync(f, 'utf8'))).toEqual({ x: 1 });
    expect(fs.existsSync(`${f}.lock`)).toBe(false);
  });
  it('fresh foreign lock directory is respected: writer waits for the owner instead of removing it', () => {
    const f = path.join(dir, 'r.json');
    fs.mkdirSync(`${f}.lock`);
    const wait = vi.spyOn(Atomics, 'wait').mockImplementation(() => {
      expect(fs.existsSync(`${f}.lock`)).toBe(true); // still present while waiting
      fs.rmdirSync(`${f}.lock`); // owner finished
      return 'ok';
    });
    writeReport(f, { y: 1 });
    expect(wait).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fs.readFileSync(f, 'utf8'))).toEqual({ y: 1 });
    wait.mockRestore();
  });
  it('unreleased lock (fresh, wait mocked): throws and leaves report.json untouched', () => {
    const f = path.join(dir, 'r.json');
    fs.mkdirSync(`${f}.lock`);
    vi.spyOn(Atomics, 'wait').mockReturnValue('timed-out');
    expect(() => writeReport(f, { z: 1 })).toThrow(/not released after 4000 waits/);
    expect(fs.existsSync(f)).toBe(false);
  });
  it('mkdir errors other than EEXIST are rethrown instead of spinning forever', () => {
    expect(() => writeReport(path.join(dir, 'missing', 'r.json'), {})).toThrow(/ENOENT/);
  });
});
