// Контракт v1 (ADR-0013): списки примитивов и проверка новых полей сцены.
import { describe, expect, it } from 'vitest';
import { HOST_PRIMITIVES, KIT_PRIMITIVES, PRIMITIVES, sceneProblems, type SceneNode } from '../../src/contracts/index';

const node = (extra: Partial<SceneNode>): SceneNode => ({ key: 'a', primitive: 'Surface', rect: { x: 0, y: 0, w: 10, h: 10 }, z: 0, props: {}, ...extra });
const problems = (extra: Partial<SceneNode>, scene: object = {}) => sceneProblems({ width: 100, height: 100, nodes: [node(extra)], ...scene });
const chart = { kind: 'bar' as const, labels: ['a', 'b'], series: [{ name: 's', values: [1, null] }] };

describe('контракт v1', () => {
  it('PRIMITIVES = 21 артборд кита + примитивы хоста', () => {
    expect(KIT_PRIMITIVES).toHaveLength(21);
    expect([...PRIMITIVES]).toEqual([...KIT_PRIMITIVES, ...HOST_PRIMITIVES]);
    expect([...HOST_PRIMITIVES]).toEqual(['Chart', 'Custom', 'Icon']);
  });
  it('Chart годен только с chart, Custom — только с custom', () => {
    expect(problems({ primitive: 'Chart', chart })).toEqual([]);
    expect(problems({ primitive: 'Chart' })).toEqual(['узел "a": chart']);
    expect(problems({ chart })).toEqual(['узел "a": chart']);
    expect(problems({ primitive: 'Chart', chart: { ...chart, kind: 'pie' as never } })).toEqual(['узел "a": chart']);
    expect(problems({ primitive: 'Chart', chart: { ...chart, series: [{ name: 's', values: [NaN] }] } })).toEqual(['узел "a": chart']);
    expect(problems({ primitive: 'Custom', custom: { component: 'Gauge', artboard: 'Gauge' } })).toEqual([]);
    expect(problems({ primitive: 'Custom' })).toEqual(['узел "a": custom']);
    expect(problems({ custom: { component: 'Gauge', artboard: 'Gauge' } })).toEqual(['узел "a": custom']);
    expect(problems({ primitive: 'Icon', props: { name: 'check' } })).toEqual([]);
  });
  it('justPatched и stream.phase проверяются, без них сцена годна', () => {
    expect(problems({})).toEqual([]);
    expect(problems({ justPatched: true }, { stream: { phase: 'streaming', patchedKeys: ['a'] } })).toEqual([]);
    expect(problems({ justPatched: 1 as never })).toEqual(['узел "a": justPatched']);
    expect(problems({}, { stream: { phase: 'done' } })).toEqual(['stream.phase']);
  });
});
