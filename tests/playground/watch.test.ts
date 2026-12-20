import { afterEach, describe, expect, it, vi } from 'vitest';
import { canWatch, POLL_MS, watchFile } from '../../playground/watch.ts';

const handle = () => {
  const file = { lastModified: 1, bytes: new Uint8Array([1]) };
  return {
    file,
    h: { name: 'kit.riv', getFile: async () => ({ lastModified: file.lastModified, arrayBuffer: async () => file.bytes.buffer as ArrayBuffer }) },
  };
};

describe('watchFile', () => {
  afterEach(() => vi.useRealTimers());

  it('hands on new bytes only when lastModified moves', async () => {
    vi.useFakeTimers();
    const { file, h } = handle();
    const got: [number[], string][] = [];
    const stop = watchFile(h, (b, n) => got.push([[...b], n]));
    await vi.advanceTimersByTimeAsync(POLL_MS * 3);
    expect(got).toEqual([]); // baseline, nothing changed
    file.lastModified = 2;
    file.bytes = new Uint8Array([7, 8]);
    await vi.advanceTimersByTimeAsync(POLL_MS);
    expect(got).toEqual([[[7, 8], 'kit.riv']]);
    await vi.advanceTimersByTimeAsync(POLL_MS * 3);
    expect(got).toHaveLength(1);
    stop();
    file.lastModified = 3;
    await vi.advanceTimersByTimeAsync(POLL_MS * 2);
    expect(got).toHaveLength(1);
  });

  it('survives a failed read', async () => {
    vi.useFakeTimers();
    const { file, h } = handle();
    let fail = false;
    const getFile = h.getFile;
    h.getFile = async () => { if (fail) throw new Error('busy'); return getFile(); };
    const got: unknown[] = [];
    const stop = watchFile(h, (b) => got.push(b));
    await vi.advanceTimersByTimeAsync(POLL_MS);
    fail = true;
    await vi.advanceTimersByTimeAsync(POLL_MS);
    fail = false;
    file.lastModified = 2;
    await vi.advanceTimersByTimeAsync(POLL_MS);
    expect(got).toHaveLength(1);
    stop();
  });

  it('canWatch is false without the picker', () => {
    expect(canWatch({})).toBe(false);
    expect(canWatch({ showOpenFilePicker() {} })).toBe(true);
  });
});
