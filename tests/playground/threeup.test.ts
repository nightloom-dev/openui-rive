import { expect, test } from 'vitest';
import { createCore } from '../../src/index';
import { syncState, tee } from '../../playground/threeup';

const PROGRAM = '$name = ""\n$v = [20]\nroot = Stack([Input("n", "your name", "text", null, $name), Slider("s", "continuous", 0, 100, 1, [20], "Vol", null, $v), TextContent("Hello " + $name)])\n';

const three = () => {
  const cores = [createCore({ ghosts: false }), createCore({ ghosts: false }), createCore({ ghosts: false })];
  tee(cores).push(PROGRAM);
  tee(cores).end();
  return cores;
};
const find = (c: ReturnType<typeof createCore>, primitive: string) => c.layout(400).nodes.find((n) => n.primitive === primitive)!;

test('typing in one Core shows in the other two, and so does a slider change', () => {
  const cores = three();
  const off = syncState(cores);
  cores[0]!.dispatch({ type: 'input', key: find(cores[0]!, 'Input').key, value: 'Ada', caret: 3 });
  for (const c of cores) {
    expect(c.state()['$name']).toBe('Ada');
    expect(JSON.stringify(c.layout(400).nodes.map((n) => n.props))).toContain('Hello Ada');
  }
  cores[2]!.dispatch({ type: 'change', key: find(cores[2]!, 'Slider').key, value: 1 });
  expect(cores[1]!.state()).toEqual(cores[2]!.state());
  expect(cores[0]!.state()['$v']).toEqual([100]);
  off();
  cores[0]!.dispatch({ type: 'change', key: find(cores[0]!, 'Slider').key, value: 0 });
  expect(cores[1]!.state()['$v']).toEqual([100]);
});
