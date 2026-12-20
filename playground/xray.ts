// Stream X-Ray (AC-33, UPGRADE_PLAN 4.6.2 п.1, 3, 4): rects, keys and primitive badges over the canvas, and live numbers:
// Remounts, Hot-Swap, FPS, drawn / total, a scale of the stream's chunks. The host is not touched: everything comes
// from the scenes the sandbox hands it and `host.stats()`.
import type { Scene } from '../src/contracts';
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

const MAX_TICKS = 120;
const div = (cls: string, text = '') => Object.assign(document.createElement('div'), { className: cls, textContent: text });

export function createXray(host: () => { stats(): { created: number; drawn: number; scrollY: number } } | undefined) {
  const layer = div('xray-layer'); // over the canvas, same box as the DOM mirror
  layer.dataset.testid = 'xray-layer';
  Object.assign(layer.style, { position: 'absolute', overflow: 'clip', pointerEvents: 'none', zIndex: '5' });
  const inner = div('xray-inner');
  layer.append(inner);
  const panel = div('xray-panel');
  panel.dataset.testid = 'xray-panel';
  const rows = new Map<string, HTMLElement>();
  const row = (id: string, name: string) => {
    const v = div('xray-value');
    v.dataset.testid = `xray-${id}`;
    rows.set(id, v);
    const r = div('xray-row');
    r.append(div('xray-name', name), v);
    return r;
  };
  const scale = div('xray-scale');
  scale.dataset.testid = 'xray-chunks';
  const slot = div('xray-extra'); // controls main.ts puts into the panel (the unresolved-slots toggle)
  panel.append(row('remounts', 'Remounts'), row('swap', 'Hot-Swap'), row('fps', 'FPS'), row('drawn', 'drawn / total'), scale, slot);

  const remounts = createRemounts();
  const fps = createFps();
  let on = false;
  let scene: Scene | undefined;
  let swapMs: number | null = null;
  let chunks: number[] = []; // ms since the first chunk of the stream
  let t0: number | null = null;
  let total = 0;

  const paintRects = () => {
    inner.replaceChildren(...(on && scene ? scene.nodes : []).map((n) => {
      const b = div('xray-box');
      Object.assign(b.style, { position: 'absolute', boxSizing: 'border-box', border: '1px solid #ff6a3d', left: `${n.rect.x}px`, top: `${n.rect.y}px`, width: `${n.rect.w}px`, height: `${n.rect.h}px` });
      const tag = div('xray-tag', `${n.primitive} · ${n.key}`);
      Object.assign(tag.style, { position: 'absolute', left: '0', top: '0', font: '10px monospace', color: '#fff', background: 'rgba(255,106,61,.85)', whiteSpace: 'nowrap', maxWidth: '100%', overflow: 'hidden' });
      b.dataset.key = n.key;
      b.dataset.primitive = n.primitive;
      b.append(tag);
      return b;
    }));
  };
  const paintScale = () => {
    const span = Math.max(1, ...chunks);
    const shown = chunks.length > MAX_TICKS ? chunks.filter((_, i) => i % Math.ceil(chunks.length / MAX_TICKS) === 0) : chunks;
    scale.replaceChildren(...shown.map((ms) => {
      const t = div('xray-tick');
      Object.assign(t.style, { position: 'absolute', left: `${(ms / span) * 100}%`, top: '0', bottom: '0', width: '1px', background: '#ff6a3d' });
      return t;
    }));
    scale.dataset.chunks = String(chunks.length);
  };
  const paintNumbers = () => {
    const s = host()?.stats();
    const set = (id: string, v: string) => { const e = rows.get(id)!; if (e.textContent !== v) e.textContent = v; };
    set('remounts', s ? String(remounts.count) : '—');
    set('swap', swapMs === null ? '—' : `${swapMs.toFixed(0)} ms`);
    set('fps', fps.fps().toFixed(0));
    set('drawn', s ? `${s.drawn} / ${total}` : `— / ${total}`);
  };
  const loop = (now: number) => {
    fps.tick(now);
    if (on) {
      paintNumbers();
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
    set(value: boolean) { on = value; panel.hidden = layer.hidden = !on; paintRects(); paintScale(); paintNumbers(); },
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
