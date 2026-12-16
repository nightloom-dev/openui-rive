import Yoga, { Align, Edge, FlexDirection, Gutter, Justify, MeasureMode, PositionType, Wrap } from 'yoga-layout';
import type { Node as YNode } from 'yoga-layout';
import type { Kit, Rect, Scene, SceneNode } from '../../../contracts/index';
import type { Handlers, Len, VNode, VStyle } from '../types';

// Disable Yoga's integer pixel rounding; we round to 0.01 ourselves.
const config = Yoga.Config.create();
config.setPointScaleFactor(0);

const ALIGN = { start: Align.FlexStart, center: Align.Center, end: Align.FlexEnd, stretch: Align.Stretch };
const JUSTIFY = { start: Justify.FlexStart, center: Justify.Center, end: Justify.FlexEnd, between: Justify.SpaceBetween };
const r2 = (v: number) => Math.round(v * 100) / 100;
const OVERLAY_Z = 1000;
const ANCHOR_Z = OVERLAY_Z / 2; // anchored menu: above page content, below Modal; inside a Modal (cz >= OVERLAY_Z) above modal body
const detached = (v: VNode) => !!(v.overlay || v.line || v.at);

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
    // Keep content-box >= 1 px: at 0 (deeply nested padding consuming all width), Yoga shrink-to-fit produces heights up to 1e38
    const ph = l(h);
    if (typeof ph === 'number' && s.minW === undefined) n.setMinWidth(2 * ph + 1);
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

const MEASURE_EPS = 0.01; // 0.005–0.015 px margin after rounding to hundredths (absorbs float32 rounding for widths < 131072 px)

// Yoga WASM crashes (memory access out of bounds) at ~410+ levels of nesting (or ~350 with absolute at every level).
// Cap depth below half the limit; deeper subtrees become a single Fallback keeping the same id/owner so keys stay stable.
const MAX_DEPTH = 200;
// Yoga is exponential in subtree height under containers with indefinite (shrink-to-fit) width: row children or column children
// whose align/self is not stretch. Give such containers a definite width above MAX_H (in rows: `w: 0` + `grow`; in columns: `w: '100%'`).
// Only rects change; id/owner/primitive/keys and node count are preserved.
// Above TALL (40) levels along a path (depth + height), tighten the threshold to MAX_H_TALL to bound tall column spines too.
const MAX_H = 12, TALL = 40, MAX_H_TALL = 3;
const height = (v: VNode): number => 1 + Math.max(0, ...(v.children ?? []).map(height));
// Containers whose children are all out of flow (overlay Modal, absolute) never shrink-to-fit content; do not stretch them or row grow would shift siblings.
const hug = (v: VNode, p?: VNode) => !!v.children && v.style?.w === undefined && !v.children.every((c) => detached(c) || c.style?.absolute) && (p?.style?.dir === 'row' || (v.style?.self ?? p?.style?.align ?? 'stretch') !== 'stretch');
/** Prunes beyond MAX_DEPTH and constrains deep shrink-to-fit containers in a single bottom-up pass: [node, subtreeHeight]. */
const fit = (v: VNode, st: { hugged: Set<VNode> }, d = 1, p?: VNode): [VNode, number] => {
  if (d > MAX_DEPTH) return [{ id: v.id, owner: v.owner, primitive: 'Fallback', props: { text: 'nesting too deep' }, text: { style: 'Fallback', text: 'nesting too deep' } }, 1];
  const k = v.children?.map((c) => fit(c, st, d + 1, v)), h = 1 + Math.max(0, ...(k ?? []).filter((_, i) => !detached(v.children![i]!)).map((x) => x[1])); // out-of-flow children (overlay/line/at) do not add to height
  let o = k ? { ...v, children: k.map((x) => x[0]) } : v;
  // In a row, set minW 1: when text consumes available width, w 0 + grow collapses to 0 and Yoga measures descendants at the wrong width.
  if (h > (d - 1 + h > TALL ? MAX_H_TALL : MAX_H) && hug(v, p)) { o = { ...o, style: p?.style?.dir === 'row' ? { ...v.style, w: 0, ...(v.style?.minW === undefined && v.style?.pad === undefined && { minW: 1 }), grow: v.style?.grow ?? 1 } : { ...v.style, w: '100%' } }; st.hugged.add(o); }
  return [o, h];
};

