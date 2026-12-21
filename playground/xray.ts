// Stream X-Ray (AC-33, UPGRADE_PLAN 4.6.2 п.1, 3, 4): rects, keys and primitive badges over the canvas, and live numbers:
// Remounts, Hot-Swap, FPS, drawn / total, a scale of the stream's chunks. The host is not touched: everything comes
// from the scenes the sandbox hands it and `host.stats()`.
import type { Scene, SceneNode } from '../src/contracts';
import { createFps } from './overlay';

/**
 * Remounts: instances the host created that no new key and no kit swap asked for, i.e. a kept key got a new instance.
 * A new key (a line-flow part `<key>.<n>` included, ADR-0018) and the nodes of a kit swap are allowed to create one.
 * Judged per sample, so a node with no artboard (created < new keys) hides nothing from the next samples.
 */
export function createRemounts() {
  let keys = new Set<string>();
  let created = 0;
  let allowed = 0; // creations a swap announced for the next sample
  let remounts = 0;
  return {
    /** A new stream or a new host: nothing is known about the old keys. */
    reset(createdNow: number) { keys = new Set(); created = createdNow; allowed = 0; remounts = 0; },
    /** The sandbox is about to swap the kit: every node of the current scene gets a new instance. */
    swap(nodes: number) { allowed += nodes; },
    /** After `host.setScene(scene)`; `createdNow` is `host.stats().created`. */
    sample(scene: Scene, createdNow: number) {
      const next = new Set(scene.nodes.map((n) => n.key));
      let fresh = allowed;
      for (const k of next) if (!keys.has(k)) fresh++;
      remounts += Math.max(0, createdNow - created - fresh);
      keys = next;
      created = createdNow;
      allowed = 0;
      return remounts;
    },
    get count() { return remounts; },
  };
}

/** The statement a node comes from: its key without the path inside the component and without a line-flow part `.<n>`. */
export const statementOf = (key: string) => key.split('/')[0]!.replace(/\.\d+$/, '');
/** The statement a source line defines (`root = Stack(...)`, `$price = [0]`), if it starts one. */
export const lineStatement = (line: string) => /^\s*(\$?[\w]+)\s*=/.exec(line)?.[1];
/** Cuts the source `<pre>` into one `<span class="src-line">` per line (text content unchanged); only when text was added since. Lazy: the stream appends plain text, one change per chunk. */
export function wrapLines(pre: HTMLElement) {
  if (pre.childElementCount && pre.childNodes.length === pre.childElementCount) return;
  pre.replaceChildren(...pre.textContent!.split(/(?<=\n)/).map((t) => Object.assign(document.createElement('span'), { className: 'src-line', textContent: t })));
}

const MAX_TICKS = 120;
const div = (cls: string, text = '') => Object.assign(document.createElement('div'), { className: cls, textContent: text });
const span = (cls: string, ...kids: (Node | string)[]) => { const e = document.createElement('span'); e.className = cls; e.append(...kids); return e; };

/** A node's box over the canvas (prototype `.xb`): its rect, a badge with the key and the primitive; a Ghost is an unresolved slot. */
export function xbox(n: SceneNode, hot: boolean) {
  const b = div(n.primitive === 'Ghost' ? 'xb unres' : 'xb');
  Object.assign(b.style, { left: `${n.rect.x}px`, top: `${n.rect.y}px`, width: `${n.rect.w}px`, height: `${n.rect.h}px` });
  const tag = document.createElement('b');
  tag.append(n.key, Object.assign(document.createElement('i'), { textContent: n.primitive === 'Ghost' ? 'unresolved' : n.primitive }));
  b.append(tag);
  b.classList.toggle('hot', hot);
  Object.assign(b.dataset, { key: n.key, primitive: n.primitive });
  return b;
}

