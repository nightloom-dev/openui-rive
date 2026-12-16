import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createCore } from '../../src/index';
import { createPlayer, replayDuration } from '../../playground/player';
import { replays } from '../../playground/replays';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const play = (name: string, speed = 1) => {
  const r = replays.find((x) => x.name === name)!;
  const core = createCore({ ghosts: false });
  const got: string[] = [];
  const end = vi.fn();
  createPlayer((t) => got.push(t), end).play(core, r, speed);
  return { r, core, got, end };
};

test('every replay builds a non-empty scene in real Core', () => {
  for (const r of replays) {
    const { core } = play(r.name);
    vi.advanceTimersByTime(replayDuration(r, 1));
    expect(core.layout(720).nodes.length, r.name).toBeGreaterThan(0);
  }
});

test('with-errors: error only after end, from core.errors()', () => {
  const { r, core, end } = play('with-errors');
  vi.advanceTimersByTime(1500);
  expect(core.errors()).toEqual([]);
  vi.advanceTimersByTime(replayDuration(r, 1));
  expect(end).toHaveBeenCalledOnce();
  expect(core.errors().length).toBeGreaterThan(0);
});

test('player: duration scales with speed and chunks arrive on schedule', () => {
  const { r, got, end } = play('stream-ghosts', 2);
  expect(replayDuration(r, 4)).toBe(replayDuration(r, 1) / 4);
  vi.advanceTimersByTime(200); // chunk 2 is at 400/2
  expect(got).toHaveLength(2);
  expect(end).not.toHaveBeenCalled();
  vi.advanceTimersByTime(replayDuration(r, 2));
  expect(got).toHaveLength(4);
  expect(end).toHaveBeenCalledOnce();
});

test('player: stop cancels the pending run', () => {
  const r = replays[0]!;
  const got: string[] = [];
  const p = createPlayer((t) => got.push(t), () => {});
  p.play(createCore(), r, 1);
  p.stop();
  vi.advanceTimersByTime(10_000);
  expect(got).toEqual([]);
});
