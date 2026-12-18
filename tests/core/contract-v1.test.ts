// Contract v1: primitive lists and validation of scene fields.
import { describe, expect, it } from 'vitest';
import { HOST_PRIMITIVES, KIT_PRIMITIVES, PRIMITIVES, sceneProblems, type SceneNode } from '../../src/contracts/index';

const node = (extra: Partial<SceneNode>): SceneNode => ({ key: 'a', primitive: 'Surface', rect: { x: 0, y: 0, w: 10, h: 10 }, z: 0, props: {}, ...extra });
const problems = (extra: Partial<SceneNode>, scene: object = {}) => sceneProblems({ width: 100, height: 100, nodes: [node(extra)], ...scene });
const chart = { kind: 'bar' as const, labels: ['a', 'b'], series: [{ name: 's', values: [1, null] }] };

describe('contract v1', () => {
  it('PRIMITIVES = 21 kit artboards + host primitives', () => {
    expect(KIT_PRIMITIVES).toHaveLength(21);
    expect([...PRIMITIVES]).toEqual([...KIT_PRIMITIVES, ...HOST_PRIMITIVES]);
    expect([...HOST_PRIMITIVES]).toEqual(['Chart', 'Custom', 'Icon']);
  });
  it('Chart requires chart payload, Custom requires custom payload', () => {
    expect(problems({ primitive: 'Chart', chart })).toEqual([]);
    expect(problems({ primitive: 'Chart' })).toEqual(['node "a": chart']);
    expect(problems({ chart })).toEqual(['node "a": chart']);
    expect(problems({ primitive: 'Chart', chart: { ...chart, kind: 'pie' as never } })).toEqual(['node "a": chart']);
    expect(problems({ primitive: 'Chart', chart: { ...chart, series: [{ name: 's', values: [NaN] }] } })).toEqual(['node "a": chart']);
    expect(problems({ primitive: 'Custom', custom: { component: 'Gauge', artboard: 'Gauge' } })).toEqual([]);
    expect(problems({ primitive: 'Custom' })).toEqual(['node "a": custom']);
    expect(problems({ custom: { component: 'Gauge', artboard: 'Gauge' } })).toEqual(['node "a": custom']);
    expect(problems({ primitive: 'Icon', props: { name: 'check' } })).toEqual([]);
  });
  it('justPatched and stream.phase are validated; scene is valid without them', () => {
    expect(problems({})).toEqual([]);
    expect(problems({ justPatched: true }, { stream: { phase: 'streaming', patchedKeys: ['a'] } })).toEqual([]);
    expect(problems({ justPatched: 1 as never })).toEqual(['node "a": justPatched']);
    expect(problems({}, { stream: { phase: 'done' } })).toEqual(['stream.phase']);
  });
});
