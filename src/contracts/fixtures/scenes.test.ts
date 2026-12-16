import { describe, expect, it } from 'vitest';
import { sceneProblems } from '../index';
import { scenes, streamFrames } from './index';

// AC-0.8: не меньше 4 сцен (стрим с призраками, 300 узлов, форма с Input и Slider, график) годны как Scene.
describe('JSON-сцены контракта v0', () => {
  const all = { ...scenes, ...Object.fromEntries(streamFrames.map((s, i) => [`stream${i + 1}`, s])) };

  it.each(Object.entries(all))('%s — корректная Scene', (_name, scene) => {
    expect(sceneProblems(scene)).toEqual([]);
  });

  it('набор покрывает AC-0.8', () => {
    const prims = (s: { nodes: { primitive: string }[] }) => new Set(s.nodes.map((n) => n.primitive));
    expect(scenes.nodes300.nodes).toHaveLength(300);
    expect([...prims(scenes.form)]).toEqual(expect.arrayContaining(['Input', 'Slider']));
    expect([...prims(scenes.chart)]).toEqual(expect.arrayContaining(['Bar', 'Segment', 'Arc']));
    expect(prims(streamFrames[0]!).has('Ghost')).toBe(true);
    expect(prims(streamFrames.at(-1)!).has('Ghost')).toBe(false);
  });

  it('стрим: ключ не меняет примитив и не пропадает, кроме призрака → узлы с тем же префиксом', () => {
    const primitiveOf = new Map<string, string>();
    streamFrames.forEach((frame, i) => {
      const keys = new Set(frame.nodes.map((n) => n.key));
      for (const n of frame.nodes) {
        expect(primitiveOf.get(n.key) ?? n.primitive, n.key).toBe(n.primitive);
        primitiveOf.set(n.key, n.primitive);
      }
      for (const prev of streamFrames[i - 1]?.nodes ?? []) {
        if (keys.has(prev.key)) continue;
        expect(prev.primitive, `${prev.key} пропал`).toBe('Ghost');
        const id = prev.key.replace(/\/~ghost$/, '');
        expect([...keys].some((k) => k === id || k.startsWith(`${id}/`)), id).toBe(true);
      }
    });
  });

  it('sceneProblems ловит битую сцену', () => {
    const bad = { width: 10, height: 10, nodes: [
      { key: 'a', primitive: 'Nope', rect: { x: 0, y: 0, w: 1, h: 1 }, z: 0, props: {} },
      { key: 'a', primitive: 'Text', rect: { x: 0, y: 0, w: 1 }, z: 0, props: { text: null } },
    ] };
    expect(sceneProblems(bad)).toHaveLength(4);
  });
});
