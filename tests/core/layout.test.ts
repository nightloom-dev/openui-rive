import Yoga from 'yoga-layout';
import { describe, expect, it, vi } from 'vitest';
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

  it('textScale сам меняет высоту текста; кеш measure не живёт между вызовами', () => {
    const leaf: VNode = { id: 't', primitive: 'Text', text: { style: 'body', text: 'hello' } };
    const h1 = run(leaf, 400, stubKit({ textScale: 1 })).scene.nodes[0]!.rect.h;
    const h2 = run(leaf, 400, stubKit({ textScale: 1.5 })).scene.nodes[0]!.rect.h;
    expect(h2).toBeCloseTo(h1 * 1.5, 5);
  });

  it('Yoga-узлы освобождаются: число free = числу create, в т.ч. при исключении', () => {
    const probe = Yoga.Node.create();
    const free = vi.spyOn(Object.getPrototypeOf(probe) as { free(): void }, 'free');
    probe.free();
    free.mockClear();
    const create = vi.spyOn(Yoga.Node, 'create');
    const tree = box('', undefined, { children: [box('a', { h: 1 }), { id: 't', primitive: 'Text', text: { style: 'body', text: 'x' } }] });
    run(tree);
    expect(free.mock.calls.length).toBe(create.mock.calls.length);
    expect(create.mock.calls.length).toBe(3);
    create.mockClear(); free.mockClear();
    const bad = { ...kit, measure: () => { throw new Error('boom'); } };
    expect(() => layoutScene(tree, 400, bad)).toThrow('boom');
    expect(create.mock.calls.length).toBe(3);
    expect(free.mock.calls.length).toBe(3);
    create.mockClear(); free.mockClear();
    const badTree = box('', undefined, { children: [box('a', undefined), { id: 'x', style: { pad: 1 }, children: [null as unknown as VNode] }] });
    expect(() => layoutScene(badTree, 400, kit)).toThrow();
    expect(free.mock.calls.length).toBe(create.mock.calls.length);
    create.mockRestore(); free.mockRestore();
  });

  it('узел с text и children: text игнорируется, не падает', () => {
    const { scene } = run(box('', undefined, { text: { style: 'body', text: 'zzz' }, children: [box('a', { h: 1 })] }));
    expect(scene.nodes.map((n) => n.rect.h)).toEqual([8, 8]);
  });

  it('handlers по дедуплицированному ключу', () => {
    const on1 = { click() {} }, on2 = { click() {} };
    const { handlers } = run({ id: '', children: [box('b', undefined, { on: on1 }), box('b', undefined, { on: on2 })] });
    expect(handlers.get('root/b')).toBe(on1);
    expect(handlers.get('root/b#2')).toBe(on2);
  });

  it('дедупликация не даёт дубль с id вида a#2; owner "" = нет owner', () => {
    const { scene } = run({ id: '', children: [box('a', undefined), box('a#2', undefined), box('a', undefined), box('q', undefined, { owner: '' })] });
    expect(scene.nodes.map((n) => n.key)).toEqual(['root/a', 'root/a#2', 'root/a#3', 'root/q']);
  });

  it('контейнер {id:""} с primitive-ребёнком {id:""} не даёт #2', () => {
    const { scene } = run({ id: '', children: [box('', undefined)] });
    expect(scene.nodes.map((n) => n.key)).toEqual(['root']);
  });

  it('округление до 0.01', () => {
    const third = (id: string) => box(id, { grow: 1, h: 1 });
    const r = rects(box('', { dir: 'row' }, { children: [third('a'), third('b'), third('c')] }), 100);
    expect(r.slice(1).map((x) => [x.x, x.w])).toEqual([[0, 33.33], [33.33, 33.33], [66.67, 33.33]]);
  });

  it('pad [v, h] и self', () => {
    const r = rects(box('', { pad: [1, 2] }, { children: [box('a', { h: 1 })] }));
    expect(r[1]).toMatchObject({ x: 16, y: 8 });
    const s = rects(box('', { align: 'start' }, { children: [box('a', { w: 5, h: 1, self: 'end' }), box('b', { w: 5, h: 1 })] }));
    expect(s[1]!.x).toBe(360);
    expect(s[2]!.x).toBe(0);
  });

  it('minW/minH/maxW/shrink/justify between', () => {
    const r = rects(box('', { dir: 'row', justify: 'between', align: 'start', h: 10 }, { children: [
      box('a', { minW: 10, minH: 4 }), box('b', { w: 500, maxW: '50px', h: 1 }),
    ] }));
    expect(r[1]).toMatchObject({ x: 0, w: 80, h: 32 });
    expect(r[2]).toMatchObject({ x: 350, w: 50 });
    const sh = rects(box('', { dir: 'row' }, { children: [box('a', { w: 300, h: 1, shrink: 1 }), box('b', { w: 300, h: 1, shrink: 1 })] }));
    expect(sh[1]!.w).toBe(200);
  });

  it('корень: ширина = width, несмотря на style.w', () => {
    expect(run(box('', { w: 10, h: 1 }), 300).scene.nodes[0]!.rect.w).toBe(300);
  });

  it('вложенный clip без дробного шума', () => {
    const { scene } = run(box('', undefined, { children: [box('c', { w: '33.3333%', h: 1 }, { clip: true, children: [box('d', { h: 1 }, { clip: true, children: [box('e', { h: 1 })] })] })] }));
    const e = scene.nodes[3]!.clip!;
    for (const v of Object.values(e)) expect(Math.round(v * 100) / 100).toBe(v);
  });
});

describe('stubKit', () => {
  it('токены по умолчанию и размеры шрифтов', () => {
    const k = stubKit();
    expect(k.tokens).toEqual({ space: 8, radius: 8, textScale: 1, springStiffness: 170, springDamping: 26, enterStagger: 30 });
    const sizes = { h1: 32, h2: 24, h3: 20, body: 16, label: 14, caption: 12, code: 14, Button: 14 };
    for (const [style, size] of Object.entries(sizes)) expect(k.measure(style, 'x', Infinity).h / 1.4).toBeCloseTo(size, 5);
    expect(k.measure('body', 'abcdefghij', Infinity).w).toBeCloseTo(10 * 16 * 0.55, 5);
    expect(stubKit({ space: 4 }).tokens.space).toBe(4);
  });
});