/** VNode → Yoga → flat Scene + handler map by key. `deep` reports whether the tree was clamped (Fallback replacement or stretched deep containers). */
export function layoutScene(root: VNode | null, width: number, kit: Kit): { scene: Scene; handlers: Map<string, Handlers>; deep?: string } {
  const nodes: SceneNode[] = [];
  const handlers = new Map<string, Handlers>();
  if (!root) return { scene: { width, height: 0, nodes }, handlers };
  const st = { hugged: new Set<VNode>() }, over = height(root) > MAX_DEPTH;
  const fitted = fit(root, st)[0];
  if (over || st.hugged.size) root = fitted;
  const deep = over ? 'nesting too deep: subtree replaced with Fallback' : st.hugged.size ? 'nesting too deep: deep auto-width containers stretched' : undefined;

  const cache = new Map<string, { width: number; height: number }>();
  const created: YNode[] = [];
  const measure = (style: string, text: string, maxW: number) => {
    const k = `${style}\0${text}\0${maxW}`;
    let m = cache.get(k);
    if (!m) { const r = kit.measure(style, text, maxW); m = { width: r.w, height: r.h }; cache.set(k, m); }
    return m;
  };
  // Inline-formatted paragraph (`VNode.flow`): greedy word wrap across styled runs. A Part is one run's words on a single line
  // without edge spaces; spaces between runs advance x by the run's space width; leading spaces on soft-wrapped lines are dropped, `\n` forces a break.
  // Each part is measured whole without cross-part kerning, and parts on a line are top-aligned.
  const space = (style: string) => measure(style, 'x x', Infinity).width - measure(style, 'xx', Infinity).width;
  const flowLines = (runs: VNode[], maxW: number) => {
    type Part = { run: number; part: number; text: string; x: number; y: number; w: number; h: number };
    const out: Part[] = [], count = new Map<number, number>();
    // Keep line height at least the tallest style in the flow so wrapping a run onto the next line does not shrink the previous line.
    const minH = Math.max(0, ...runs.map((r) => measure(r.text!.style, ' ', Infinity).height));
    let line: Part[] = [], y = 0, hard = true, gap = 0, gapRun = -1, gapText = '';
    const end = () => { const t = line[line.length - 1]; return t ? t.x + t.w : 0; };
    const finish = () => {
      for (const q of line) {
        q.part = count.get(q.run) ?? 0;
        count.set(q.run, q.part + 1);
        q.h = measure(runs[q.run]!.text!.style, q.text, Infinity).height;
        q.w = Math.min(q.w, Math.max(0, maxW - q.x));
        q.y = y;
        out.push(q);
      }
      if (line.length) y += Math.max(minH, ...line.map((q) => q.h));
      line = []; gap = 0; gapText = '';
    };
    runs.forEach((r, run) => {
      const { style, text } = r.text!;
      for (const tok of text.match(/\s+|\S+/g) ?? []) {
        if (!/\S/.test(tok)) {
          if (tok.includes('\n')) { finish(); hard = true; continue; }
          if (!line.length && !hard) continue; // drop leading spaces on soft-wrapped lines
          gap += tok.length * space(style); gapRun = run; gapText += tok;
          continue;
        }
        let q = line[line.length - 1];
        const join = !!q && q.run === run && (gapText === '' || gapRun === run);
        let t = join ? q!.text + gapText + tok : tok, x0 = join ? q!.x : end() + gap, w = measure(style, t, Infinity).width;
        if (line.length && x0 + w > maxW) { finish(); hard = false; q = undefined; t = tok; x0 = 0; w = measure(style, tok, Infinity).width; }
        if (q && join) { q.text = t; q.w = w; }
        else line.push({ run, part: 0, text: t, x: line.length ? x0 : gap, y, w, h: 0 });
        gap = 0; gapText = ''; hard = false;
      }
    });
    finish();
    return { parts: out, height: y };
  };
  const longest = (style: string, text: string, sep: RegExp) => Math.max(0, ...text.split(sep).map((w) => measure(style, w, Infinity).width));
  // min-content: width of the longest word in a text leaf or unpadded column of text leaves; undefined if non-text or explicitly sized.
  const mcMemo = new Map<VNode, number | undefined>(); // memoized to avoid quadratic recursion on deep trees
  const minContent = (v: VNode): number | undefined => {
    if (mcMemo.has(v)) return mcMemo.get(v);
    const r = minContentOf(v);
    mcMemo.set(v, r);
    return r;
  };
  const minContentOf = (v: VNode): number | undefined => {
    if (v.style?.w === 0 && v.style.grow) return 0; // w 0 + grow: width comes purely from flex grow (e.g. chart bar groups), no intrinsic min
    if (v.style?.w !== undefined) return undefined; // explicit width (e.g. Icon w 2): not naturally-sized text
    if (v.text && !v.children) return v.primitive === 'Text' ? longest(v.text.style, v.text.text, /[ \n]+/) : undefined;
    if (v.flow) return Math.max(0, ...v.flow.map((r) => longest(r.text!.style, r.text!.text, /\s+/)));
    if (!v.children) return 0;
    const row = v.style?.dir === 'row', wrapRow = row && !!v.style!.wrap && !v.primitive;
    if (v.primitive !== undefined && v.primitive !== 'Surface') return undefined;
    // Column with chart or Tabs row: padding + widest child (non-wrapping row uses gaps); wrap-row children without min-content (e.g. Tab) contribute 0.
    const ms = v.children.filter((c) => !detached(c)).map((c) => minContent(c) ?? (wrapRow ? 0 : undefined));
    if (ms.includes(undefined)) return undefined;
    const pad = v.style?.pad === undefined ? 0 : 2 * toPx(Array.isArray(v.style.pad) ? v.style.pad[1] : v.style.pad);
    // Only allow non-wrapping rows when all children have 0 min (chart bar columns); nested text rows would cascade-pin summed minimums.
    if (row && !wrapRow && (ms as number[]).some((m) => m > 0)) return undefined;
    const body = row && !wrapRow ? toPx(v.style!.gap ?? 0) * Math.max(0, ms.length - 1) : Math.max(0, ...(ms as number[]));
    return pad + body;
  };
  // CSS-like min-content floor for zero-basis nodes (`w: 0` + `grow`) in a row beside naturally-sized siblings (e.g. IconText, card headers):
  // explicit width, longest word (Numbers don't wrap), sum of non-wrapping row + gaps, max of column/wrap-row, + padding, at least minW.
  // Prevents a naturally-sized sibling from consuming the entire row and crushing the zero-basis text to width 0.
  const floorMemo = new Map<VNode, number>();
  const floor = (v: VNode): number => {
    let r = floorMemo.get(v);
    if (r === undefined) { r = floorOf(v); floorMemo.set(v, r); }
    return r;
  };
  const floorOf = (v: VNode): number => {
    const s = v.style, min = s?.minW === undefined ? 0 : toPx(s.minW);
    if (s?.w !== undefined && !(s.w === 0 && s.grow)) return Math.max(min, toPx(s.w)); // explicit width; percentage resolves to 0
    const kids = v.children?.filter((c) => !detached(c)) ?? [];
    const pad = s?.pad === undefined ? 0 : 2 * toPx(Array.isArray(s.pad) ? s.pad[1] : s.pad);
    let body = 0;
    if (kids.length) {
      const ms = kids.map(floor);
      body = s?.dir === 'row' && !s.wrap ? ms.reduce((a, m) => a + m, toPx(s.gap ?? 0) * (ms.length - 1)) : Math.max(...ms);
    } else if (v.flow) body = Math.max(0, ...v.flow.map((r) => longest(r.text!.style, r.text!.text, /\s+/)));
    else if (v.text) body = v.primitive === 'Number' ? measure(v.text.style, v.text.text, Infinity).width : longest(v.text.style, v.text.text, /[ \n]+/);
    return Math.max(min, pad + body);
  };
  // Image inside a row: 4 space units (32 px at space=8) keeps thumbnails legible without collapsing to 0×0 in Yoga; no minimum outside rows.
  const IMAGE_MIN = 4;
  // Minimums are enforced iteratively rather than via Yoga minWidth (Yoga WASM can blow up to ~1e9 or fail to shrink with multiple minWidth children):
  // nodes shrunk below their minimum get pinned (`width` + `shrink: 0`) and layout re-runs so remaining siblings absorb the deficit.
  // Input rows (fieldBox: `w: '100%'`, `minW: 8`) and Image wrappers (`shrink: 1` with one Image) are detected by style signature.
  const toPx = (l: Len) => { const t = toLen(l, kit.tokens.space); return typeof t === 'number' ? t : 0; };
  const mined: [YNode, number, boolean][] = [];
  const inner = (p: YNode) => p.getComputedWidth() - p.getComputedPadding(Edge.Left) - p.getComputedPadding(Edge.Right);
  const overflow = (p: YNode) => { const k = p.getChildCount(); if (!k) return false; const a = p.getChild(0), z = p.getChild(k - 1); return a.getComputedLeft() < p.getComputedPadding(Edge.Left) - 0.005 || z.getComputedLeft() + z.getComputedWidth() > p.getComputedWidth() - p.getComputedPadding(Edge.Right) + 0.005; };
  const calc = (mk: () => YNode, run: (y: YNode) => void): YNode => {
    mined.length = 0;
    const y = mk();
    run(y);
    const pin = () => {
      for (let i = 0; i < mined.length; i++) {
        const low = mined.filter(([n, m]) => n.getComputedWidth() < m - 0.005 && n.getFlexShrink() > 0);
        if (!low.length) return;
        for (const [n, m] of low) { n.setWidth(r2(Math.min(m, inner(n.getParent()!)))); n.setFlexShrink(0); }
        run(y);
      }
    };
    pin();
    const soft = mined.filter(([n, , s]) => s && overflow(n.getParent()!));
    if (soft.length) { for (const [n] of soft) n.setFlexShrink(1); run(y); pin(); }
    return y;
  };
  const build = (v: VNode, p?: VNode): YNode => {
    const n = Yoga.Node.create(config);
    created.push(n);
    if (v.style) applyStyle(n, v.style, kit.tokens.space);
    // Non-wrapping row: text shrinks down to its longest word, Image down to IMAGE_MIN, zero-basis nodes down to floor.
    // Skip rows containing an input fieldBox (`w: '100%'`, `minW: 8`) so the field shrinks first and labels keep natural width.
    if (p?.style?.dir === 'row' && !p.style.wrap && v.style?.minW === undefined && !p.children!.some((c) => c.style?.w === '100%' && c.style.minW === 8)) {
      // Zero-basis (`w: 0` + `grow`) next to naturally-sized siblings holds `floor`; skip depth-stretched (`hugged`) containers.
      const zero = (c: VNode) => c.style?.w === 0 && !!c.style.grow && c.style.minW === undefined && !st.hugged.has(c);
      if (v.style?.w === undefined) {
        if (v.children?.length === 1 && v.children[0]!.primitive === 'Image' && v.style?.shrink === 1) mined.push([n, IMAGE_MIN * kit.tokens.space, false]);
        else {
          const mc = v.primitive === undefined || v.primitive === 'Text' ? minContent(v) : undefined;
          if (mc) mined.push([n, mc, v.style?.shrink === undefined]);
          // Siblings without a min-content (Number, Tag, Icon): allow shrinking on overflow caused by a zero-basis neighbor instead of overflowing the row.
          else if (v.style?.shrink === undefined && p.children!.some(zero)) mined.push([n, 0, true]);
        }
      // shrink 1 on a zero-basis node does not affect initial layout, but lets `pin()` enforce its floor
      } else if (zero(v) && p.children!.some((c) => c !== v && !detached(c) && c.style?.w === undefined)) {
        const m = floor(v);
        if (m) { n.setFlexShrink(1); mined.push([n, m, false]); }
      }
    }
    if (v.text && !v.children?.some((c) => !detached(c))) { // attach measure only to leaves: Yoga crashes on nodes with both measure and children
      const { style, text } = v.text;
      n.setMeasureFunc((w, wm) => {
        // Numbers do not wrap — measure unconstrained, then clamp width to available space (kit clips overflow).
        // float32 tolerance: Yoga re-measures leaves at widths rounded down to float32 (61.599998 vs 61.6); +MEASURE_EPS rounded to 0.01 adds 0.005–0.015 px. Leave w = 0 untouched (stub treats 0 as unbounded).
        const maxW = wm === MeasureMode.Undefined || v.primitive === 'Number' ? Infinity : w > 0 ? r2(w + MEASURE_EPS) : w;
        const m = measure(style, text, maxW);
        return wm !== MeasureMode.Undefined && m.width > w ? { width: w, height: m.height } : m;
      });
    }
    if (v.flow) {
      const flow = v.flow;
      n.setMeasureFunc((w, wm) => {
        const maxW = wm === MeasureMode.Undefined ? Infinity : w > 0 ? r2(w + MEASURE_EPS) : w;
        const { parts, height } = flowLines(flow, maxW);
        const used = Math.max(0, ...parts.map((q) => q.x + q.w));
        return { width: wm === MeasureMode.Exactly ? w : wm === MeasureMode.AtMost ? Math.min(w, used) : used, height };
      });
    }
    // Out-of-flow line/at/overlay nodes are built during `walk` once their parent rect is known.
    v.children?.filter((c) => !detached(c)).forEach((c, i) => n.insertChild(build(c, v), i));
    return n;
  };

  try {
    const yroot = calc(() => build(root!), (y) => { y.setWidth(width); y.calculateLayout(width, undefined); });

    const sceneH = yroot.getComputedHeight();
    let bottom = sceneH; // bottom edge of the lowest overlay node: scene is at least as tall as any modal/menu
    const counts = new Map<string, number>();
    const seen = new Set<string>();
    const len = (l: Len | undefined, base: number, dflt: number) => {
      if (l === undefined) return dflt;
      const t = toLen(l, kit.tokens.space);
      return typeof t === 'number' ? t : (parseFloat(t) / 100) * base;
    };
    const walk = (v: VNode, y: YNode, ox: number, oy: number, prefix: string, z: number, clip?: Rect, rotate?: number): void => {
      const x = ox + y.getComputedLeft(), yy = oy + y.getComputedTop();
      const w = y.getComputedWidth(), h = y.getComputedHeight();
      prefix = v.owner || (v.id ? `${prefix}/${v.id}` : prefix);
      const emit = (pre: string, prim: NonNullable<VNode['primitive']>, rect: Rect, props: SceneNode['props'], src: VNode) => {
        let n = counts.get(pre) ?? 0, key: string;
        do { n++; key = n === 1 ? pre : `${pre}#${n}`; } while (seen.has(key));
        counts.set(pre, n);
        seen.add(key);
        const node: SceneNode = { key, primitive: prim, rect, z, props };
        if (clip) node.clip = clip;
        if (rotate !== undefined) node.rotate = Math.round(rotate * 1e4) / 1e4; // 0.0001 rad precision: 0.01 shifts long segment endpoints by a full px
        if (src.role) node.role = src.role;
        if (src.label !== undefined) node.label = src.label;
        if (src.custom) node.custom = src.custom;
        if (src.chart) node.chart = src.chart;
        nodes.push(node);
        if (src.on) handlers.set(key, src.on);
      };
      if (v.primitive) emit(prefix, v.primitive, { x: r2(x), y: r2(yy), w: r2(w), h: r2(h) }, v.props ?? {}, v);
      // Note: a wrapped link emits one interactive node per wrapped part with the same click action.
      if (v.flow) {
        const { parts } = flowLines(v.flow, r2(w + MEASURE_EPS));
        for (const q of parts) {
          const run = v.flow[q.run]!, rp = run.id ? `${prefix}/${run.id}` : prefix;
          emit(q.part ? `${rp}.${q.part}` : rp, run.primitive ?? 'Text', { x: r2(x + q.x), y: r2(yy + q.y), w: r2(q.w), h: r2(q.h) }, { ...run.props, text: q.text }, run);
        }
      }
      if (v.clip) {
        const own = { x: r2(x), y: r2(yy), w: r2(w), h: r2(h) };
        clip = clip ? intersect(clip, own) : own;
      }
      const cz = v.primitive ? z + 1 : z;
      // content-box (rect minus padding): reference frame for `line`/`at` fractions (computed lazily to minimize WASM calls)
      let cbm: Rect | undefined; // cached per parent to avoid 4 WASM calls per child
      const contentBox = (): Rect => cbm ??= (() => {
        const pl = y.getComputedPadding(Edge.Left), pt = y.getComputedPadding(Edge.Top);
        return { x: x + pl, y: yy + pt, w: w - pl - y.getComputedPadding(Edge.Right), h: h - pt - y.getComputedPadding(Edge.Bottom) };
      })();
      // Positioned labels (chart axes): without style.w, pad width slightly so Yoga float32 / rect rounding never narrows it into character wrapping; clamp inside scene.
      const isLabel = (c: VNode) => !!(c.at && !c.line && !c.overlay && c.text && c.style?.w === undefined && !c.children?.some((k) => !detached(k)));
      const labelBox = (c: VNode, cb: Rect) => {
        const m = measure(c.text!.style, c.text!.text, Infinity), w = Math.ceil(m.width + 0.05);
        const x = Math.max(0, Math.min(cb.x + c.at![0] * cb.w - w / 2, width - w));
        return { x, y: cb.y + c.at![1] * cb.h - m.height / 2, w, h: m.height };
      };
      // Uniform-stride label thinning: pick smallest k so labels 0, k, 2k… don't overlap with gap; show the last label only if it clears the rest
      // (avoids flicker while labels stream in). Hidden labels keep their node with empty text so keys stay stable.
      const hidden = new Set<VNode>();
      const boxes = new Map<VNode, { x: number; y: number; w: number; h: number }>(); // one measurement per label
      const labels = (v.children ?? []).filter(isLabel);
      if (labels.length) {
        const cb = contentBox(), gap = kit.tokens.space / 2;
        const box = labels.map((c) => { const b = labelBox(c, cb); boxes.set(c, b); return b; });
        const hit = (i: number, j: number) => { const a = box[i]!, b = box[j]!; return a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h && b.y < a.y + a.h; };
        const last = labels.length - 1;
        let shown: number[] = [];
        for (let k = 1; k <= labels.length; k++) {
          shown = [];
          for (let i = 0; i < labels.length; i += k) shown.push(i);
          if (!shown.some((i, n) => shown.slice(n + 1).some((j) => hit(i, j)))) break;
        }
        if (!shown.includes(last) && !shown.some((i) => hit(i, last))) shown.push(last);
        labels.forEach((c, i) => { if (!shown.includes(i)) hidden.add(c); });
      }
      let yi = 0;
      v.children?.forEach((c) => {
        if (c.overlay === 'anchor') {
          // Separate layout pass: matches anchor width (capped to scene width), placed beneath anchor, shifted left if overflowing right edge; does not shift form layout.
          const aw = Math.min(w, width);
          const yc = calc(() => build(c), (y) => { y.setWidth(aw); y.calculateLayout(aw, undefined); });
          bottom = Math.max(bottom, yy + h + yc.getComputedHeight());
          walk(c, yc, Math.max(0, Math.min(x, width - aw)), yy + h, prefix, ANCHOR_Z + cz);
        } else if (c.overlay) {
          const oc = { ...c, style: { ...c.style, absolute: c.style?.absolute ?? true } };
          const yc = calc(() => {
            const wrap = Yoga.Node.create(config);
            created.push(wrap);
            wrap.setWidth(width);
            wrap.setHeight(sceneH);
            const y = build(oc);
            wrap.insertChild(y, 0);
            return y;
          }, (y) => y.getParent()!.calculateLayout(width, sceneH));
          bottom = Math.max(bottom, yc.getComputedTop() + yc.getComputedHeight());
          walk(oc, yc, 0, 0, prefix, OVERLAY_Z + cz);
        } else if (c.line || c.at) {
          const cb = contentBox();
          // Positioned `at` label without style.w/h: size via measure (with maxWidth = style.w if given), else 1 space unit; `line` and nodes with in-flow children skip measure.
          const lb = boxes.get(c), sw = c.style?.w, sh = c.style?.h;
          const fit = c.at && !c.line && c.text && !lb && !c.children?.some((k) => !detached(k)) && (sw === undefined || sh === undefined);
          const wFix = sw === undefined ? undefined : len(sw, cb.w, 0);
          const m = fit ? measure(c.text!.style, c.text!.text, wFix ?? Infinity) : undefined;
          const dw = lb?.w ?? m?.width ?? kit.tokens.space, dh = lb?.h ?? m?.height ?? kit.tokens.space;
          let cw: number, ch: number, cx: number, cy: number, rot: number | undefined;
          if (c.line) {
            const [x1, y1, x2, y2] = c.line.map((f, i) => (i % 2 ? cb.y + f * cb.h : cb.x + f * cb.w)) as [number, number, number, number];
            if (![x1, y1, x2, y2].every(Number.isFinite)) return;
            const dx = x2 - x1, dy = y2 - y1;
            cw = Math.hypot(dx, dy);
            ch = len(c.style?.h ?? '2px', cb.h, 2);
            cx = (x1 + x2) / 2 - cw / 2; cy = (y1 + y2) / 2 - ch / 2;
            rot = cw === 0 ? 0 : Math.atan2(dy, dx);
          } else {
            const [fx, fy] = c.at!;
            if (![fx, fy].every(Number.isFinite)) return;
            cw = len(c.style?.w, cb.w, dw); ch = len(c.style?.h, cb.h, dh);
            cx = cb.x + fx * cb.w - cw / 2; cy = cb.y + fy * cb.h - ch / 2;
            if (lb) ({ x: cx, w: cw } = lb);
          }
          const dc = { ...c, style: { ...c.style, absolute: undefined, grow: undefined }, ...(hidden.has(c) && { props: { ...c.props, text: '' }, text: { ...c.text!, text: '' } }) };
          const yc = build(dc);
          yc.setWidth(cw); yc.setHeight(ch);
          yc.calculateLayout(cw, ch);
          walk(dc, yc, cx, cy, prefix, cz, clip, rot);
        } else walk(c, y.getChild(yi++), x, yy, prefix, cz, clip);
      });
    };
    walk(root, yroot, 0, 0, 'root', 0);
    return { scene: { width, height: r2(bottom), nodes }, handlers, deep };
  } finally {
    for (const n of created) n.free();
  }
}
