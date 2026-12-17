import { describe, expect, it } from 'vitest';
import type { Scene } from '../../contracts';
import { scenes, streamFrames } from '../../contracts/fixtures';
import { drawScene } from './canvas2d';

type Call = [string, ...unknown[]];

/** Canvas context mock: records method calls and style assignments. */
function recorder() {
  const calls: Call[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (_, name: string) => (...args: unknown[]) => void calls.push([name, ...args]),
    set: (_, name: string, v) => (calls.push(['set:' + name, v]), true),
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}

const draw = (scene: Scene) => {
  const r = recorder();
  drawScene(r.ctx, scene);
  return r.calls;
};

describe('drawScene', () => {
  const all: [string, Scene][] = [
    ...Object.entries(scenes),
    ...streamFrames.map((s, i): [string, Scene] => [`stream ${i}`, s]),
  ];

  it.each(all)('%s: draws every node with balanced save/restore', (_, scene) => {
    const calls = draw(scene);
    const n = (name: string) => calls.filter((c) => c[0] === name).length;
    expect(n('strokeRect')).toBe(scene.nodes.length);
    expect(n('save')).toBe(scene.nodes.length);
    expect(n('restore')).toBe(n('save'));
  });

  it('sorts by z, preserving node order on ties', () => {
    const node = (key: string, z: number) => ({ key, primitive: 'Surface' as const, rect: { x: 0, y: 0, w: 5, h: 5 }, z, props: {} });
    const calls = draw({ width: 9, height: 9, nodes: [node('a', 1), node('b', 0), node('c', 1)] });
    const keys = calls.filter((c) => c[0] === 'fillText').map((c) => String(c[1]).split(' ')[1]);
    expect(keys).toEqual(['b', 'a', 'c']);
  });

  it('Custom: centers component name inside the frame', () => {
    const calls = draw({ width: 1, height: 1, nodes: [{ key: 'g', primitive: 'Custom', rect: { x: 0, y: 0, w: 50, h: 30 }, z: 0, props: {}, custom: { component: 'Gauge', artboard: 'Board' } }] });
    expect(calls).toContainEqual(['fillText', 'Gauge', 0, -6]);
    expect(calls).toContainEqual(['set:textAlign', 'center']);
  });

  it('Segment: rotates around rect center inside save/restore', () => {
    const seg = scenes.chart.nodes.find((n) => n.primitive === 'Segment' && n.rotate)!;
    const calls = draw({ width: 1, height: 1, nodes: [seg] });
    const names = calls.map((c) => c[0]);
    expect(calls.find((c) => c[0] === 'translate')!.slice(1)).toEqual([seg.rect.x + seg.rect.w / 2, seg.rect.y + seg.rect.h / 2]);
    expect(calls.find((c) => c[0] === 'rotate')![1]).toBe(seg.rotate);
    expect(names.indexOf('translate')).toBeLessThan(names.indexOf('rotate'));
    expect(names.indexOf('rotate')).toBeLessThan(names.indexOf('strokeRect'));
    const { w, h } = seg.rect;
    expect(calls.find((c) => c[0] === 'strokeRect')!.slice(1)).toEqual([-w / 2, -h / 2, w, h]);
  });

  it('clip: clips in scene coordinates before translate; draws primary text from props', () => {
    const clip = { x: 1, y: 2, w: 3, h: 4 };
    const calls = draw({ width: 1, height: 1, nodes: [{ key: 'k', primitive: 'Text', rect: { x: 10, y: 10, w: 5, h: 5 }, z: 0, clip, props: { text: 'hi' } }] });
    const names = calls.map((c) => c[0]);
    expect(names).toContain('clip');
    expect(calls.find((c) => c[0] === 'rect')!.slice(1)).toEqual([1, 2, 3, 4]);
    expect(names.indexOf('save')).toBeLessThan(names.indexOf('rect'));
    expect(names.indexOf('rect')).toBeLessThan(names.indexOf('clip'));
    expect(names.indexOf('clip')).toBeLessThan(names.indexOf('translate'));
    expect(calls.some((c) => c[0] === 'fillText' && c[1] === 'hi')).toBe(true);
  });

  it('clips labels to node rect width (after outline, before text)', () => {
    const calls = draw({ width: 1, height: 1, nodes: [{ key: 'k', primitive: 'Text', rect: { x: 10, y: 10, w: 5, h: 7 }, z: 0, props: { text: 'long long text' } }] });
    const names = calls.map((c) => c[0]);
    expect(calls.find((c) => c[0] === 'rect')!.slice(1)).toEqual([-2.5, -1e4, 5, 2e4]);
    expect(names[names.lastIndexOf('rect') - 1]).toBe('beginPath'); // otherwise clip unions rects from all previous nodes
    expect(names.indexOf('strokeRect')).toBeLessThan(names.indexOf('clip'));
    expect(names.indexOf('clip')).toBeLessThan(names.indexOf('fillText'));
    expect(names.lastIndexOf('clip')).toBeLessThan(names.indexOf('fillText'));
  });

  it.each([['label'], ['value']])('reads primary text from props.%s', (prop) => {
    const calls = draw({ width: 1, height: 1, nodes: [{ key: 'k', primitive: 'Text', rect: { x: 0, y: 0, w: 5, h: 5 }, z: 0, props: { [prop]: 'main' } }] });
    expect(calls.some((c) => c[0] === 'fillText' && c[1] === 'main')).toBe(true);
  });

  it('does not mutate scene.nodes order', () => {
    const scene = { ...scenes.chart, nodes: [...scenes.chart.nodes].reverse() };
    const before = scene.nodes.map((n) => n.key);
    draw(scene);
    expect(scene.nodes.map((n) => n.key)).toEqual(before);
  });

  it('Icon: draws outline with icon name', () => {
    const icon = { key: 'i', primitive: 'Icon' as const, rect: { x: 0, y: 0, w: 20, h: 20 }, z: 0, props: { name: 'house' } };
    const calls = draw({ width: 30, height: 30, nodes: [icon] });
    expect(calls.filter((c) => c[0] === 'strokeRect')).toHaveLength(1);
    expect(calls.filter((c) => c[0] === 'fillText').map((c) => c[1])).toContain('house');
  });
});
