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
const ANCHOR_Z = OVERLAY_Z / 2; // меню якоря: на странице выше неё, ниже Modal; в Modal (cz >= OVERLAY_Z) выше её содержимого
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
    // content-box ≥ 1 px: при 0 (падинги глубокой вложенности съели ширину) Yoga в shrink-to-fit даёт высоты до 1e38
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

const MEASURE_EPS = 0.01; // ponytail: запас 0.005…0.015 px после округления до сотых; шум float32 (полшага) превысит 0.005 на ширинах ≥ 131072 px — тогда допуск брать от ulp(w)

// Yoga wasm падает (memory access out of bounds) и остаётся мёртвым на глубине ~410+ узлов (замер: Stack, row, Card, узлы с measure);
// предел — менее половины. Порог 414–418 измерен без absolute на каждом уровне; с absolute на каждом уровне Yoga падает на 348–350 —
// сейчас недостижимо (absolute только у листа Arc и overlay Modal, overlay — отдельное дерево). Глубже — один Fallback на месте узла: тот же id/owner, ключ не меняется (AC-4).
const MAX_DEPTH = 200;
// AC-6: Yoga экспоненциален по высоте поддерева под контейнером с неопределённой (shrink-to-fit) шириной: ребёнок ряда, ребёнок колонки
// с align/self не stretch. Такой контейнер без своей w при высоте поддерева > MAX_H получает определённую ширину: в ряду `w 0 + grow` (делит ряд,
// не выталкивает соседей), в колонке `w 100%`. Меняется только rect; id/owner/primitive/ключи и число узлов прежние.
// ponytail: MAX_H=12 против 5 в реальных программах (gallery, t1, replays, фикстуры: ×2,4; на 16 Card center глубины 25 — 0,8–2 с); при срабатывании авто-ширина глубоких контейнеров не соблюдается; апгрейд — min-content вместо растяжки
// Остаток после растяжки — полином: хребет обычных колонок с поддеревьями ≤ MAX_H, цена ~ узлы × глубина × 2^высота поддерева. Выше TALL (40) уровней
// порог падает до MAX_H_TALL — по длине пути через контейнер (глубина + высота), не по высоте всего дерева: реальные программы (по замеру макс. 10, галерея с модалом) его не видят. Хребет 150×1 — 0,5 с (было 2,6 с); 185×3 — ~2 с (Yoga на 6000 узлов в глубину 185 даже без растяжек ~2 с, потолок); время Yoga на хребте скачет в 5–10 раз между одинаковыми прогонами.
const MAX_H = 12, TALL = 40, MAX_H_TALL = 3;
const height = (v: VNode): number => 1 + Math.max(0, ...(v.children ?? []).map(height));
// контейнер, у которого все дети вне потока (overlay Modal, absolute), без своих размеров не бывает shrink-to-fit по содержимому: растягивать его нельзя — grow ряда сдвинул бы соседей
const hug = (v: VNode, p?: VNode) => !!v.children && v.style?.w === undefined && !v.children.every((c) => detached(c) || c.style?.absolute) && (p?.style?.dir === 'row' || (v.style?.self ?? p?.style?.align ?? 'stretch') !== 'stretch');
/** Обрезка по MAX_DEPTH и растяжка глубоких shrink-to-fit контейнеров за один проход снизу вверх: [узел, высота поддерева]. */
const fit = (v: VNode, st: { hugged: Set<VNode> }, d = 1, p?: VNode): [VNode, number] => {
  if (d > MAX_DEPTH) return [{ id: v.id, owner: v.owner, primitive: 'Fallback', props: { text: 'nesting too deep' }, text: { style: 'Fallback', text: 'nesting too deep' } }, 1];
  const k = v.children?.map((c) => fit(c, st, d + 1, v)), h = 1 + Math.max(0, ...(k ?? []).filter((_, i) => !detached(v.children![i]!)).map((x) => x[1])); // дети вне потока (overlay/line/at) высоту не дают
  let o = k ? { ...v, children: k.map((x) => x[0]) } : v;
  // ряд: minW 1 — когда текст съел ширину, w 0 + grow даёт ширину 0 — при 0 Yoga считает высоты потомков по другой ширине (egl.34)
  if (h > (d - 1 + h > TALL ? MAX_H_TALL : MAX_H) && hug(v, p)) { o = { ...o, style: p?.style?.dir === 'row' ? { ...v.style, w: 0, ...(v.style?.minW === undefined && v.style?.pad === undefined && { minW: 1 }), grow: v.style?.grow ?? 1 } : { ...v.style, w: '100%' } }; st.hugged.add(o); }
  return [o, h];
};

