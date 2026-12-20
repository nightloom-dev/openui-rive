// Общий чекер AC-4 для посимвольных/чанковых стримов (ghosts.test.ts, gallery.test.ts). Не тест.
import { sceneProblems, type Core, type CustomComponentSpec, type LibrarySpec, type Scene } from '../../src/contracts/index';
import { createCore } from '../../src/index';

export const cut = (s: string, n: number) => Array.from({ length: Math.ceil(s.length / n) }, (_, i) => s.slice(i * n, (i + 1) * n));
export const hasPrefix = (s: Scene, x: string) => s.nodes.some((n) => n.key.replace(/#\d+$/, '') === x || n.key.startsWith(`${x}/`) || n.key.startsWith(`${x}.`));

/**
 * Узкое правило AC-4: `x/~ghost` исчезает, только если в том же кадре (а) есть узлы x (`x`, `x/`, `x.`), (б) появились узлы или призраки
 * детей x (ссылки из statement x) либо (в) значение x — не вызов компонента. Значение берём из полной программы.
 */
/** ADR-0018: продолжение переноса inline-flow — ключ `<ключ отрезка>.<n>` (n ≥ 1) при узле Text на `<ключ отрезка>`; это раскладка, не узел AC-4. */
export const isFlowPart = (scene: Scene, k: string) => {
  const part = /^(.+)\.[1-9]\d*$/.exec(k)?.[1];
  return !!part && scene.nodes.some((x) => x.key === part && x.primitive === 'Text');
};

export function allowed(scene: Scene, x: string, program: string) {
  if (hasPrefix(scene, x)) return true;
  const m = new RegExp(`(?:^|\\n)${x} = (.*)`).exec(program);
  if (!m) return false;
  if (!/^[A-Z]\w*\(/.test(m[1]!)) return true;
  // потомки x через statements (x = Stack([y]), y = Stack([z, w])): узлы и призраки внуков, в том числе ещё не определённых, тоже содержимое x
  const kids = new Set<string>(), todo = [m[1]!];
  while (todo.length) for (const r of todo.pop()!.replace(/"(?:[^"\\]|\\.)*"/g, '').matchAll(/\b([a-z]\w*)\b/g)) {
    const k = r[1]!;
    if (k === x || kids.has(k)) continue;
    kids.add(k);
    const d = new RegExp(`(?:^|\\n)${k} = (.*)`).exec(program);
    if (d) todo.push(d[1]!);
  }
  return [...kids].some((k) => hasPrefix(scene, k) || scene.nodes.some((n) => n.key.startsWith(`${k}/~ghost`)));
}

export interface StreamOpts {
  library?: LibrarySpec;
  ghosts?: boolean;
  customComponents?: CustomComponentSpec[];
  /** Проверять «призрак рядом с узлом x» (только программы из элементов, не из значений). */
  elements?: boolean;
  width?: number;
  /** Нулевой rect у узла с primitive — нарушение на каждом кадре. */
  zeroRect?: boolean;
  /** После push, до layout; `true` — действие пользователя (клик по вкладке), память «что было в прошлых кадрах» обнуляется. */
  afterPush?(c: Core, text: string): boolean | void;
}

/**
 * Инвариант AC-4 после каждого push: узел с primitive, появившись, не исчезает и не меняет примитив; призрак `x/~ghost` исчезает
 * только с содержимым x (`allowed`); порядок ранее появившихся ключей не меняется; sceneProblems пуст; в строгом режиме нет призраков ссылок.
 * Возвращает нарушения (пусто — хорошо), ядро после end(), финальную сцену и сцену reset(всё) для сравнения.
 */
export function streamCheck(program: string, chunks: string[], opts: StreamOpts = {}) {
  const { width = 400 } = opts;
  const ghosts = opts.ghosts ?? true; // без опции — режим «с призраками» (ядро по умолчанию без них)
  const c = createCore({ library: opts.library, ghosts, customComponents: opts.customComponents });
  const viol: string[] = [];
  let seen = new Map<string, string>();
  let prev: Scene | undefined, text = '', sawGhost = false, maxUp = 0;
  const compGhosts = new Set<string>(); // `P/ghost` — собственная заглушка Image без src (не призрак ссылки)
  for (const chunk of chunks) {
    c.push(chunk);
    text += chunk;
    const at = JSON.stringify(text.slice(-30));
    try {
      if (opts.afterPush?.(c, text)) { seen = new Map(); prev = undefined; }
      const scene = c.layout(width);
      for (const p of sceneProblems(scene)) viol.push(`${p} @${at}`);
      if (opts.zeroRect) for (const n of scene.nodes) if (n.primitive !== 'Ghost' && (!(n.rect.w > 0) || !(n.rect.h > 0))) viol.push(`нулевой rect ${n.key} ${n.primitive} @${at}`);
      for (const [k, p] of [...seen]) {
        const n = scene.nodes.find((x) => x.key === k);
        if (n) { if (n.primitive !== p) viol.push(`${k} сменил примитив ${p} -> ${n.primitive} @${at}`); continue; }
        seen.delete(k); // исчезновение проверяется один раз, в кадре, где оно случилось
        // Image без src рисует Ghost на `P/ghost`, src приходит на `P/image`: замена Ghost -> Image на одном пути (components-content.test.ts)
        if (p === 'Ghost' && /\/ghost$/.test(k) && scene.nodes.some((x) => x.key === k.replace(/ghost$/, 'image') && x.primitive === 'Image')) continue;
        if (isFlowPart(scene, k)) continue; // ADR-0018: продолжение переноса — раскладка; первая часть держит AC-4
        const g = /^(.+)\/~ghost(#\d+)?$/.exec(k);
        if (!g) viol.push(`${k} пропал @${at}`);
        else if (!allowed(scene, g[1]!, program)) viol.push(`призрак ${k} исчез без содержимого @${at}`);
      }
      for (const n of scene.nodes) {
        if (n.primitive !== 'Ghost') continue;
        sawGhost = true;
        if (!ghosts) { viol.push(`Ghost при ghosts:false ${n.key} @${at}`); continue; } // строгий режим: любой Ghost, и Image без src тоже (0et.60)
        if (/\/ghost$/.test(n.key)) { compGhosts.add(n.key); continue; } // позже должна смениться на P/image (проверка в конце)
        if (opts.elements && hasPrefix({ ...scene, nodes: scene.nodes.filter((x) => x !== n) }, n.key.replace(/\/~ghost.*$/, ''))) viol.push(`${n.key} остался рядом с узлом @${at}`);
      }
      if (prev) { // порядок ранее появившихся ключей не меняется
        // Ссылка-призрак в нескольких слотах: ключи `x/~ghost`, `x/~ghost#2` нумеруются по порядку обхода, поэтому новый призрак раньше по тексту
        // переименовывает прежний (контракт: повтор ключа — суффикс #n). Такие ключи порядок не держат.
        const dup = new Set([...scene.nodes, ...prev.nodes].map((n) => /^(.+\/~ghost)#\d+$/.exec(n.key)?.[1]).filter(Boolean));
        const skip = (k: string) => dup.has(k.replace(/#\d+$/, ''));
        const keys = new Set(scene.nodes.map((n) => n.key)), old = new Set(prev.nodes.map((n) => n.key));
        const a = prev.nodes.map((n) => n.key).filter((k) => keys.has(k) && !skip(k)), b = scene.nodes.map((n) => n.key).filter((k) => old.has(k) && !skip(k));
        if (a.join('\n') !== b.join('\n')) viol.push(`порядок ключей изменился @${at}`);
        for (const n of prev.nodes) { // K2: узлы не подпрыгивают, когда призрак сменяется содержимым (Bar не в счёт: столбец меняет rect по данным)
          const m = n.primitive === 'Ghost' ? undefined : scene.nodes.find((x) => x.key === n.key);
          if (m && !n.key.includes('/bar/') && n.primitive !== 'Bar') maxUp = Math.max(maxUp, n.rect.y - m.rect.y);
        }
      }
      for (const n of scene.nodes) if (!seen.has(n.key)) seen.set(n.key, n.primitive);
      prev = scene;
    } catch (e) { viol.push(`бросил ${String(e)} @${at}`); }
  }
  c.end();
  const final = c.layout(width);
  for (const k of compGhosts) { // заглушка Image обязана смениться картинкой к концу программы
    if (final.nodes.some((n) => n.key === k) && !final.nodes.some((n) => n.key === k.replace(/ghost$/, 'image'))) viol.push(`${k}: заглушка без картинки в финале`);
  }
  const ref = createCore({ library: opts.library, ghosts, customComponents: opts.customComponents });
  ref.reset(chunks.join(''));
  return { viol, core: c, final, ref: ref.layout(width), sawGhost, maxUp };
}
