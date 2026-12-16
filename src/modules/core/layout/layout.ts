import Yoga, { Align, Edge, FlexDirection, Gutter, Justify, MeasureMode, PositionType, Wrap } from 'yoga-layout';
import type { Node as YNode } from 'yoga-layout';
import type { Kit, Rect, Scene, SceneNode } from '../../../contracts/index';
import type { Handlers, Len, VNode, VStyle } from '../types';

// Без округления Yoga к целым пикселям: округляем сами до 0.01.
const config = Yoga.Config.create();
config.setPointScaleFactor(0);

const ALIGN = { start: Align.FlexStart, center: Align.Center, end: Align.FlexEnd, stretch: Align.Stretch };
const JUSTIFY = { start: Justify.FlexStart, center: Justify.Center, end: Justify.FlexEnd, between: Justify.SpaceBetween };
const r2 = (v: number) => Math.round(v * 100) / 100;

function toLen(v: Len, space: number): number | `${number}%` {
  if (typeof v === 'number') return v * space;
  return v.endsWith('px') ? parseFloat(v) : (v as `${number}%`);
}

function applyStyle(n: YNode, s: VStyle, space: number): void {
  const l = (v: Len) => toLen(v, space);
  if (s.dir === 'row') n.setFlexDirection(FlexDirection.Row);
  if (s.wrap) n.setFlexWrap(Wrap.Wrap);
  if (s.gap !== undefined) n.setGap(Gutter.All, l(s.gap));
  if (s.pad !== undefined) {
    const [v, h] = Array.isArray(s.pad) ? s.pad : [s.pad, s.pad];
    n.setPadding(Edge.Vertical, l(v));
    n.setPadding(Edge.Horizontal, l(h));
  }
  if (s.w !== undefined) n.setWidth(l(s.w));
  if (s.h !== undefined) n.setHeight(l(s.h));
  if (s.minW !== undefined) n.setMinWidth(l(s.minW));
  if (s.minH !== undefined) n.setMinHeight(l(s.minH));
  if (s.maxW !== undefined) n.setMaxWidth(l(s.maxW));
  if (s.grow !== undefined) n.setFlexGrow(s.grow);
  if (s.shrink !== undefined) n.setFlexShrink(s.shrink);
  if (s.align) n.setAlignItems(ALIGN[s.align]);
  if (s.justify) n.setJustifyContent(JUSTIFY[s.justify]);
  if (s.self) n.setAlignSelf(ALIGN[s.self]);
  if (s.aspect !== undefined) n.setAspectRatio(s.aspect);
  if (s.absolute) {
    n.setPositionType(PositionType.Absolute);
    const a = s.absolute === true ? { top: 0, left: 0, right: 0, bottom: 0 } : s.absolute;
    if (a.top !== undefined) n.setPosition(Edge.Top, l(a.top));
    if (a.left !== undefined) n.setPosition(Edge.Left, l(a.left));
    if (a.right !== undefined) n.setPosition(Edge.Right, l(a.right));
    if (a.bottom !== undefined) n.setPosition(Edge.Bottom, l(a.bottom));
  }
}

function intersect(a: Rect, b: Rect): Rect {
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
  return { x: r2(x), y: r2(y), w: r2(Math.max(0, Math.min(a.x + a.w, b.x + b.w) - x)), h: r2(Math.max(0, Math.min(a.y + a.h, b.y + b.h) - y)) };
}

/** VNode → Yoga → плоская Scene + обработчики по ключу (SPEC §5.4). */
export function layoutScene(root: VNode | null, width: number, kit: Kit): { scene: Scene; handlers: Map<string, Handlers> } {
  const nodes: SceneNode[] = [];
  const handlers = new Map<string, Handlers>();
  if (!root) return { scene: { width, height: 0, nodes }, handlers };

  const cache = new Map<string, { width: number; height: number }>();
  const created: YNode[] = [];
  const build = (v: VNode): YNode => {
    const n = Yoga.Node.create(config);
    created.push(n);
    if (v.style) applyStyle(n, v.style, kit.tokens.space);
    if (v.text && !v.children?.length) { // measure только у листьев: Yoga падает на узле с measure и детьми
      const { style, text } = v.text;
      n.setMeasureFunc((w, wm) => {
        const maxW = wm === MeasureMode.Undefined ? Infinity : w;
        const k = `${style}\0${text}\0${maxW}`;
        let m = cache.get(k);
        if (!m) { const r = kit.measure(style, text, maxW); m = { width: r.w, height: r.h }; cache.set(k, m); }
        return m;
      });
    }
    v.children?.forEach((c, i) => n.insertChild(build(c), i));
    return n;
  };

  try {
    const yroot = build(root);
    yroot.setWidth(width);
    yroot.calculateLayout(width, undefined);

    const counts = new Map<string, number>();
    const seen = new Set<string>();
    const walk = (v: VNode, y: YNode, ox: number, oy: number, prefix: string, z: number, clip?: Rect): void => {
      const x = ox + y.getComputedLeft(), yy = oy + y.getComputedTop();
      const w = y.getComputedWidth(), h = y.getComputedHeight();
      prefix = v.owner || (v.id ? `${prefix}/${v.id}` : prefix);
      if (v.primitive) {
        let n = counts.get(prefix) ?? 0, key: string;
        do { n++; key = n === 1 ? prefix : `${prefix}#${n}`; } while (seen.has(key));
        counts.set(prefix, n);
        seen.add(key);
        const node: SceneNode = { key, primitive: v.primitive, rect: { x: r2(x), y: r2(yy), w: r2(w), h: r2(h) }, z, props: v.props ?? {} };
        if (clip) node.clip = clip;
        if (v.role) node.role = v.role;
        if (v.label !== undefined) node.label = v.label;
        nodes.push(node);
        if (v.on) handlers.set(key, v.on);
      }
      if (v.clip) {
        const own = { x: r2(x), y: r2(yy), w: r2(w), h: r2(h) };
        clip = clip ? intersect(clip, own) : own;
      }
      v.children?.forEach((c, i) => walk(c, y.getChild(i), x, yy, prefix, v.primitive ? z + 1 : z, clip));
    };
    walk(root, yroot, 0, 0, 'root', 0);
    return { scene: { width, height: r2(yroot.getComputedHeight()), nodes }, handlers };
  } finally {
    for (const n of created) n.free();
  }
}