/** VNode → Yoga → плоская Scene + обработчики по ключу (SPEC §5.4). `deep` — сообщение, если дерево изменено: глубже предела (поддеревья заменены на Fallback) или растянуты глубокие контейнеры. */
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
  // Абзац с inline-разметкой (VNode.flow): жадный перенос по словам через сегменты. Часть (Part) — слова одного сегмента на одной строке без пробелов по краям;
  // пробел между частями разных сегментов — сдвиг x на ширину пробела стиля; ведущие пробелы мягкой строки отбрасываются, `\n` — жёсткий перенос.
  // ponytail: ширина части — measure всего её текста (кит), без кернинга между частями; части одной строки — по верху; апгрейд — перенос в ките
  const space = (style: string) => measure(style, 'x x', Infinity).width - measure(style, 'xx', Infinity).width;
  const flowLines = (runs: VNode[], maxW: number) => {
    type Part = { run: number; part: number; text: string; x: number; y: number; w: number; h: number };
    const out: Part[] = [], count = new Map<number, number>();
    // строка не ниже самого высокого стиля flow: часть, ушедшая на другую строку, не меняет высоту (K2)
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
          if (!line.length && !hard) continue; // пробелы в начале мягкой строки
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
  // min-content (openui_rive-0et.64): ширина самого длинного слова текстового листа или колонки без padding из таких листов; undefined — не текст или своя ширина
  const mcMemo = new Map<VNode, number | undefined>(); // рекурсия по глубоким деревьям без кеша квадратична
  const minContent = (v: VNode): number | undefined => {
    if (mcMemo.has(v)) return mcMemo.get(v);
    const r = minContentOf(v);
    mcMemo.set(v, r);
    return r;
  };
  const minContentOf = (v: VNode): number | undefined => {
    if (v.style?.w === 0 && v.style.grow) return 0; // w 0 + grow: ширина целиком из роста (группа столбцов графика), своего минимума нет
    if (v.style?.w !== undefined) return undefined; // своя ширина (Icon w 2): не текст на естественной ширине
    if (v.text && !v.children) return v.primitive === 'Text' ? longest(v.text.style, v.text.text, /[ \n]+/) : undefined;
    if (v.flow) return Math.max(0, ...v.flow.map((r) => longest(r.text!.style, r.text!.text, /\s+/)));
    if (!v.children) return 0;
    const row = v.style?.dir === 'row', wrapRow = row && !!v.style!.wrap && !v.primitive;
    if (v.primitive !== undefined && v.primitive !== 'Surface') return undefined;
    // b49.18: min-content колонки с графиком и рядом Tabs: padding + самый широкий ребёнок (ряд без wrap — gap); ребёнок wrap-ряда без min-content (Tab) переносится/обрезается measure, даёт 0
    const ms = v.children.filter((c) => !detached(c)).map((c) => minContent(c) ?? (wrapRow ? 0 : undefined));
    if (ms.includes(undefined)) return undefined;
    const pad = v.style?.pad === undefined ? 0 : 2 * toPx(Array.isArray(v.style.pad) ? v.style.pad[1] : v.style.pad);
    // ряд без wrap — только если все дети без минимума (столбцы графика): ряды из текста друг в друге закрепляли бы суммы минимумов каскадом (layout-zero-width)
    if (row && !wrapRow && (ms as number[]).some((m) => m > 0)) return undefined;
    const body = row && !wrapRow ? toPx(v.style!.gap ?? 0) * Math.max(0, ms.length - 1) : Math.max(0, ...(ms as number[]));
    return pad + body;
  };
  // b49.189: min-content по CSS для узла с основой 0 (w 0 + grow) в ряду рядом с соседом естественной ширины (lhs SnippetCardItem, текст IconText):
  // своя ширина (Icon), самое длинное слово (Number не переносится — весь), сумма ряда без wrap + gap, максимум колонки и wrap-ряда, + padding, не меньше minW.
  // Без него сосед забирал ряд по своей ширине, а основа 0 получала 0 — текст слева w 0.
  const floorMemo = new Map<VNode, number>();
  const floor = (v: VNode): number => {
    let r = floorMemo.get(v);
    if (r === undefined) { r = floorOf(v); floorMemo.set(v, r); }
    return r;
  };
  const floorOf = (v: VNode): number => {
    const s = v.style, min = s?.minW === undefined ? 0 : toPx(s.minW);
    if (s?.w !== undefined && !(s.w === 0 && s.grow)) return Math.max(min, toPx(s.w)); // своя ширина; % — 0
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
  // Image в ряду: 4 единицы (32 px при space 8) — минимальная читаемая миниатюра, при 6 (48 px) вылезали ряды, помещавшиеся на базе (Image 33 px на 320); без минимума Yoga сжимал до 0×0. Вне ряда минимума нет (0et.34).
  // ponytail: минимум фиксирован — 4 Image + текст на 240 вытесняют текст за край; апгрейд — минимум от доли ряда
  const IMAGE_MIN = 4;
  // Минимум задаётся не minWidth (Yoga wasm при minWidth у нескольких shrink-детей ряда отдаёт ширины ~1e9 или не сжимает вовсе), а как в CSS: узлы, сжатые Yoga ниже минимума, закрепляются
  // на нём (width, shrink 0), раскладка повторяется — остаток сжимают остальные. Закрепляется только то, что реально не вошло; итераций не больше, чем узлов с минимумом.
  // ponytail: поле и Image узнаются по значениям (w '100%' + minW 8 — forms.ts fieldBox; обёртка shrink 1 с одним Image — content.ts Image): неявная связь, апгрейд — признак в VStyle (types.ts, лид)
  // ponytail: потолок цикла — N+2 раскладок: первый проход, не больше N закреплений, проход soft (ряд из 50 текстов — 3 раскладки, 2.3–3.5 → 3.6–6.2 мс под нагрузкой)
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
    // ряд без wrap: текст (колонка текстовых листов) сжимается, но не уже самого длинного слова; Image — не уже IMAGE_MIN; основа 0 — не уже floor. Ряд с полем (fieldBox 0et.34: w 100%, minW 8) не трогаем: поле сжимается первым, подпись естественной ширины.
    if (p?.style?.dir === 'row' && !p.style.wrap && v.style?.minW === undefined && !p.children!.some((c) => c.style?.w === '100%' && c.style.minW === 8)) {
      // основа 0 (w 0 + grow) рядом с соседом естественной ширины держит floor (b49.189); растянутые AC-6 (hugged) не трогаем: их ширина — обход экспоненты
      const zero = (c: VNode) => c.style?.w === 0 && !!c.style.grow && c.style.minW === undefined && !st.hugged.has(c);
      if (v.style?.w === undefined) {
        if (v.children?.length === 1 && v.children[0]!.primitive === 'Image' && v.style?.shrink === 1) mined.push([n, IMAGE_MIN * kit.tokens.space, false]);
        else {
          const mc = v.primitive === undefined || v.primitive === 'Text' ? minContent(v) : undefined;
          if (mc) mined.push([n, mc, v.style?.shrink === undefined]);
          // без своего минимума (Number, Tag, Icon): при переполнении из-за соседа с основой 0 сжимается сам (Number обрезается по доступной), а не выталкивает ряд за край
          else if (v.style?.shrink === undefined && p.children!.some(zero)) mined.push([n, 0, true]);
        }
      // shrink 1 при основе 0 раскладку не меняет, нужен закреплению
      } else if (zero(v) && p.children!.some((c) => c !== v && !detached(c) && c.style?.w === undefined)) {
        const m = floor(v);
        if (m) { n.setFlexShrink(1); mined.push([n, m, false]); }
      }
    }
    if (v.text && !v.children?.some((c) => !detached(c))) { // measure только у листьев: Yoga падает на узле с measure и детьми
      const { style, text } = v.text;
      n.setMeasureFunc((w, wm) => {
        // ponytail: число не переносится — меряем без предела, а ширину при любом выравнивании обрезаем по доступной (кит рисует с обрезкой); шрифт по ширине не ужимаем
        // допуск float32: Yoga перемеряет лист на его же ширине, округлённой до float32 вниз (61.599998 вместо 61.6); +MEASURE_EPS и округление до сотых дают запас 0.005…0.015 px; w = 0 не трогаем — заглушка считает 0 «без предела»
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
    // line/at/overlay вне потока: их Yoga-узлы строятся в walk, когда известен родитель
    v.children?.filter((c) => !detached(c)).forEach((c, i) => n.insertChild(build(c, v), i));
    return n;
  };

  try {
    const yroot = calc(() => build(root!), (y) => { y.setWidth(width); y.calculateLayout(width, undefined); });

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
      const emit = (pre: string, prim: NonNullable<VNode['primitive']>, rect: Rect, props: SceneNode['props'], src: VNode) => {
        let n = counts.get(pre) ?? 0, key: string;
        do { n++; key = n === 1 ? pre : `${pre}#${n}`; } while (seen.has(key));
        counts.set(pre, n);
        seen.add(key);
        const node: SceneNode = { key, primitive: prim, rect, z, props };
        if (clip) node.clip = clip;
        if (rotate !== undefined) node.rotate = Math.round(rotate * 1e4) / 1e4; // 0.0001: при 0.01 конец длинного отрезка уезжает на px
        if (src.role) node.role = src.role;
        if (src.label !== undefined) node.label = src.label;
        if (src.custom) node.custom = src.custom;
        if (src.chart) node.chart = src.chart;
        nodes.push(node);
        if (src.on) handlers.set(key, src.on);
      };
      if (v.primitive) emit(prefix, v.primitive, { x: r2(x), y: r2(yy), w: r2(w), h: r2(h) }, v.props ?? {}, v);
      // ponytail: ссылка, разбитая переносом, — две кнопки с тем же действием (в зеркале две роли); апгрейд — одна роль на ссылку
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
      // content-box: rect без padding; от него считаются доли line/at (лениво: вызовы в wasm дорогие)
      let cbm: Rect | undefined; // кеш на родителя: 4 вызова wasm на ребёнка дороги
      const contentBox = (): Rect => cbm ??= (() => {
        const pl = y.getComputedPadding(Edge.Left), pt = y.getComputedPadding(Edge.Top);
        return { x: x + pl, y: yy + pt, w: w - pl - y.getComputedPadding(Edge.Right), h: h - pt - y.getComputedPadding(Edge.Bottom) };
      })();
      // подписи в точках (оси графиков): без style.w ширина — текст с запасом (float32 в Yoga и округление rect не должны её сузить, иначе кит переносит по буквам); в пределах сцены
      const isLabel = (c: VNode) => !!(c.at && !c.line && !c.overlay && c.text && c.style?.w === undefined && !c.children?.some((k) => !detached(k)));
      const labelBox = (c: VNode, cb: Rect) => {
        const m = measure(c.text!.style, c.text!.text, Infinity), w = Math.ceil(m.width + 0.05);
        const x = Math.max(0, Math.min(cb.x + c.at![0] * cb.w - w / 2, width - w));
        return { x, y: cb.y + c.at![1] * cb.h - m.height / 2, w, h: m.height };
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
        if (c.overlay === 'anchor') {
          // отдельная раскладка: ширина якоря (не шире сцены), под якорем, левее при выходе за правый край; форма не сдвигается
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
          // подпись at без style.w/h: размер даёт measure (maxWidth = style.w, если задан), иначе 1 единица; line и узел с детьми в потоке — без measure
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
