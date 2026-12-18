import { expect, test } from 'vitest';
import type { Scene, SceneNode } from '../../src/contracts';
import { streamFrames } from '../../src/contracts/fixtures';
import { diffScene, nodeMatrix, overlaps, snap, toLocal, turnedBounds } from '../../src/modules/web/host/diff';

const byKey = (s: Scene) => new Map(s.nodes.map((n) => [n.key, n]));
const keys = (ns: SceneNode[]) => ns.map((n) => n.key);
const node = (key: string, over: Partial<SceneNode> = {}): SceneNode =>
  ({ key, primitive: 'Text', rect: { x: 0, y: 0, w: 10, h: 10 }, z: 0, props: { text: key }, ...over });
const scene = (...nodes: SceneNode[]): Scene => ({ width: 100, height: 100, nodes });

test('first scene: every node enters, in scene order', () => {
  const s = scene(node('b'), node('a'));
  expect(diffScene(new Map(), s)).toEqual({ enter: s.nodes, update: [], exit: [] });
});

test('the same scene as new objects: nothing enters, updates or exits', () => {
  for (const f of streamFrames) expect(diffScene(byKey(f), structuredClone(f))).toEqual({ enter: [], update: [], exit: [] });
});

test('kept key: only the changed props; rect, z, rotate or clip alone is an update with no props', () => {
  const prev = byKey(scene(node('a', { props: { text: 'x', tone: 'accent' } }), node('b'), node('c'), node('d'), node('e')));
  const next = scene(
    node('a', { props: { text: 'xy', tone: 'accent' } }),
    node('b', { rect: { x: 1, y: 0, w: 10, h: 10 } }),
    node('c', { z: 2 }),
    node('d', { rotate: 0.5 }),
    node('e', { clip: { x: 0, y: 0, w: 5, h: 5 } }),
  );
  const d = diffScene(prev, next);
  expect(d.enter).toEqual([]);
  expect(d.exit).toEqual([]);
  expect(d.update).toEqual([
    { node: next.nodes[0], props: { text: 'xy' } },
    ...next.nodes.slice(1).map((n) => ({ node: n, props: {} })),
  ]);
});

test('stream: ghosts exit, resolved nodes enter, kept keys are never re-created', () => {
  let prev = new Map<string, SceneNode>();
  const seen = new Set<string>();
  for (const f of streamFrames) {
    const d = diffScene(prev, f);
    for (const k of keys(d.enter)) {
      expect(seen.has(k)).toBe(false);
      seen.add(k);
    }
    expect(new Set([...keys(d.enter), ...prev.keys()].filter((k) => !d.exit.includes(k)))).toEqual(new Set(keys(f.nodes)));
    for (const k of d.exit) expect(k.endsWith('/~ghost')).toBe(true);
    prev = byKey(f);
  }
  expect(seen).toEqual(new Set(streamFrames.flatMap((f) => keys(f.nodes))));
  // ghost `header/~ghost` (frame 1) gives way to `header/0` (frame 2)
  const d = diffScene(byKey(streamFrames[0]!), streamFrames[1]!);
  expect(d.exit).toEqual(['header/~ghost']);
  expect(keys(d.enter)).toEqual(['header/0']);
});

const apply = ([xx, xy, yx, yy, tx, ty]: number[], x: number, y: number) => [xx! * x + yx! * y + tx!, xy! * x + yy! * y + ty!].map((v) => +v.toFixed(6));

test('nodeMatrix: artboard corner to rect in device px, clockwise rotation around the rect center', () => {
  const rect = { x: 10, y: 20, w: 100, h: 40 };
  const flat = nodeMatrix(snap(rect, 2), 0, 2);
  expect(apply(flat, 0, 0)).toEqual([20, 40]);
  expect(apply(flat, 100, 40)).toEqual([220, 120]);
  const quarter = nodeMatrix(snap(rect, 2), Math.PI / 2, 2);
  expect(apply(quarter, 50, 20)).toEqual([120, 80]); // center stays
  expect(apply(quarter, 100, 20)).toEqual([120, 180]); // right edge middle turns down (y down = clockwise)
  // offset is snapped to a device pixel at a fractional dpr
  expect(nodeMatrix(snap({ x: 10.3, y: 0, w: 1, h: 1 }, 1.5), 0, 1.5).slice(4)).toEqual([15, 0]);
});

test('toLocal inverts nodeMatrix: canvas device px back to artboard px, at any rotation and dpr', () => {
  const d = snap({ x: 10.3, y: 20, w: 100, h: 40 }, 1.5);
  for (const rotate of [0, 0.3, Math.PI / 2, -2]) {
    for (const [x, y] of [[0, 0], [37, 11], [d.w / 1.5, d.h / 1.5]] as const) {
      const [cx, cy] = apply(nodeMatrix(d, rotate, 1.5), x, y);
      const p = toLocal(d, rotate, 1.5, cx!, cy!);
      expect([p.x, p.y].map((v) => +v.toFixed(4))).toEqual([+x.toFixed(4), +y.toFixed(4)]);
    }
  }
  // a quarter turn: the canvas point below the center is the artboard's right edge middle
  const q = toLocal(snap({ x: 10, y: 20, w: 100, h: 40 }, 2), Math.PI / 2, 2, 120, 180);
  expect([q.x, q.y].map((v) => +v.toFixed(6))).toEqual([100, 20]);
});

test('snap at dpr 1.5: both edges on whole device px, neighbours share their edge (no 0.5 px seam or overlap)', () => {
  const dpr = 1.5;
  // a row of rects with fractional edges, each starting where the previous one ends
  const edges = [0.3, 10.7, 21.1, 33.5, 40.9, 52.3];
  const rects = edges.slice(1).map((e, i) => ({ x: edges[i]!, y: 7.3, w: e - edges[i]!, h: 11.7 }));
  const snapped = rects.map((r) => snap(r, dpr));
  snapped.forEach((d, i) => {
    for (const v of Object.values(d)) expect(Number.isInteger(v)).toBe(true);
    // the artboard is d.w / dpr CSS px wide and scaled by dpr: its right edge lands on the whole px d.x + d.w
    expect(apply(nodeMatrix(d, 0, dpr), d.w / dpr, d.h / dpr)).toEqual([d.x + d.w, d.y + d.h]);
    if (i) expect(d.x).toBe(snapped[i - 1]!.x + snapped[i - 1]!.w);
  });
  // offset-only snapping (x0 rounded, w·dpr kept) leaves a fractional right edge here
  expect(Math.round(rects[0]!.x * dpr) + rects[0]!.w * dpr).not.toBe(snapped[1]!.x);
});

test('turnedBounds and overlaps: culling boxes', () => {
  expect(turnedBounds({ x: 0, y: 0, w: 100, h: 20 }, 0)).toEqual({ x: 0, y: 0, w: 100, h: 20 });
  const b = turnedBounds({ x: 0, y: 0, w: 100, h: 20 }, Math.PI / 2);
  expect([b.x, b.y, b.w, b.h].map((v) => +v.toFixed(6))).toEqual([40, -40, 20, 100]);
  const view = { x: 0, y: 0, w: 100, h: 100 };
  expect(overlaps({ x: 99, y: 99, w: 5, h: 5 }, view)).toBe(true);
  expect(overlaps({ x: 100, y: 0, w: 5, h: 5 }, view)).toBe(false); // touching edges is not overlap
  expect(overlaps({ x: 0, y: -5, w: 5, h: 5 }, view)).toBe(false);
});
