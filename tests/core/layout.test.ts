import Yoga from 'yoga-layout';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sceneProblems } from '../../src/contracts/index';
import { layoutScene, stubKit } from '../../src/modules/core/layout/index';
import type { SceneNode } from '../../src/contracts/index';
import type { VNode } from '../../src/modules/core/types';

const kit = stubKit();
const r2 = (v: number) => Math.round(v * 100) / 100;
const run = (root: VNode | null, width = 400, k = kit) => {
  const r = layoutScene(root, width, k);
  expect(sceneProblems(r.scene)).toEqual([]);
  return r;
};
const box = (id: string, style: VNode['style'], extra: Partial<VNode> = {}): VNode => ({ id, primitive: 'Surface', style, ...extra });
const rects = (root: VNode, width = 400) => run(root, width).scene.nodes.map((n) => n.rect);

describe('layoutScene', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('null root', () => {
    expect(run(null, 300).scene).toEqual({ width: 300, height: 0, nodes: [] });
  });

  it('column, gap and pad in space units; root width equals width', () => {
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

  it('wrap moves overflowing children to next line', () => {
    const r = rects(box('', { dir: 'row', wrap: true }, { children: [box('a', { w: 20, h: 1 }), box('b', { w: 20, h: 1 }), box('c', { w: 20, h: 1 })] }), 400);
    expect(r[3]!.y).toBe(8);
    expect(r[3]!.x).toBe(0);
  });

  it('absolute: true fills parent, object sets insets; aspect ratio', () => {
    const r = rects(box('', { h: 10 }, { children: [box('f', { absolute: true }), box('o', { absolute: { top: 1, left: 2 }, w: 1, h: 1 }), box('s', { w: '50%', aspect: 2 })] }));
    expect(r[1]).toEqual({ x: 0, y: 0, w: 400, h: 80 });
    expect(r[2]).toEqual({ x: 16, y: 8, w: 8, h: 8 });
    expect(r[3]).toEqual({ x: 0, y: 0, w: 200, h: 100 });
  });

  it('align/justify/self', () => {
    const r = rects(box('', { h: 10, align: 'center', justify: 'end' }, { children: [box('a', { w: 5, h: 1 })] }));
    expect(r[1]).toEqual({ x: 180, y: 72, w: 40, h: 8 });
  });

  it('text leaf: narrower width increases height', () => {
    const leaf: VNode = { id: 't', text: { style: 'body', text: 'x'.repeat(60) }, primitive: 'Text' };
    const wide = run(leaf, 1000).scene.nodes[0]!.rect;
    const narrow = run(leaf, 200).scene.nodes[0]!.rect;
    expect(narrow.h).toBeGreaterThan(wide.h);
    expect(wide.h).toBeCloseTo(16 * 1.4, 2);
  });

  it('keys: owner, nested owner, empty ids, deduplication', () => {
    const { scene } = run(box('', undefined, { owner: 'a', children: [
      box('x', undefined, { children: [box('', undefined), box('y', undefined)] }),
      box('x', undefined, { owner: 'b', children: [box('z', undefined)] }),
      box('w', undefined, { owner: 'b' }),
    ] }));
    expect(scene.nodes.map((n) => n.key)).toEqual(['a', 'a/x', 'a/x#2', 'a/x/y', 'b', 'b/z', 'b#2']);
  });

  it('without owner defaults to root prefix; primitive-less containers are excluded from scene', () => {
    const { scene } = run({ id: '', children: [box('k', undefined)] });
    expect(scene.nodes.map((n) => n.key)).toEqual(['root/k']);
  });

  it('traversal order and z equal depth of primitive ancestors; props/role/label', () => {
    const { scene } = run(box('', undefined, { children: [
      { id: 'c', children: [box('in', undefined, { props: { v: 1 }, role: 'button', label: 'L' })] },
      box('n', undefined, { children: [box('d', undefined)] }),
    ] }));
    expect(scene.nodes.map((n) => [n.key, n.z])).toEqual([['root', 0], ['root/c/in', 1], ['root/n', 1], ['root/n/d', 2]]);
    expect(scene.nodes[1]!).toMatchObject({ props: { v: 1 }, role: 'button', label: 'L' });
    expect(scene.nodes[0]!.props).toEqual({});
  });

  it('clip: descendants get absolute rect, nested clips intersect', () => {
    const { scene } = run(box('', { pad: 1 }, { children: [
      box('c', { h: 10, w: 20 }, { clip: true, children: [box('i', { w: 100, h: 1 }, { clip: true, children: [box('j', { h: 1 })] })] }),
    ] }));
    const [, c, i, j] = scene.nodes as [never, SceneNode, SceneNode, SceneNode];
    expect(c.clip).toBeUndefined();
    expect(i.clip).toEqual(c.rect);
    expect(j.clip).toEqual({ x: 8, y: 8, w: 160, h: 8 });
  });

  it('handlers map stores only nodes with on handlers', () => {
    const on = { click() {} };
    const { handlers } = run(box('', undefined, { owner: 'r', children: [box('b', undefined, { on }), box('c', undefined)] }));
    expect([...handlers.keys()]).toEqual(['r/b']);
    expect(handlers.get('r/b')).toBe(on);
  });

  it('kit tokens change rects of the same tree', () => {
    const tree = box('', { pad: 1, gap: 1 }, { children: [box('a', { h: 2 }), { id: 't', primitive: 'Text', text: { style: 'body', text: 'hello world' } }] });
    const a = run(tree, 400, stubKit()).scene.nodes.map((n) => n.rect);
    const b = run(tree, 400, stubKit({ space: 12, textScale: 1.5 })).scene.nodes.map((n) => n.rect);
    expect(b).not.toEqual(a);
    expect(b[1]!.h).toBe(24);
  });

  it('textScale scales text height; measure cache is not persisted across calls', () => {
    const leaf: VNode = { id: 't', primitive: 'Text', text: { style: 'body', text: 'hello' } };
    const h1 = run(leaf, 400, stubKit({ textScale: 1 })).scene.nodes[0]!.rect.h;
    const h2 = run(leaf, 400, stubKit({ textScale: 1.5 })).scene.nodes[0]!.rect.h;
    expect(h2).toBeCloseTo(h1 * 1.5, 5);
  });

  it('Yoga nodes are freed: free count matches create count even on throw', () => {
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

  it('node with both text and children ignores text without crashing', () => {
    const { scene } = run(box('', undefined, { text: { style: 'body', text: 'zzz' }, children: [box('a', { h: 1 })] }));
    expect(scene.nodes.map((n) => n.rect.h)).toEqual([8, 8]);
  });

  it('handlers keyed by deduplicated node key', () => {
    const on1 = { click() {} }, on2 = { click() {} };
    const { handlers } = run({ id: '', children: [box('b', undefined, { on: on1 }), box('b', undefined, { on: on2 })] });
    expect(handlers.get('root/b')).toBe(on1);
    expect(handlers.get('root/b#2')).toBe(on2);
  });

  it('deduplication avoids collision with explicit a#2 id; empty owner equals no owner', () => {
    const { scene } = run({ id: '', children: [box('a', undefined), box('a#2', undefined), box('a', undefined), box('q', undefined, { owner: '' })] });
    expect(scene.nodes.map((n) => n.key)).toEqual(['root/a', 'root/a#2', 'root/a#3', 'root/q']);
  });

  it('container {id:""} wrapping primitive child {id:""} does not add #2', () => {
    const { scene } = run({ id: '', children: [box('', undefined)] });
    expect(scene.nodes.map((n) => n.key)).toEqual(['root']);
  });

  it('rounds coordinates to 0.01', () => {
    const third = (id: string) => box(id, { grow: 1, h: 1 });
    const r = rects(box('', { dir: 'row' }, { children: [third('a'), third('b'), third('c')] }), 100);
    expect(r.slice(1).map((x) => [x.x, x.w])).toEqual([[0, 33.33], [33.33, 33.33], [66.67, 33.33]]);
  });

  it('pad [v, h] and align-self', () => {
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

  it('root width equals layout width regardless of style.w', () => {
    expect(run(box('', { w: 10, h: 1 }), 300).scene.nodes[0]!.rect.w).toBe(300);
  });

  it('nested clip intersection is rounded (r2 in intersect)', () => {
    const { scene } = run(box('', { h: '0.6px' }, { clip: true, children: [
      box('c', { absolute: { top: '0.2px', left: 0, right: 0 }, h: 1 }, { clip: true, children: [box('d', { h: 1 })] }),
    ] }));
    expect(scene.nodes[2]!.clip).toEqual({ x: 0, y: 0.2, w: 400, h: 0.4 });
  });

  describe('line / at / overlay', () => {
    const parent = (children: VNode[], style: VNode['style'] = { w: '200px', h: '100px' }) => box('', style, { children });
    const seg = (line: VNode['line'], style?: VNode['style']): VNode => ({ id: 's', primitive: 'Segment', line, style });
    const find = (scene: { nodes: SceneNode[] }, key: string) => scene.nodes.find((n) => n.key === key)!;

    it('line (0,1)->(1,0) in 200x100: length, center, rotate', () => {
      const n = find(run(parent([seg([0, 1, 1, 0])]), 200).scene, 'root/s');
      expect(n.rect.w).toBeCloseTo(223.61, 2);
      expect(n.rect.h).toBe(2);
      expect(n.rect.x + n.rect.w / 2).toBeCloseTo(100, 1);
      expect(n.rect.y + n.rect.h / 2).toBeCloseTo(50, 2);
      expect(n.rotate).toBe(-0.4636);
    });

    it('segment >= 300 px: endpoints from rect and rotate match target within 0.1 px', () => {
      const W = 400, H = 300;
      for (const [a, b] of [[[0, 0], [1, 1]], [[0.03, 0.9], [0.97, 0.12]], [[0, 0.5], [0.77, 0.11]]] as const) {
        const n = find(run(parent([seg([a[0], a[1], b[0], b[1]])], { w: `${W}px`, h: `${H}px` }), W).scene, 'root/s');
        expect(n.rect.w).toBeGreaterThanOrEqual(300);
        const cx = n.rect.x + n.rect.w / 2, cy = n.rect.y + n.rect.h / 2;
        const dx = (n.rect.w / 2) * Math.cos(n.rotate!), dy = (n.rect.w / 2) * Math.sin(n.rotate!);
        expect(Math.abs(cx - dx - a[0] * W)).toBeLessThan(0.1);
        expect(Math.abs(cy - dy - a[1] * H)).toBeLessThan(0.1);
        expect(Math.abs(cx + dx - b[0] * W)).toBeLessThan(0.1);
        expect(Math.abs(cy + dy - b[1] * H)).toBeLessThan(0.1);
      }
    });

    it('horizontal, vertical, and zero-length segments; style.h', () => {
      const { scene } = run(parent([seg([0, 0.5, 1, 0.5], { h: '4px' }), seg([0.5, 0, 0.5, 1]), seg([0.25, 0.25, 0.25, 0.25])].map((v, i) => ({ ...v, id: `s${i}` }))), 200);
      const [h, v, z] = ['s0', 's1', 's2'].map((k) => find(scene, `root/${k}`));
      expect(h!.rect).toEqual({ x: 0, y: 48, w: 200, h: 4 });
      expect(h!.rotate).toBe(0);
      expect(v!.rect.w).toBe(100);
      expect(v!.rect.x + 50).toBe(100);
      expect(v!.rect.y + 1).toBe(50);
      expect(v!.rotate).toBeCloseTo(Math.PI / 2, 2);
      expect(z!.rect.w).toBe(0);
      expect(z!.rotate).toBe(0);
    });

    it('normalized coords relative to parent content-box (with padding); out-of-flow does not shift siblings', () => {
      const inner = box('in', { pad: 1, w: '100px', h: '100px' }, { children: [seg([0, 0, 1, 0]), box('after', { h: '10px' })] });
      const { scene } = run(parent([{ id: 'sp', style: { h: '30px' } }, inner]), 200);
      expect(find(scene, 'root/in/s').rect).toEqual({ x: 8, y: 37, w: 84, h: 2 });
      expect(find(scene, 'root/in/after').rect.y).toBe(38);
    });

    it('at: centered at point, default 1 unit size, style.w/h, children inside', () => {
      const dot = (at: VNode['at'], style?: VNode['style'], children?: VNode[]): VNode => ({ id: 'd', primitive: 'Dot', at, style, children });
      const a = find(run(parent([dot([0.5, 0.25])]), 200).scene, 'root/d');
      expect(a.rect).toEqual({ x: 96, y: 21, w: 8, h: 8 });
      const b = run(parent([dot([1, 1], { w: '10px', h: '20px' }, [box('k', { absolute: true })])]), 200).scene;
      expect(find(b, 'root/d').rect).toEqual({ x: 195, y: 90, w: 10, h: 20 });
      expect(find(b, 'root/d/k').rect).toEqual({ x: 195, y: 90, w: 10, h: 20 });
      expect(find(b, 'root/d').rotate).toBeUndefined();
    });

    it('NaN coordinates: node skipped without shifting sibling keys', () => {
      const { scene } = run(parent([seg([0, 0, NaN, 1]), { id: 'd', primitive: 'Dot', at: [0.5, Infinity] }, box('ok', { h: 1 })]), 200);
      expect(scene.nodes.map((n) => n.key)).toEqual(['root', 'root/ok']);
    });

    it('keys and handlers for line/at/overlay match standard nodes in traversal order', () => {
      const on = { click() {} };
      const { scene, handlers } = run(parent([
        { id: 'm', primitive: 'Surface', overlay: true, on },
        { id: 'm', primitive: 'Surface', at: [0.5, 0.5], on: { click() {} } },
        box('z', undefined),
      ]), 200);
      expect(scene.nodes.map((n) => n.key)).toEqual(['root', 'root/m', 'root/m#2', 'root/z']);
      expect(handlers.get('root/m')).toBe(on);
      expect(handlers.has('root/m#2')).toBe(true);
    });

    it('overlay extending below page increases scene.height; shorter or absent keeps page height', () => {
      const tall = box('m', { h: '300px', absolute: { top: 0, left: 0, right: 0 } }, { overlay: true });
      const short = box('m', { h: '20px' }, { overlay: true });
      expect(run(parent([tall]), 200).scene.height).toBe(300);
      const offset = box('m', { h: '300px', absolute: { top: '50px', left: 0, right: 0 } }, { overlay: true });
      expect(run(parent([offset]), 200).scene.height).toBe(350);
      expect(run(parent([short]), 200).scene.height).toBe(100);
      expect(run(parent([box('a', { h: '10px' })]), 200).scene.height).toBe(100);
    });

    it('overlay: positioned from scene root, highest z, ignores ancestor clip, applies own clip', () => {
      const modal = box('m', undefined, { overlay: true, children: [
        box('body', { w: '50px', h: '20px', pad: 0 }, { clip: true, children: [box('t', { h: '30px' })] }),
      ] });
      const clipped = box('c', { w: '80px', h: '40px', pad: 1 }, { clip: true, children: [modal, box('plain', { h: '10px' })] });
      const { scene } = run(parent([{ id: 'sp', style: { h: '30px' } }, clipped]), 200);
      const m = find(scene, 'root/c/m'), body = find(scene, 'root/c/m/body'), t = find(scene, 'root/c/m/body/t');
      expect(m.rect).toEqual({ x: 0, y: 0, w: 200, h: 100 });
      expect(m.clip).toBeUndefined();
      expect(m.z).toBeGreaterThan(Math.max(...scene.nodes.filter((n) => !n.key.startsWith('root/c/m')).map((n) => n.z)));
      expect(body.z).toBe(m.z + 1);
      expect(t.z).toBe(m.z + 2);
      expect(body.clip).toBeUndefined();
      expect(t.clip).toEqual(body.rect);
      expect(find(scene, 'root/c/plain').clip).toEqual(find(scene, 'root/c').rect);
      expect(scene.nodes.map((n) => n.key).indexOf('root/c/m')).toBeLessThan(scene.nodes.map((n) => n.key).indexOf('root/c/plain'));
    });

    it('parent padding, ancestor clip, flow, and z for line/at nodes', () => {
      const c = box('c', { pad: '20px', gap: 1, w: '100px', h: '100px' }, { clip: true, children: [
        { id: 'd', primitive: 'Dot', at: [1, 1], style: { w: '4px', h: '4px' } },
        { id: 's', primitive: 'Segment', line: [0, 0, 1, 0] },
        box('after', { h: '10px' }),
      ] });
      const { scene } = run(box('', { pad: '10px' }, { children: [c] }));
      const cn = find(scene, 'root/c');
      expect(find(scene, 'root/c/d').rect).toEqual({ x: 88, y: 88, w: 4, h: 4 });
      expect(find(scene, 'root/c/s').rect).toEqual({ x: 30, y: 29, w: 60, h: 2 });
      expect(find(scene, 'root/c/after').rect.y).toBe(30);
      for (const k of ['d', 's']) {
        expect(find(scene, `root/c/${k}`).clip).toEqual(cn.rect);
        expect(find(scene, `root/c/${k}`).z).toBe(cn.z + 1);
      }
    });

    it('reused VNode instance lays out independently at each site', () => {
      const shared = box('x', { h: '10px' });
      const { scene } = run(box('', undefined, { children: [box('a', { pad: '5px' }, { children: [shared] }), box('b', { pad: '20px' }, { children: [shared] })] }));
      expect(find(scene, 'root/a/x').rect).toEqual({ x: 5, y: 5, w: 390, h: 10 });
      expect(find(scene, 'root/b/x').rect.x).toBe(20);
    });

    it('nested overlay: z = OVERLAY_Z + current z', () => {
      const menu = box('menu', undefined, { overlay: true });
      const modal = box('modal', undefined, { overlay: true, children: [box('body', undefined, { children: [menu] })] });
      const { scene } = run(box('', undefined, { children: [modal] }));
      expect(scene.nodes.map((n) => [n.key, n.z])).toEqual([['root', 0], ['root/modal', 1001], ['root/modal/body', 1002], ['root/modal/body/menu', 2003]]);
    });

    it('node with text and only out-of-flow children stays a measured text leaf', () => {
      const n = find(run(box('', undefined, { children: [
        { id: 't', primitive: 'Text', text: { style: 'body', text: 'hi' }, children: [{ id: 'd', primitive: 'Dot', at: [0, 0] }] },
      ] })).scene, 'root/t');
      expect(n.rect.h).toBeCloseTo(16 * 1.4, 2);
    });

    it('at with text and no style.w/h sizes via measure; explicit style.w/h wins', () => {
      const m = kit.measure('body', 'label', Infinity);
      const at = (style?: VNode['style']): VNode => ({ id: 'l', primitive: 'Text', at: [0.5, 0.5], text: { style: 'body', text: 'label' }, style });
      const a = find(run(parent([at()]), 200).scene, 'root/l');
      expect([a.rect.w, a.rect.h]).toEqual([Math.ceil(m.w + 0.05), r2(m.h)]); // label width includes rounding margin
      const b = find(run(parent([at({ w: '10px', h: '10px' })]), 200).scene, 'root/l');
      expect([b.rect.w, b.rect.h]).toEqual([10, 10]);
    });

    describe('at/line with text: measure', () => {
      const counted = () => { const calls: Array<[string, string, number]> = []; const k = stubKit(); const m = k.measure; k.measure = (st, t, w) => { calls.push([st, t, w]); return m(st, t, w); }; return { k, calls }; };
      const lab = (extra: Partial<VNode>): VNode => ({ id: 'l', primitive: 'Text', text: { style: 'body', text: 'label' }, ...extra });

      it('at with text and style.w wraps height to w with fixed width', () => {
        const { k, calls } = counted();
        const n = find(run(parent([lab({ at: [0.5, 0.5], style: { w: '20px' } })]), 200, k).scene, 'root/l');
        expect(n.rect.w).toBe(20);
        expect(n.rect.h).toBeCloseTo(kit.measure('body', 'label', 20).h, 2);
        expect(n.rect.h).toBeGreaterThan(kit.measure('body', 'label', Infinity).h * 2);
        expect(calls.some(([, , w]) => w === 20)).toBe(true);
      });

      it('at with explicit w/h and line with text skip measure', () => {
        const a = counted();
        run(parent([lab({ at: [0.5, 0.5], style: { w: '10px', h: '10px' } })]), 200, a.k);
        expect(a.calls).toEqual([]);
        const l = counted();
        run(parent([lab({ line: [0, 0, 1, 1] })]), 200, l.k);
        expect(l.calls).toEqual([]);
      });

      it('content-box computed once per parent with distinct parent bounds', () => {
        const probe = Yoga.Node.create(), proto = Object.getPrototypeOf(probe) as { getComputedPadding(e: number): number };
        probe.free();
        const spy = vi.spyOn(proto, 'getComputedPadding');
        const kids = (p: string) => Array.from({ length: 20 }, (_, i) => lab({ id: `${p}${i}`, at: [0.5, 0.5], style: { w: '10px', h: '10px' } }));
        const { scene } = run(box('', undefined, { children: [box('p', { pad: '10px', w: '100px', h: '100px' }, { children: kids('a') }), box('q', { pad: '20px', w: '200px', h: '60px' }, { children: kids('b') })] }), 400);
        expect(spy.mock.calls.length).toBeLessThanOrEqual(8); // 2 parents x 4 edges
        expect(find(scene, 'root/q/b0').rect).toEqual({ x: 95, y: 125, w: 10, h: 10 });
      });

      it('at with text and in-flow children does not use measure', () => {
        const { k, calls } = counted();
        const n = find(run(parent([lab({ at: [0.5, 0.5], children: [box('c', { w: '5px', h: '5px' })] })]), 200, k).scene, 'root/l');
        expect([n.rect.w, n.rect.h]).toEqual([kit.tokens.space, kit.tokens.space]);
        expect(calls).toEqual([]);
      });
    });

    it('overlay with style.absolute positions relative to scene root', () => {
      const { scene } = run(parent([box('c', { pad: 3, w: '50px', h: '50px' }, { children: [box('m', { absolute: { top: '7px', left: '9px' }, w: '10px', h: '10px' }, { overlay: true })] })]), 200);
      expect(find(scene, 'root/c/m').rect).toEqual({ x: 9, y: 7, w: 10, h: 10 });
    });
  });
});

describe('stubKit', () => {
  it('default tokens and font sizes', () => {
    const k = stubKit();
    expect(k.tokens).toEqual({ space: 8, radius: 8, textScale: 1, springStiffness: 170, springDamping: 26, enterStagger: 30 });
    const sizes = { h1: 32, h2: 24, h3: 20, body: 16, label: 14, caption: 12, code: 14, Button: 14 };
    for (const [style, size] of Object.entries(sizes)) expect(k.measure(style, 'x', Infinity).h / 1.4).toBeCloseTo(size, 5);
    expect(k.measure('body', 'abcdefghij', Infinity).w).toBeCloseTo(10 * 16 * 0.55, 5);
    expect(stubKit({ space: 4 }).tokens.space).toBe(4);
  });
});
