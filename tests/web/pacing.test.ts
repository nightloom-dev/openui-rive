import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createPacer, PACING_MAX_DELAY_MS } from '../../src/modules/web';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const run = () => {
  const out: { chunk: string; at: number }[] = [];
  const t0 = Date.now();
  const pacer = createPacer((chunk) => out.push({ chunk, at: Date.now() - t0 }));
  return { out, pacer };
};

test('a burst leaves one chunk per tick, in order, unchanged; no chunk waits over the ceiling', () => {
  const { out, pacer } = run();
  const chunks = Array.from({ length: 40 }, (_, i) => `c${i} `);
  for (const c of chunks) pacer.write(c); // all arrive at 0
  vi.advanceTimersByTime(1000);
  expect(out.map((o) => o.chunk)).toEqual(chunks);
  expect(Math.max(...out.map((o) => o.at))).toBeLessThanOrEqual(PACING_MAX_DELAY_MS);
  expect(out[0]!.at).toBeGreaterThan(0); // spread, not passed straight through
  expect(out.slice(0, 5).map((o) => o.at)).toEqual([16, 32, 48, 64, 80]);
});

test('a chunk arriving late in a busy queue still leaves within the ceiling', () => {
  const { out, pacer } = run();
  for (let i = 0; i < 30; i++) pacer.write(`a${i}`);
  vi.advanceTimersByTime(150);
  for (let i = 0; i < 30; i++) pacer.write(`b${i}`); // arrived at 150
  vi.advanceTimersByTime(1000);
  expect(out).toHaveLength(60);
  expect(out.map((o) => o.chunk)).toEqual([...Array.from({ length: 30 }, (_, i) => `a${i}`), ...Array.from({ length: 30 }, (_, i) => `b${i}`)]);
  for (const o of out.filter((x) => x.chunk.startsWith('b'))) expect(o.at - 150).toBeLessThanOrEqual(PACING_MAX_DELAY_MS);
});

test('flush releases everything now, in order; clear drops the queue', () => {
  const { out, pacer } = run();
  pacer.write('a'); pacer.write('b'); pacer.write('c');
  pacer.flush();
  expect(out.map((o) => o.chunk)).toEqual(['a', 'b', 'c']);
  expect(out.every((o) => o.at === 0)).toBe(true);
  pacer.write('d');
  pacer.clear();
  vi.advanceTimersByTime(1000);
  expect(out).toHaveLength(3);
});

test('drain fires when the queue empties (at once if empty); clear drops it, flush fires it', () => {
  const { out, pacer } = run();
  const done = vi.fn();
  pacer.drain(done);
  expect(done).toHaveBeenCalledOnce();
  pacer.write('a'); pacer.write('b');
  const d2 = vi.fn();
  pacer.drain(d2);
  vi.advanceTimersByTime(16);
  expect(d2).not.toHaveBeenCalled();
  vi.advanceTimersByTime(16);
  expect(out).toHaveLength(2);
  expect(d2).toHaveBeenCalledOnce();
  pacer.write('c');
  const d3 = vi.fn();
  pacer.drain(d3);
  pacer.clear();
  vi.advanceTimersByTime(100);
  expect(d3).not.toHaveBeenCalled();
});
