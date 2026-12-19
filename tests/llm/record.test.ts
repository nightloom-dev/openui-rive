import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { main, PROBE_PROMPT, readApiKey, record } from '../../src/modules/llm/record';
import type { LlmProvider } from '../../src/modules/llm/provider';

const fixture = readFileSync('playground/streams/probe.jsonl', 'utf8').trim().split('\n').map((l) => JSON.parse(l) as { t: number; chunk: string });

/** Plays the fixture as a provider; no key, no network. */
const mock: LlmProvider = { async *stream() { for (const f of fixture) yield f.chunk; } };

afterEach(() => vi.restoreAllMocks());

describe('record', () => {
  it('fixture has {t, chunk} lines with non-decreasing t', () => {
    expect(fixture.length).toBeGreaterThan(1);
    fixture.forEach((f, i) => {
      expect(typeof f.chunk).toBe('string');
      expect(f.t).toBeGreaterThanOrEqual(fixture[i - 1]?.t ?? 0);
    });
  });

  it('writes the mock stream as {t, chunk} with t relative to the start', async () => {
    let clock = 1000;
    const jsonl = await record(mock.stream({ model: 'm', prompt: 'p' }), () => (clock += 50) - 50);
    const rows = jsonl.trim().split('\n').map((l) => JSON.parse(l));
    expect(rows.map((r) => r.chunk)).toEqual(fixture.map((f) => f.chunk));
    expect(rows.map((r) => r.t)).toEqual(fixture.map((_, i) => i * 50 + 50));
  });

  it('main --probe with a provider writes the file and exits 0', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'rec-'));
    const out = join(dir, 'p.jsonl');
    vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      expect(await main(['--probe', '--out', out], {}, mock)).toBe(0);
      expect(readFileSync(out, 'utf8').trim().split('\n')).toHaveLength(fixture.length);
    } finally { rmSync(dir, { recursive: true }); }
  });

  it('main --probe sends the system prompt and the probe prompt', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'rec-'));
    vi.spyOn(console, 'log').mockImplementation(() => {});
    let seen: Parameters<LlmProvider['stream']>[0] | undefined;
    const spy: LlmProvider = { async *stream(o) { seen = o; yield 'x'; } };
    try {
      expect(await main(['--probe', '--out', join(dir, 'p.jsonl')], {}, spy)).toBe(0);
      expect(seen?.prompt).toBe(PROBE_PROMPT);
      expect(seen?.system).toContain('OpenUI Lang');
    } finally { rmSync(dir, { recursive: true }); }
  });

  it('without a key: clear error, code 1, nothing written', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'rec-'));
    const out = join(dir, 'x.jsonl');
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(await main(['--probe', '--out', out], {}, undefined, () => undefined)).toBe(1);
      expect(String(err.mock.calls[0]?.[0])).toContain('ANTHROPIC_API_KEY');
      expect(existsSync(out)).toBe(false);
    } finally { rmSync(dir, { recursive: true }); }
  });

  it('write failure is reported separately from request failure', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await main(['--probe', '--out', '/dev/null/x.jsonl'], {}, mock)).toBe(1);
    expect(String(err.mock.calls[0]?.[0])).toContain('cannot write');
    const bad: LlmProvider = { stream: () => ({ [Symbol.asyncIterator]() { return { next: () => Promise.reject(new Error('boom')) }; } }) };
    expect(await main(['--probe', '--out', '/dev/null/x.jsonl'], {}, bad)).toBe(1);
    expect(String(err.mock.calls[1]?.[0])).toContain('request failed');
  });

  it('an answer that is not whole (chunks, then an error) is not written: a cut stream must not become a fixture', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'record-'));
    const out = join(dir, 'x.jsonl');
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const cut: LlmProvider = { async *stream() { yield 'root = '; throw new Error('the answer was cut at the limit of 16000 tokens'); } };
    try {
      expect(await main(['--probe', '--out', out], {}, cut)).toBe(1);
      expect(String(err.mock.calls[0]?.[0])).toContain('request failed: Error: the answer was cut');
      expect(existsSync(out)).toBe(false);
    } finally { rmSync(dir, { recursive: true }); }
  });

  it('readApiKey: env wins, .env fallback, quotes stripped, empty is missing', () => {
    expect(readApiKey({ ANTHROPIC_API_KEY: 'a' }, 'ANTHROPIC_API_KEY=b')).toBe('a');
    expect(readApiKey({}, 'X=1\nANTHROPIC_API_KEY="b"\n')).toBe('b');
    expect(readApiKey({}, 'export ANTHROPIC_API_KEY=sk-1')).toBe('sk-1');
    expect(readApiKey({}, 'ANTHROPIC_API_KEY=sk-2 # prod')).toBe('sk-2');
    expect(readApiKey({}, 'ANTHROPIC_API_KEY="sk-3" # prod')).toBe('sk-3');
    expect(readApiKey({}, 'ANTHROPIC_API_KEY=')).toBeUndefined();
    expect(readApiKey({}, 'ANTHROPIC_API_KEY=\nOTHER=value')).toBeUndefined();
    expect(readApiKey({}, undefined)).toBeUndefined();
  });
});
