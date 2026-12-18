// Sandbox debug overlay (AC-10, AC-12): fps, node count, kit swap time, time to the first ghost.
// Shown with `?debug` or the ` key. The host is not touched: the numbers come from rAF and the scenes the sandbox draws.
import type { Scene } from '../src/contracts';

/** Moving average of frames per second over the last `window` rAF intervals. */
export function createFps(window = 60) {
  const dts: number[] = [];
  let last = 0;
  return {
    tick(now: number) {
      if (last) { dts.push(now - last); if (dts.length > window) dts.shift(); }
      last = now;
    },
    fps: () => (dts.length ? 1000 / (dts.reduce((a, b) => a + b, 0) / dts.length) : 0),
  };
}

/**
 * Time of a kit swap: `ms` from calling `swap` until two frames after it settles (the new kit has been drawn), `cpuMs`
 * until it settles (its own work: load, re-create, layout). The frames are left out of `cpuMs`: headless software GL
 * takes hundreds of ms per frame, seconds when the new layout resizes a tall canvas; e2e checks `cpuMs` (R-18).
 */
export async function measureSwap(swap: () => unknown): Promise<{ ms: number; cpuMs: number }> {
  const t = performance.now();
  await swap();
  const cpuMs = performance.now() - t;
  const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
  await frame();
  await frame();
  return { ms: performance.now() - t, cpuMs };
}

const fmt = (ms: number | null) => (ms === null ? '—' : `${ms.toFixed(1)} ms`);

export function createOverlay() {
  const el = document.createElement('pre');
  el.dataset.testid = 'overlay';
  Object.assign(el.style, { position: 'fixed', right: '8px', bottom: '8px', margin: '0', padding: '6px 8px', font: '12px monospace', background: 'rgba(0,0,0,.7)', color: '#fff', zIndex: '9999', pointerEvents: 'none' });
  document.body.append(el);
  const fps = createFps();
  let nodes = 0;
  let swapped: { ms: number; cpuMs: number } | null = null;
  let streamAt: number | null = null; // first chunk of the current stream
  let pendingAt: number | null = null; // oldest Core change not yet handed to the renderer
  let ghostMs: number | null = null; // from the chunk that brought the ghost to its first frame (info only; -1 while armed)
  let ghostFromStartMs: number | null = null; // from the first chunk of the stream to the first frame with a Ghost (AC-10)
  const show = (on: boolean) => { el.hidden = !on; };
  show(new URLSearchParams(location.search).has('debug'));
  addEventListener('keydown', (e) => { if (e.key === '`') show(el.hidden !== false); });

  const render = () => {
    if (el.hidden) return;
    el.textContent = `fps ${fps.fps().toFixed(0)}\nnodes ${nodes}\nkit swap ${fmt(swapped?.ms ?? null)} (cpu ${fmt(swapped?.cpuMs ?? null)})\nfirst ghost ${fmt(ghostFromStartMs)} (${fmt(ghostMs !== null && ghostMs < 0 ? null : ghostMs)} from its chunk)`;
    el.dataset.ghostMs = ghostFromStartMs === null ? '' : String(ghostFromStartMs);
    el.dataset.ghostChunkMs = ghostMs === null || ghostMs < 0 ? '' : String(ghostMs);
    el.dataset.nodes = String(nodes);
    el.dataset.fps = fps.fps().toFixed(1);
  };
  const loop = (now: number) => { fps.tick(now); render(); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);

  return {
    el,
    /** A new stream starts: the first Core change calls `chunk()`. */
    reset() { streamAt = null; pendingAt = null; ghostMs = null; ghostFromStartMs = null; },
    chunk() { streamAt ??= performance.now(); pendingAt ??= performance.now(); },
    /** The sandbox laid out and handed this scene to the renderer. The first scene with a Ghost node stops the clock
     *  at the next frame (the host's own rAF loop, registered earlier, has drawn it by then). */
    scene(scene: Scene) {
      nodes = scene.nodes.length;
      const t0 = pendingAt;
      pendingAt = null;
      if (streamAt === null || t0 === null || ghostMs !== null || !scene.nodes.some((n) => n.primitive === 'Ghost')) return;
      ghostMs = -1; // armed, so one frame is not counted twice
      requestAnimationFrame(() => { const t = performance.now(); ghostMs = t - t0; ghostFromStartMs = t - streamAt!; });
    },
    /** Time a kit swap (the sandbox calls this around its swap); also in `data-swap-ms` and `data-swap-cpu-ms`. */
    async swap(fn: () => unknown) {
      swapped = await measureSwap(fn);
      Object.assign(el.dataset, { swapMs: String(swapped.ms), swapCpuMs: String(swapped.cpuMs) });
      return swapped;
    },
  };
}
