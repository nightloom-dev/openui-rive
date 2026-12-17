import { readFileSync } from 'node:fs';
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

test('recorded streams come first, q4-revenue on top, timed from the first chunk', () => {
  const names = replays.map((r) => r.name);
  expect(names.slice(0, 3)).toEqual(['q4-revenue', 'charts-heavy', 'probe']);
  expect(names).toContain('with-errors');
  const lines = readFileSync('playground/streams/q4-revenue.jsonl', 'utf8').trim().split('\n').map((l) => JSON.parse(l) as { t: number; chunk: string });
  expect(replays[0]!.chunks).toEqual(lines.map((l) => ({ at: l.t - lines[0]!.t, text: l.chunk })));
});

test('q4-revenue-weekly plays as a patch on the recorded q4-revenue and changes the scene', () => {
  const base = play('q4-revenue');
  vi.advanceTimersByTime(replayDuration(base.r, 1));
  const before = JSON.stringify(base.core.layout(720).nodes.map((n) => [n.key, n.props]));
  const { r, core, end } = play('q4-revenue-weekly');
  expect(r.base).toBe(replays[0]!.chunks.map((c) => c.text).join(''));
  vi.advanceTimersByTime(replayDuration(r, 1));
  expect(end).toHaveBeenCalledOnce();
  expect(core.errors()).toEqual([]);
  const after = JSON.stringify(core.layout(720).nodes.map((n) => [n.key, n.props]));
  expect(after).not.toBe(before);
});

test('form replay builds its controls: labels, an Input, a Select and the Send Button, no errors', () => {
  const { r, core } = play('form');
  vi.advanceTimersByTime(replayDuration(r, 1));
  expect(core.errors()).toEqual([]);
  const nodes = core.layout(720).nodes;
  const shape = nodes.map((n) => [n.primitive, n.role ?? null, n.label ?? null]);
  expect(shape).toEqual(expect.arrayContaining([['Input', 'input', 'Your name'], ['Select', 'select', 'Pick one'], ['Button', 'button', 'Send']]));
  expect(nodes.filter((n) => n.primitive === 'Text').map((n) => n.props.text)).toEqual(['Name', 'Plan']);
  expect(nodes.every((n) => n.primitive !== 'Ghost')).toBe(true);
});

test('nodes-300 builds 300 items', () => {
  const { r, core } = play('nodes-300');
  vi.advanceTimersByTime(replayDuration(r, 1));
  expect(core.layout(720).nodes.filter((n) => n.primitive === 'Text' || n.label?.startsWith('Item')).length).toBeGreaterThanOrEqual(300);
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
