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
const OVERLAY_Z = 1000;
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

const MEASURE_EPS = 0.01; // ponytail: запас 0.005…0.015 px после округления до сотых; шум float32 (полшага) превысит 0.005 на ширинах ≥ 131072 px — тогда допуск брать от ulp(w)

// Yoga wasm падает (memory access out of bounds) и остаётся мёртвым на глубине ~410+ узлов (замер: Stack, row, Card, узлы с measure);
// предел — менее половины. Порог 414–418 измерен без absolute на каждом уровне; с absolute на каждом уровне Yoga падает на 348–350 —
// сейчас недостижимо (absolute только у листа Arc и overlay Modal, overlay — отдельное дерево). Глубже — один Fallback на месте узла: тот же id/owner, ключ не меняется (AC-4).
const MAX_DEPTH = 200;
const tooDeep = (v: VNode, d = 1): boolean => d > MAX_DEPTH || !!v.children?.some((c) => tooDeep(c, d + 1));
const clamp = (v: VNode, d = 1): VNode => d > MAX_DEPTH
  ? { id: v.id, owner: v.owner, primitive: 'Fallback', props: { text: 'nesting too deep' }, text: { style: 'Fallback', text: 'nesting too deep' } }
  : v.children ? { ...v, children: v.children.map((c) => clamp(c, d + 1)) } : v;

/** VNode → Yoga → плоская Scene + обработчики по ключу (SPEC §5.4). `deep` — дерево глубже предела, поддеревья заменены на Fallback. */
export function layoutScene(root: VNode | null, width: number, kit: Kit): { scene: Scene; handlers: Map<string, Handlers>; deep: boolean } {
  const nodes: SceneNode[] = [];
  const handlers = new Map<string, Handlers>();
  if (!root) return { scene: { width, height: 0, nodes }, handlers, deep: false };
  const deep = tooDeep(root);
  if (deep) root = clamp(root);

  const cache = new Map<string, { width: number; height: number }>();
  const created: YNode[] = [];
  const build = (v: VNode): YNode => {
    const n = Yoga.Node.create(config);
    created.push(n);
    if (v.style) applyStyle(n, v.style, kit.tokens.space);
    if (v.text && !v.children?.some((c) => !detached(c))) { // measure только у листьев: Yoga падает на узле с measure и детьми
      const { style, text } = v.text;
      n.setMeasureFunc((w, wm) => {
        // ponytail: число не переносится — меряем без предела, а ширину при любом выравнивании обрезаем по доступной (кит рисует с обрезкой); шрифт по ширине не ужимаем
        // допуск float32: Yoga перемеряет лист на его же ширине, округлённой до float32 вниз (61.599998 вместо 61.6); +MEASURE_EPS и округление до сотых дают запас 0.005…0.015 px; w = 0 не трогаем — заглушка считает 0 «без предела»
        const maxW = wm === MeasureMode.Undefined || v.primitive === 'Number' ? Infinity : w > 0 ? r2(w + MEASURE_EPS) : w;
        const k = `${style}\0${text}\0${maxW}`;
        let m = cache.get(k);
        if (!m) { const r = kit.measure(style, text, maxW); m = { width: r.w, height: r.h }; cache.set(k, m); }
        return wm !== MeasureMode.Undefined && m.width > w ? { width: w, height: m.height } : m;
      });
    }
    // line/at/overlay вне потока: их Yoga-узлы строятся в walk, когда известен родитель
    v.children?.filter((c) => !detached(c)).forEach((c, i) => n.insertChild(build(c), i));
    return n;
  };

  try {
    const yroot = build(root);
    yroot.setWidth(width);
    yroot.calculateLayout(width, undefined);

    const sceneH = yroot.getComputedHeight();
    let bottom = sceneH; // низ самого нижнего overlay-узла: сцена не короче модалки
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
      if (v.primitive) {
        let n = counts.get(prefix) ?? 0, key: string;
        do { n++; key = n === 1 ? prefix : `${prefix}#${n}`; } while (seen.has(key));
        counts.set(prefix, n);
        seen.add(key);
        const node: SceneNode = { key, primitive: v.primitive, rect: { x: r2(x), y: r2(yy), w: r2(w), h: r2(h) }, z, props: v.props ?? {} };
        if (clip) node.clip = clip;
        if (rotate !== undefined) node.rotate = Math.round(rotate * 1e4) / 1e4; // 0.0001: при 0.01 конец длинного отрезка уезжает на px
        if (v.role) node.role = v.role;
        if (v.label !== undefined) node.label = v.label;
        nodes.push(node);
        if (v.on) handlers.set(key, v.on);
      }
      if (v.clip) {
        const own = { x: r2(x), y: r2(yy), w: r2(w), h: r2(h) };
        clip = clip ? intersect(clip, own) : own;
      }
      const cz = v.primitive ? z + 1 : z;
      // content-box: rect без padding; от него считаются доли line/at (лениво: вызовы в wasm дорогие)
      const contentBox = () => {
        const pl = y.getComputedPadding(Edge.Left), pt = y.getComputedPadding(Edge.Top);
        return { x: x + pl, y: yy + pt, w: w - pl - y.getComputedPadding(Edge.Right), h: h - pt - y.getComputedPadding(Edge.Bottom) };
      };
      // подписи в точках (оси графиков): без style.w ширина — текст с запасом (float32 в Yoga и округление rect не должны её сузить, иначе кит переносит по буквам); в пределах сцены
      const isLabel = (c: VNode) => !!(c.at && !c.line && !c.overlay && c.text && c.style?.w === undefined && !c.children?.some((k) => !detached(k)));
      const labelBox = (c: VNode, cb: Rect) => {
        const m = kit.measure(c.text!.style, c.text!.text, Infinity), w = Math.ceil(m.w + 0.05);
        const x = Math.max(0, Math.min(cb.x + c.at![0] * cb.w - w / 2, width - w));
        return { x, y: cb.y + c.at![1] * cb.h - m.h / 2, w, h: m.h };
      };
      // ponytail: прореживание равномерным шагом — наименьшее k, при котором подписи 0, k, 2k… не пересекаются с зазором; последняя — только если не пересекается с показанными (иначе скрыта она, ряд не мигает при дописывании меток); скрытая подпись остаётся узлом с пустым текстом — ключи стабильны (AC-4); upgrade — усечение «…»
      const hidden = new Set<VNode>();
      const boxes = new Map<VNode, { x: number; y: number; w: number; h: number }>(); // один замер на подпись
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
        if (c.overlay) {
          const wrap = Yoga.Node.create(config);
          created.push(wrap);
          wrap.setWidth(width);
          wrap.setHeight(sceneH);
          const oc = { ...c, style: { ...c.style, absolute: c.style?.absolute ?? true } };
          const yc = build(oc);
          wrap.insertChild(yc, 0);
          wrap.calculateLayout(width, sceneH);
          bottom = Math.max(bottom, yc.getComputedTop() + yc.getComputedHeight());
          walk(oc, yc, 0, 0, prefix, OVERLAY_Z + cz);
        } else if (c.line || c.at) {
          const cb = contentBox();
          // подпись без style.w/h: размер даёт measure, иначе 1 единица
          const m = c.text && !boxes.has(c) && !c.children?.some((k) => !detached(k)) ? kit.measure(c.text.style, c.text.text, Infinity) : undefined;
          const lb = boxes.get(c), dw = lb?.w ?? m?.w ?? kit.tokens.space, dh = lb?.h ?? m?.h ?? kit.tokens.space;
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
