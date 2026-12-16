// Проба Y1 (AC-0.3): раскладка Yoga на карточках с measure-callback. Без DOM и node:-импортов.
// Инициализация WASM: `import Yoga from 'yoga-layout'` (WASM встроен base64, без fetch; пакет делает top-level
// await сам) — одинаково в Node (vitest) и в браузере через Vite. 'yoga-layout/load' не берём: dependency-cruiser
// (verify:arch) не резолвит этот subpath exports.
import Yoga, { Edge, FlexDirection, Wrap, Gutter, MeasureMode } from 'yoga-layout';
import type { Node } from 'yoga-layout';

type YogaApi = typeof Yoga;

export interface YogaProbeResult {
  medianMs: number;
  measureCalls: number;
  /** Число узлов с вычисленным layout (ширина и высота заданы, не NaN). */
  rects: number;
}

const ROOT_WIDTH = 800;
const CARD_WIDTH = 120;
const CHAR_WIDTH = 7; // допущение SPEC §5.4: оценка текста по длине строки
const LINE_HEIGHT = 18;

function textSize(text: string, maxWidth: number): { width: number; height: number } {
  const full = text.length * CHAR_WIDTH;
  const width = Math.min(full, maxWidth);
  const lines = Math.max(1, Math.ceil(full / Math.max(maxWidth, CHAR_WIDTH)));
  return { width, height: lines * LINE_HEIGHT };
}

/** Корень (wrap-строка) + карточки с двумя текстовыми узлами; всего `nodes` узлов вместе с корнем. */
export function buildTree(y: YogaApi, nodes: number, onMeasure: () => void): Node {
  const root = y.Node.create();
  root.setWidth(ROOT_WIDTH);
  root.setFlexDirection(FlexDirection.Row);
  root.setFlexWrap(Wrap.Wrap);
  root.setGap(Gutter.All, 8);
  root.setPadding(Edge.All, 8);

  let left = nodes - 1;
  for (let i = 0; left > 0; i++) {
    const card = y.Node.create();
    card.setWidth(CARD_WIDTH);
    card.setPadding(Edge.All, 6);
    root.insertChild(card, root.getChildCount());
    left--;
    for (let t = 0; t < 2 && left > 0; t++, left--) {
      const text = 'Строка карточки '.repeat(1 + ((i + t) % 3));
      const leaf = y.Node.create();
      leaf.setMeasureFunc((width, widthMode) => {
        onMeasure();
        return textSize(text, widthMode === MeasureMode.Undefined ? Infinity : width);
      });
      card.insertChild(leaf, card.getChildCount());
    }
  }
  return root;
}

function countLaidOut(node: Node): number {
  const ok = Number.isFinite(node.getComputedWidth()) && Number.isFinite(node.getComputedHeight());
  let n = ok ? 1 : 0;
  for (let i = 0; i < node.getChildCount(); i++) n += countLaidOut(node.getChild(i));
  return n;
}

export function runYogaProbe({ nodes = 300, runs = 50 } = {}): YogaProbeResult {
  const y = Yoga;
  let measureCalls = 0;
  const times: number[] = [];
  let rects = 0;
  for (let r = 0; r < runs; r++) {
    // Дерево строится заново: пересчёт на каждый чанк идёт по свежему дереву (SPEC §5.4).
    const root = buildTree(y, nodes, () => measureCalls++);
    try {
      const t0 = performance.now();
      root.calculateLayout(ROOT_WIDTH, undefined, 1 /* Direction.LTR */);
      times.push(performance.now() - t0);
      rects = countLaidOut(root);
    } finally {
      root.freeRecursive();
    }
  }
  times.sort((a, b) => a - b);
  return { medianMs: times[Math.floor(times.length / 2)] ?? 0, measureCalls, rects };
}
