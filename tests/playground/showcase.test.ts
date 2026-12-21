// ADR-0021: the `showcase` replay is the reference page's six objects; kit-compare frames each card by its key.
import { expect, test } from 'vitest';
import { createCore } from '../../src/index';
import { replays } from '../../playground/replays';
import { DISABLED, OBJECTS } from '../../playground/showcase';

test('showcase: the six cards of the reference page with its numbers, sliders, buttons and tabs', () => {
  const core = createCore({ ghosts: false });
  for (const c of replays.find((r) => r.name === 'showcase')!.chunks) core.push(c.text);
  core.end();
  expect(core.errors()).toEqual([]);
  const nodes = core.layout(720).nodes;
  const byKey = new Map(nodes.map((n) => [n.key, n]));
  for (const o of OBJECTS) expect(byKey.get(o.key)?.primitive, o.key).toBe('Surface');
  expect(nodes.filter((n) => n.primitive === 'Number').map((n) => [n.props.prefix, n.props.value])).toEqual([['$', 82745], ['$', 48792], ['', 2178], ['', 12]]);
  expect(nodes.filter((n) => n.primitive === 'Slider').map((n) => n.label)).toEqual(['Рост в месяц, процентов', 'Горизонт прогноза, месяцев']);
  expect(nodes.filter((n) => n.primitive === 'Tab').map((n) => n.props.label)).toEqual(['Выручка', 'Клиенты', 'Прибыль']);
  expect(nodes.find((n) => n.primitive === 'Chart')!.chart!.labels).toHaveLength(13);
  expect(nodes.filter((n) => n.primitive === 'Button').map((n) => n.props.label)).toEqual(['Primary', 'Secondary', 'Ghost', 'Small', 'Disabled', 'Переписать', 'Импульс']);
  // kit-compare marks the Button labelled DISABLED disabled: exactly the reference's Disabled key, a primary one
  expect(nodes.filter((n) => n.primitive === 'Button' && n.props.label === DISABLED).map((n) => n.props.variant)).toEqual(['primary']);
  expect(nodes.some((n) => n.props.text === 'Сводка')).toBe(true);
  // b49.180: each card's head starts with its icon, as .cell-head[data-icon] on the reference page
  expect(nodes.filter((n) => n.primitive === 'Icon').map((n) => n.props.name)).toHaveLength(OBJECTS.length);
});
