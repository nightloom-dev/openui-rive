import { describe, expect, it } from 'vitest';
import { sceneProblems } from '../../src/contracts/index';
import { layoutScene, stubKit } from '../../src/modules/core/layout/index';
import type { SceneNode } from '../../src/contracts/index';
import type { VNode } from '../../src/modules/core/types';

const kit = stubKit();
const run = (root: VNode | null, width = 400, k = kit) => {
  const r = layoutScene(root, width, k);
  expect(sceneProblems(r.scene)).toEqual([]);
  return r;
};
const box = (id: string, style: VNode['style'], extra: Partial<VNode> = {}): VNode => ({ id, primitive: 'Surface', style, ...extra });
const rects = (root: VNode, width = 400) => run(root, width).scene.nodes.map((n) => n.rect);

describe('layoutScene', () => {
  it('пустой root', () => {
    expect(run(null, 300).scene).toEqual({ width: 300, height: 0, nodes: [] });
  });

  it('column, gap и pad в единицах space; ширина корня = width', () => {
    const { scene } = run(box('', { pad: 1, gap: 1 }, { children: [box('a', { h: 2 }), box('b', { h: 3 })] }));
    expect(scene.nodes.map((n) => n.rect)).toEqual([
      { x: 0, y: 0, w: 400, h: 8 + 16 + 8 + 24 + 8 },
      { x: 8, y: 8, w: 384, h: 16 },
      { x: 8, y: 32, w: 384, h: 24 },
    ]);
    expect(scene.height).toBe(64);
  });

  it('row, grow, %, px', () => {
    const r = rects(box('', { dir: 'row' }, { children: [box('a', { w: '25%', h: '10px' }), box('b', { grow: 1, h: 1 }), box('c', { w: '40px', h: 1 })] }));
    expect(r[1]).toEqual({ x: 0, y: 0, w: 100, h: 10 });
    expect(r[2]).toEqual({ x: 100, y: 0, w: 260, h: 8 });
    expect(r[3]).toEqual({ x: 360, y: 0, w: 40, h: 8 });
  });

  it('wrap переносит детей', () => {
    const r = rects(box('', { dir: 'row', wrap: true }, { children: [box('a', { w: 20, h: 1 }), box('b', { w: 20, h: 1 }), box('c', { w: 20, h: 1 })] }), 400);
    expect(r[3]!.y).toBe(8);
    expect(r[3]!.x).toBe(0);
  });

  it('absolute: true заполняет родителя, объект — отступы; aspect', () => {
    const r = rects(box('', { h: 10 }, { children: [box('f', { absolute: true }), box('o', { absolute: { top: 1, left: 2 }, w: 1, h: 1 }), box('s', { w: '50%', aspect: 2 })] }));
    expect(r[1]).toEqual({ x: 0, y: 0, w: 400, h: 80 });
    expect(r[2]).toEqual({ x: 16, y: 8, w: 8, h: 8 });
    expect(r[3]).toEqual({ x: 0, y: 0, w: 200, h: 100 });
  });

  it('align/justify/self', () => {
    const r = rects(box('', { h: 10, align: 'center', justify: 'end' }, { children: [box('a', { w: 5, h: 1 })] }));
    expect(r[1]).toEqual({ x: 180, y: 72, w: 40, h: 8 });
  });

  it('текстовый лист: при меньшей ширине высота растёт', () => {
    const leaf: VNode = { id: 't', text: { style: 'body', text: 'x'.repeat(60) }, primitive: 'Text' };
    const wide = run(leaf, 1000).scene.nodes[0]!.rect;
    const narrow = run(leaf, 200).scene.nodes[0]!.rect;
    expect(narrow.h).toBeGreaterThan(wide.h);
    expect(wide.h).toBeCloseTo(16 * 1.4, 2);
  });

  it('ключи: owner, вложенный owner, пустые id, дедупликация', () => {
    const { scene } = run(box('', undefined, { owner: 'a', children: [
      box('x', undefined, { children: [box('', undefined), box('y', undefined)] }),
      box('x', undefined, { owner: 'b', children: [box('z', undefined)] }),
      box('w', undefined, { owner: 'b' }),
    ] }));
    expect(scene.nodes.map((n) => n.key)).toEqual(['a', 'a/x', 'a/x#2', 'a/x/y', 'b', 'b/z', 'b#2']);
  });

  it('без owner — префикс root; контейнеры без primitive не в сцене', () => {
    const { scene } = run({ id: '', children: [box('k', undefined)] });
    expect(scene.nodes.map((n) => n.key)).toEqual(['root/k']);
  });

  it('порядок обхода и z = глубина по primitive-предкам; props/role/label', () => {
    const { scene } = run(box('', undefined, { children: [
      { id: 'c', children: [box('in', undefined, { props: { v: 1 }, role: 'button', label: 'L' })] },
      box('n', undefined, { children: [box('d', undefined)] }),
    ] }));
    expect(scene.nodes.map((n) => [n.key, n.z])).toEqual([['root', 0], ['root/c/in', 1], ['root/n', 1], ['root/n/d', 2]]);
    expect(scene.nodes[1]!).toMatchObject({ props: { v: 1 }, role: 'button', label: 'L' });
    expect(scene.nodes[0]!.props).toEqual({});
  });

  it('clip: потомкам абсолютный rect, вложенные пересекаются', () => {
    const { scene } = run(box('', { pad: 1 }, { children: [
      box('c', { h: 10, w: 20 }, { clip: true, children: [box('i', { w: 100, h: 1 }, { clip: true, children: [box('j', { h: 1 })] })] }),
    ] }));
    const [, c, i, j] = scene.nodes as [never, SceneNode, SceneNode, SceneNode];
    expect(c.clip).toBeUndefined();
    expect(i.clip).toEqual(c.rect);
    expect(j.clip).toEqual({ x: 8, y: 8, w: 160, h: 8 });
  });

  it('handlers по ключу только для узлов с on', () => {
    const on = { click() {} };
    const { handlers } = run(box('', undefined, { owner: 'r', children: [box('b', undefined, { on }), box('c', undefined)] }));
    expect([...handlers.keys()]).toEqual(['r/b']);
    expect(handlers.get('r/b')).toBe(on);
  });

  it('AC-7: токены меняют rect того же дерева', () => {
    const tree = box('', { pad: 1, gap: 1 }, { children: [box('a', { h: 2 }), { id: 't', primitive: 'Text', text: { style: 'body', text: 'hello world' } }] });
    const a = run(tree, 400, stubKit()).scene.nodes.map((n) => n.rect);
    const b = run(tree, 400, stubKit({ space: 12, textScale: 1.5 })).scene.nodes.map((n) => n.rect);
    expect(b).not.toEqual(a);
    expect(b[1]!.h).toBe(24);
  });
});
