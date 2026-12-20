// AC-29: the "Show it as a line" patch replay plays without a key: BarChart, then a 3-line patch gives the same Chart node with kind line.
import { expect, test } from 'vitest';
import { createCore } from '../../src/index';
import { replays } from '../../playground/replays';

const chartNode = (core: ReturnType<typeof createCore>) => core.layout(720).nodes.find((n) => n.primitive === 'Chart')!;

test('show-as-line: same key and primitive, chart.kind bar -> line', () => {
  const r = replays.find((x) => x.name === 'show-as-line')!;
  expect(r.chunks.map((c) => c.text).join('').trim().split('\n')).toHaveLength(3);
  const core = createCore({ ghosts: false });
  core.reset(r.base!);
  core.end();
  const bar = chartNode(core);
  expect(bar.chart!.kind).toBe('bar');
  core.reset(r.base!);
  for (const c of r.chunks) core.applyPatch(c.text, false);
  core.applyPatch('', true);
  const line = chartNode(core);
  expect(core.errors()).toEqual([]);
  expect(line.key).toBe(bar.key);
  expect(line.chart!.kind).toBe('line');
});
