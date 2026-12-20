// AC-31: the replays of the demo .riv components play into Core without a key; a turn of Gauge / a press on Rating
// (the host's vmChange) writes $state and the neighbours recompute.
import { describe, expect, it } from 'vitest';
import { createCore } from '../../src/index';
import { sceneProblems } from '../../src/contracts/index';
import { COMPONENT_SPECS } from '../../playground/components';
import { COMPONENT_SCENARIOS, componentSystemPrompt } from '../../playground/record-components';
import { replays } from '../../playground/replays';

const played = (name: string) => {
  const core = createCore({ customComponents: COMPONENT_SPECS });
  for (const c of replays.find((r) => r.name === name)!.chunks) core.push(c.text);
  core.end();
  return core;
};
const nodes = (c: ReturnType<typeof createCore>) => c.layout(600).nodes;
const texts = (c: ReturnType<typeof createCore>) => nodes(c).filter((n) => n.primitive === 'Text').map((n) => String(n.props.text));

describe('component replays', () => {
  it('are in the sandbox list and the system prompt lists the components', () => {
    for (const s of COMPONENT_SCENARIOS) expect(replays.map((r) => r.name)).toContain(s.name);
    const p = componentSystemPrompt(createCore);
    expect(p).toContain('Gauge(value?: $binding<number>');
    expect(p).toContain('Rating(rating?: $binding<number>');
  });

  it('gauge-forecast: a Custom Gauge next to the forecast text; turning it moves $growth and the text', () => {
    const core = played('gauge-forecast');
    expect(core.errors()).toEqual([]);
    expect(sceneProblems(core.layout(600))).toEqual([]);
    const gauge = nodes(core).find((n) => n.primitive === 'Custom')!;
    expect(gauge.custom?.component).toBe('Gauge');
    expect(gauge.props).toMatchObject({ value: 40, label: 'Growth' });
    expect(texts(core)).toContain('Forecast revenue: $1680k');
    // the chart (Series read $growth): Chart.chart or the Segment/Dot drawing it
    const plot = () => JSON.stringify(nodes(core).filter((n) => ['Chart', 'Segment', 'Dot'].includes(n.primitive)).map((n) => [n.primitive, n.chart, n.rect]));
    const before = plot();
    expect(before).not.toBe('[]');
    core.dispatch({ type: 'vmChange', key: gauge.key, prop: 'value', value: 75 });
    expect(plot()).not.toBe(before);
    expect(core.state()['$growth']).toBe(75);
    expect(texts(core)).toContain('Forecast revenue: $2100k');
    expect(texts(core)).not.toContain('Forecast revenue: $1680k');
  });

  it('rating-feedback: a press on a dot writes $score, the text follows', () => {
    const core = played('rating-feedback');
    expect(core.errors()).toEqual([]);
    const rating = nodes(core).find((n) => n.primitive === 'Custom')!;
    expect(rating.custom?.component).toBe('Rating');
    expect(texts(core)).toContain('Your score: 0');
    core.dispatch({ type: 'vmChange', key: rating.key, prop: 'rating', value: 4 });
    expect(core.state()['$score']).toBe(4);
    expect(texts(core)).toContain('Your score: 4');
  });
});
