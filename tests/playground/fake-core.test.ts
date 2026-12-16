import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { sceneProblems } from '../../src/contracts';
import { scenes, streamFrames } from '../../src/contracts/fixtures';
import { createFakeCore } from '../../playground/fake-core';
import { createPlayer, replayDuration } from '../../playground/player';
import { replays } from '../../playground/replays';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const ghostKeys = (core: ReturnType<typeof createFakeCore>) =>
  core.layout(720).nodes.filter((n) => n.key.endsWith('/~ghost')).map((n) => n.key);

test('every replay frame is a valid scene', () => {
  for (const r of replays) for (const f of r.frames) expect(sceneProblems(f)).toEqual([]);
});

test('push advances frames; ghosts resolve; errors only after end', () => {
  const core = createFakeCore(streamFrames, { errors: [{ code: 'x', message: 'm' }] });
  const changes = vi.fn();
  core.onChange(changes);
  core.push('a');
  expect(ghostKeys(core).length).toBeGreaterThan(0);
  expect(core.errors()).toEqual([]);
  core.end();
  expect(ghostKeys(core)).toEqual([]);
  expect(core.errors()).toHaveLength(1);
  expect(changes).toHaveBeenCalledTimes(2);
});

test('strict (ghosts:false) drops ghosts', () => {
  const core = createFakeCore(streamFrames, { ghosts: false });
  expect(core.layout(720).nodes).toEqual([]); // nothing before the first push
  core.push('a');
  const nodes = core.layout(720).nodes;
  expect(nodes.some((n) => n.primitive === 'Ghost')).toBe(false);
  expect(nodes.some((n) => n.key === 'root')).toBe(true);
  nodes.length = 0; // layout returns a copy, not the fixture
  expect(core.layout(720).nodes.length).toBeGreaterThan(0);
});

test('dispatch: focus, change state, click action; reset clears', () => {
  const core = createFakeCore([scenes.form]);
  core.push('a');
  const action = vi.fn();
  core.onHostAction(action);
  core.dispatch({ type: 'focus', key: 'k' });
  expect(core.focusedKey()).toBe('k');
  core.dispatch({ type: 'change', key: 'k', value: 3 });
  expect(core.state()).toEqual({ k: 3 });
  core.dispatch({ type: 'click', key: 'k' });
  expect(action).not.toHaveBeenCalled(); // unknown key
  core.dispatch({ type: 'click', key: 'buttons/submit' });
  expect(action).toHaveBeenCalledWith({ action: 'ToAssistant', args: ['buttons/submit'] });
  core.reset();
  expect(core.layout(720).nodes).toEqual([]);
  expect(core.state()).toEqual({});
  expect(core.focusedKey()).toBeNull();
});

test('player: duration scales with speed and chunks arrive on schedule', () => {
  const r = replays[0]!;
  expect(replayDuration(r, 4)).toBe(replayDuration(r, 1) / 4);
  const core = createFakeCore(r.frames);
  const got: string[] = [];
  const end = vi.fn();
  createPlayer((t) => got.push(t), end).play(core, r, 2);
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
  p.play(createFakeCore(r.frames), r, 1);
  p.stop();
  vi.advanceTimersByTime(10_000);
  expect(got).toEqual([]);
});