/** `onNumber` gets every number of the panel as it changes (the top bar's telemetry shows them with X-Ray off too). */
export function createXray(host: () => { stats(): { created: number; drawn: number; scrollY: number } } | undefined, onNumber?: (id: string, value: string) => void) {
  const layer = div('xray-layer'); // over the canvas, same box as the DOM mirror
  layer.dataset.testid = 'xray-layer';
  Object.assign(layer.style, { position: 'absolute', overflow: 'clip', pointerEvents: 'none', zIndex: '5' });
  const inner = div('xray-inner');
  layer.append(inner);
  // The bar under the artboards (prototype `.xbar`): the numbers in one line, the chunk scale, the controls of main.ts.
  const panel = div('xbar');
  panel.dataset.testid = 'xray-panel';
  const rows = new Map<string, HTMLElement>();
  const row = (id: string, name: string) => {
    const v = span('num xray-value');
    v.dataset.testid = `xray-${id}`;
    rows.set(id, v);
    return span('xray-row', `${name} `, v);
  };
  const scale = div('xray-scale');
  scale.dataset.testid = 'xray-chunks';
  scale.title = 'Chunks of the stream over time';
  const slot = span('xray-extra'); // controls main.ts puts into the bar (the unresolved-slots toggle)
  panel.append(Object.assign(document.createElement('b'), { textContent: 'X-Ray' }), span('hint', 'Hover code ↔ artboard'),
    row('remounts', 'Remounts'), row('swap', 'Hot-Swap'), row('fps', 'FPS'), row('drawn', 'drawn / total'), scale, slot);

  const remounts = createRemounts();
  const fps = createFps();
  let on = false;
  let scene: Scene | undefined;
  let swapMs: number | null = null;
  let chunks: number[] = []; // ms since the first chunk of the stream
  let t0: number | null = null;
  let total = 0;
  let lit: string | null = null; // statement lit from either side
  let src: HTMLElement | undefined;

  const paintRects = () => {
    inner.replaceChildren(...(on && scene ? scene.nodes : []).map((n) => xbox(n, statementOf(n.key) === lit)));
  };
  const light = (id: string | null) => {
    if (id === lit) return;
    lit = id;
    paintRects();
    if (src && lit !== null) wrapLines(src);
    src?.querySelectorAll('.src-line').forEach((l) => l.classList.toggle('src-lit', lit !== null && lineStatement(l.textContent!) === lit));
  };
  // Source line -> its nodes. Canvas -> the line: the topmost node under the pointer (the layer lets events through).
  const onSource = (e: MouseEvent) => {
    if (!on) return;
    wrapLines(src!);
    // by height, not elementFromPoint: an editor's textarea may lie over the lines
    const line = [...src!.children].find((l) => { const r = l.getBoundingClientRect(); return e.clientY >= r.top && e.clientY < r.bottom; });
    light(lineStatement(line?.textContent ?? '') ?? null);
  };
  const onCanvas = (e: PointerEvent) => {
    if (!on || !scene) return;
    const r = layer.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top + (host()?.stats().scrollY ?? 0);
    const hit = scene.nodes.filter((n) => x >= n.rect.x && x < n.rect.x + n.rect.w && y >= n.rect.y && y < n.rect.y + n.rect.h).reduce<SceneNode | undefined>((a, n) => (a && a.z > n.z ? a : n), undefined);
    const id = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom || !hit ? null : statementOf(hit.key);
    light(id);
    if (id) [...src?.querySelectorAll('.src-line') ?? []].find((l) => lineStatement(l.textContent!) === id)?.scrollIntoView({ block: 'nearest' });
  };
  addEventListener('pointermove', onCanvas);
  const paintScale = () => {
    const end = Math.max(1, ...chunks);
    const shown = chunks.length > MAX_TICKS ? chunks.filter((_, i) => i % Math.ceil(chunks.length / MAX_TICKS) === 0) : chunks;
    scale.replaceChildren(...shown.map((ms) => {
      const t = document.createElement('i');
      t.style.left = `${(ms / end) * 100}%`;
      return t;
    }));
    scale.dataset.chunks = String(chunks.length);
  };
  const paintNumbers = () => {
    const s = host()?.stats();
    const set = (id: string, v: string) => { const e = rows.get(id)!; if (e.textContent !== v) { e.textContent = v; onNumber?.(id, v); } };
    set('remounts', s ? String(remounts.count) : '—');
    set('swap', swapMs === null ? '—' : `${swapMs.toFixed(0)} ms`);
    set('fps', fps.fps().toFixed(0));
    set('drawn', s ? `${s.drawn} / ${total}` : `— / ${total}`);
  };
  const loop = (now: number) => {
    fps.tick(now);
    paintNumbers();
    if (on) {
      inner.style.transform = `translateY(${-(host()?.stats().scrollY ?? 0)}px)`;
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);

  return {
    layer,
    panel,
    slot,
    get on() { return on; },
    /** The source `<pre>` the two-way highlight works on; `area` takes the pointer (the pre and what lies over it). */
    bindSource(pre: HTMLElement, area: HTMLElement = pre) {
      src = pre;
      area.addEventListener('pointermove', onSource);
      area.addEventListener('pointerleave', () => light(null));
    },
    set(value: boolean) { on = value; if (!on) light(null); panel.hidden = layer.hidden = !on; paintRects(); paintScale(); paintNumbers(); },
    /** Same box as the shown canvas. */
    place(box: { left: string; top: string; width: string; height: string }) { Object.assign(layer.style, box); },
    /** A new run: its chunks, keys and instance counts start from nothing. */
    reset() { remounts.reset(host()?.stats().created ?? 0); chunks = []; t0 = null; paintScale(); },
    chunk() { const now = performance.now(); t0 ??= now; chunks.push(now - t0); if (on) paintScale(); },
    /** The renderer changed (a new host or none). */
    rebase() { remounts.reset(host()?.stats().created ?? 0); },
    /** The kit swap is about to run: its re-created instances are not remounts. */
    swapping() { remounts.swap(scene?.nodes.length ?? 0); },
    swapped(ms: number) { swapMs = ms; },
    /** After `host.setScene(scene)` (or the 2D draw). */
    scene(next: Scene) {
      scene = next;
      total = next.nodes.length;
      const h = host();
      if (h) remounts.sample(next, h.stats().created);
      if (on) paintRects();
    },
  };
}
