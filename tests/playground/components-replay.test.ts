// AC-31: the replays of the demo .riv components play into Core without a key; a turn of Gauge / a press on Rating
// (the host's vmChange) or a mood button (@Set) writes $state and the neighbours recompute.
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
    expect(p).toContain('StatusMascot(mood?:');
  });

  it('gauge-forecast: Gauge beside the KPI over a full-width chart; turning it moves $growth, the KPI and the line', () => {
    const core = played('gauge-forecast');
    expect(core.errors()).toEqual([]);
    expect(sceneProblems(core.layout(600))).toEqual([]);
    const gauge = nodes(core).find((n) => n.primitive === 'Custom')!;
    expect(gauge.custom?.component).toBe('Gauge');
    expect(gauge.props).toMatchObject({ value: 40, label: 'Growth' });
    expect(texts(core)).toEqual(expect.arrayContaining(['Forecast revenue', '$1680k', 'December run-rate', '$140k / mo']));
    // two floors: the chart lies under the Gauge and is wider than half the card
    const chart = nodes(core).find((n) => n.primitive === 'Chart')!;
    expect(chart.rect.y).toBeGreaterThanOrEqual(gauge.rect.y + gauge.rect.h);
    expect(chart.rect.w).toBeGreaterThan(300);
    // the chart (Series read $growth): Chart.chart or the Segment/Dot drawing it
    const plot = () => JSON.stringify(nodes(core).filter((n) => ['Chart', 'Segment', 'Dot'].includes(n.primitive)).map((n) => [n.primitive, n.chart, n.rect]));
    const before = plot();
    expect(before).not.toBe('[]');
    core.dispatch({ type: 'vmChange', key: gauge.key, prop: 'value', value: 75 });
    expect(plot()).not.toBe(before);
    expect(core.state()['$growth']).toBe(75);
    expect(texts(core)).toEqual(expect.arrayContaining(['$2100k', '$175k / mo']));
    expect(texts(core)).not.toContain('$1680k');
  });

  it('rating-feedback: a press on a star writes $score, the reaction follows', () => {
    const core = played('rating-feedback');
    expect(core.errors()).toEqual([]);
    const rating = nodes(core).find((n) => n.primitive === 'Custom')!;
    expect(rating.custom?.component).toBe('Rating');
    expect(rating.props).toMatchObject({ label: 'Rating' });
    expect(texts(core)).toContain('Tap a star to rate');
    core.dispatch({ type: 'vmChange', key: rating.key, prop: 'rating', value: 4 });
    expect(core.state()['$score']).toBe(4);
    expect(texts(core)).toContain('4 / 5 · Great!');
    core.dispatch({ type: 'vmChange', key: rating.key, prop: 'rating', value: 5 });
    expect(texts(core)).toContain('5 / 5 · Excellent!');
  });

  it('status-mascot: each mood button sets $mood, the mascot and the primary button follow', () => {
    const core = played('status-mascot');
    expect(core.errors()).toEqual([]);
    expect(sceneProblems(core.layout(600))).toEqual([]);
    const mascot = () => nodes(core).find((n) => n.primitive === 'Custom')!;
    expect(mascot().custom?.component).toBe('StatusMascot');
    expect(mascot().props).toMatchObject({ mood: 'idle' });
    const button = (label: string) => nodes(core).find((n) => n.primitive === 'Button' && n.props.label === label)!;
    expect(['Idle', 'Happy', 'Thinking', 'Alert'].map((l) => button(l)?.props.label)).toEqual(['Idle', 'Happy', 'Thinking', 'Alert']);
    for (const label of ['Happy', 'Thinking', 'Alert', 'Idle']) {
      const mood = label.toLowerCase();
      core.dispatch({ type: 'click', key: button(label).key });
      expect(core.state()['$mood']).toBe(mood);
      expect(button(label).props.variant).toBe('primary');
      expect(button(label === 'Idle' ? 'Happy' : 'Idle').props.variant).toBe('secondary');
      expect(mascot().props).toMatchObject({ mood });
      expect(texts(core)).toContain(`Mood: ${mood}`);
    }
  });
});
