import type { File, RiveCanvas } from '@rive-app/webgl2-advanced';
import { loadFile } from './rive.ts';
import { alphaAt, colorRun, countColor, diffCount, snapshot, type RGB } from './pixels.ts';
import { createInst, destroyInst, frame, setupCanvas, type Inst, type Rect } from './stage.ts';

const canvas = () => document.getElementById('stage') as HTMLCanvasElement;
const hud = (s: string) => (document.getElementById('hud')!.textContent = s);
const PERSON = 'person_databinding_test.riv';
const PALETTE: RGB[] = [[255, 0, 0], [0, 255, 0], [0, 0, 255]];
const long = 'The quick brown fox jumps over the lazy dog and keeps running far away through the field';

// One renderer per canvas for the lifetime of the page (a second makeRenderer on the same canvas is not a probe goal).
let renderer: ReturnType<RiveCanvas['makeRenderer']> | undefined;
const stage = (rive: RiveCanvas, w: number, h: number, dpr = window.devicePixelRatio) => {
  const c = canvas();
  const d = setupCanvas(c, w, h, dpr);
  renderer ??= rive.makeRenderer(c);
  return { r: renderer, dpr: d, c };
};

const px = (r: Rect, dpr: number): Rect => ({ x: Math.round(r.x * dpr), y: Math.round(r.y * dpr), w: Math.round(r.w * dpr), h: Math.round(r.h * dpr) });

const stats = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y);
  return { mean: +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(2), p95: +s[Math.floor(s.length * 0.95)]!.toFixed(2), max: +s.at(-1)!.toFixed(2) };
};

// gl.finish does not wait for the GPU process in Chromium; a 1x1 readPixels does (software GL in headless CI).
const sync = (c: HTMLCanvasElement) => c.getContext('webgl2')!.readPixels(0, 0, 1, 1, WebGL2RenderingContext.RGBA, WebGL2RenderingContext.UNSIGNED_BYTE, new Uint8Array(4));

// Back-to-back frames. submit = advance + draw calls + flush on the main thread; full = plus the GPU finishing
// (sync). A real rAF loop is bound by the compositor, which in headless software GL takes seconds per frame on
// big canvases, so fps there is derived from `full`; the live rAF loop with a HUD is `live()` for a human on a GPU.
function tightLoop(c: HTMLCanvasElement, draw: (dt: number, phases: { advanceMs: number }) => void, frames: number) {
  draw(0.016, { advanceMs: 0 }); // warm-up: first frame builds shaders and glyph caches
  sync(c);
  const submit: number[] = [];
  const advance: number[] = [];
  const full: number[] = [];
  for (let k = 0; k < frames; k++) {
    const a = performance.now();
    const phases = { advanceMs: 0 };
    draw(0.016, phases);
    const b = performance.now();
    sync(c);
    submit.push(b - a);
    advance.push(phases.advanceMs);
    full.push(performance.now() - a);
  }
  const f = stats(full);
  return { frames, advanceMs: stats(advance), submitMs: stats(submit), fullMs: f, fullFps: +(1000 / f.mean).toFixed(2) };
}

function makeAll(rive: RiveCanvas, file: File, name: string | null, rects: Rect[]): Inst[] {
  return rects.map((r) => createInst(rive, file, name, r));
}

// n cells: 3 hero rects (280x280) top-left where pixels are checked, the rest in small cells around them.
function heroGrid(n: number, cols: number, cw: number, ch: number): Rect[] {
  const rects: Rect[] = [0, 1, 2].map((k) => ({ x: k * 280, y: 0, w: 280, h: 280 }));
  for (let row = 0; rects.length < n; row++) {
    for (let col = 0; col < cols && rects.length < n; col++) {
      const r = { x: col * cw, y: row * ch, w: cw, h: ch };
      if (!(r.x < 840 && r.y < 280)) rects.push(r);
    }
  }
  return rects;
}

// S1 (AC-0.4): n artboard instances from one .riv on one canvas, all drawn every frame.
export async function s1(n = 300, { file: name = PERSON, artboard = null as string | null, cols = 18, cw = 100, ch = 80, frames = 10 } = {}) {
  const { rive, file, ms: loadMs } = await loadFile(name);
  const rects = heroGrid(n, cols, cw, ch);
  const { r, dpr, c } = stage(rive, cols * cw, Math.max(...rects.map((q) => q.y + q.h)));
  const t = performance.now();
  const insts = makeAll(rive, file, artboard, rects);
  const createMs = performance.now() - t;
  // Text-bound string props stay empty (and nothing draws) unless written: write every string property.
  for (const i of insts) for (const p of i.vmi?.getProperties() ?? []) if (String(p.type) === 'string') i.vmi!.string(p.name).value = 'Label';
  const loop = tightLoop(c, (dt, ph) => frame(rive, r, insts, dt, dpr, ph), frames);
  // Proof that all n were drawn: every rect holds at least one non-transparent pixel in the last frame.
  frame(rive, r, insts, 0.016, dpr);
  const img = snapshot(c);
  const drawnCells = rects.filter((q) => {
    const b = px(q, dpr);
    for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) if (alphaAt(img, x, y) > 0) return true;
    return false;
  }).length;
  return { n, drawnCells, file: name, gl2: c.getContext('webgl2') !== null, dpr, canvas: [c.width, c.height], loadMs: +loadMs.toFixed(1), createMs: +createMs.toFixed(1), ...loop };
}

// S2 (AC-0.4): n instances, each with its own VM instance and its own values. Every value is read back; the 3 hero
// instances are drawn and their pixels checked (all 300 drawn per frame is the S1 cost, too slow for software GL).
export async function s2(n = 300, { cols = 18, cw = 100, ch = 80 } = {}) {
  const { rive, file } = await loadFile(PERSON);
  const rects = heroGrid(n, cols, cw, ch);
  const { r, dpr, c } = stage(rive, 840, 280);
  const insts = makeAll(rive, file, null, rects);
  const set = (shift: number) =>
    insts.forEach((i, k) => {
      const [R, G, B] = PALETTE[(k + shift) % 3]!;
      i.vmi!.color('favColor').argb(255, R, G, B);
    });
  insts.forEach((i, k) => {
    i.vmi!.string('name').value = `N${k}`;
    i.vmi!.number('age').value = k;
  });
  set(0);
  const readbackOk = insts.every((i, k) => i.vmi!.number('age').value === k && i.vmi!.string('name').value === `N${k}`);
  const distinctVmi = new Set(insts.map((i) => i.vmi)).size;
  const heroes = (shift: number) => {
    frame(rive, r, insts.slice(0, 3), 0.016, dpr);
    const img = snapshot(c);
    return [0, 1, 2].map((k) => {
      const counts = PALETTE.map((p) => countColor(img, px(rects[k]!, dpr), p));
      const mine = (k + shift) % 3;
      return { own: counts[mine]!, other: counts.reduce((a, v, j) => (j === mine ? a : a + v), 0) };
    });
  };
  const first = heroes(0);
  set(1); // written after the previous frame; the very next frame must show it
  const next = heroes(1);
  return { n, distinctVmi, readbackOk, heroFirst: first, heroNext: next };
}

// S6 (AC-0.4): hot-swap 300 instances A -> B -> A. cold = includes rive.load; warm = file already loaded (prewarm).
export async function s6(n = 300, { cols = 18, cw = 100, ch = 80 } = {}) {
  const A = await loadFile(PERSON);
  const rects = heroGrid(n, cols, cw, ch);
  // Small canvas: destroy/create/submit do not depend on it, only the GPU wait does, and that is not waited for.
  const { r, dpr, c } = stage(A.rive, 300, 200);
  let insts = makeAll(A.rive, A.file, null, rects);
  frame(A.rive, r, insts, 0.016, dpr);
  sync(c);
  const swap = (file: File) => {
    const t0 = performance.now();
    insts.forEach(destroyInst);
    const t1 = performance.now();
    insts = makeAll(A.rive, file, null, rects);
    const t2 = performance.now();
    frame(A.rive, r, insts, 0.016, dpr);
    const t3 = performance.now();
    return { destroyMs: +(t1 - t0).toFixed(1), createMs: +(t2 - t1).toFixed(1), submitMs: +(t3 - t2).toFixed(1), cpuTotalMs: +(t3 - t0).toFixed(1) };
  };
  const B = await loadFile('data_bind_runtime_test.riv');
  const warmAB = swap(B.file);
  const warmBA = swap(A.file);
  const warmAB2 = swap(B.file);
  // Cold: parse the second file again from bytes inside the swap, as a drop of a new .riv would.
  const t = performance.now();
  const B2 = await loadFile('data_bind_runtime_test.riv');
  const coldLoadMs = performance.now() - t;
  const cold = swap(B2.file);
  return { n, bLoadMs: +B.ms.toFixed(1), coldLoadMs: +coldLoadMs.toFixed(1), warmAB, warmBA, warmAB2, cold, coldCpuTotalMs: +(cold.cpuTotalMs + coldLoadMs).toFixed(1) };
}

// S3 (AC-0.5): Layouts artboard in rects of three sizes. Filled = corner pixels inside are opaque, 2 px outside are clear.
export async function s3() {
  const { rive, file } = await loadFile('layout_test.riv');
  const sizes: [number, number][] = [[160, 120], [320, 240], [120, 240]];
  let x = 10;
  const rects = sizes.map(([w, h]) => { const q = { x, y: 10, w, h }; x += w + 10; return q; });
  const { r, dpr, c } = stage(rive, x, 270, 1);
  const insts = makeAll(rive, file, null, rects);
  frame(rive, r, insts, 0.016, dpr);
  frame(rive, r, insts, 0.5, dpr);
  const img = snapshot(c);
  const out = rects.map((q, k) => {
    const inside = [[q.x + 1, q.y + 1], [q.x + q.w - 2, q.y + 1], [q.x + 1, q.y + q.h - 2], [q.x + q.w - 2, q.y + q.h - 2]];
    const outside = [[q.x - 2, q.y + 5], [q.x + q.w + 1, q.y + 5], [q.x + 5, q.y - 2], [q.x + 5, q.y + q.h + 1]];
    const bar = [0x1f, 0xff, 0x00] as RGB;
    return {
      rect: [q.w, q.h],
      artboard: [insts[k]!.ab.width, insts[k]!.ab.height],
      cornersOpaque: inside.every(([a, b]) => alphaAt(img, a!, b!) > 250),
      outsideClear: outside.every(([a, b]) => alphaAt(img, a!, b!) === 0),
      // The green bar sits at the bottom of the artboard: full width, constant height, at the rect's bottom edge.
      barRows: colorRun(img, { x: q.x + 2, y: q.y, w: 1, h: q.h }, bar, 40),
      barFullWidth: countColor(img, { x: q.x, y: q.y + q.h - 1, w: q.w, h: 1 }, bar, 40) >= q.w - 2,
    };
  });
  return { sizes: out, dpr };
}

// S4 (AC-0.5): can the height of a Text be read at a given width? Artboard readback and rendered pixels, plus the canvas fallback.
export async function s4() {
  const { rive, file } = await loadFile('layout_test.riv');
  const { r, dpr, c } = stage(rive, 760, 300, 1);
  const read: { w: number; text: string; artboardH: number; boundsH: number; pixelH: number; canvasLines: number }[] = [];
  const m = document.createElement('canvas').getContext('2d')!;
  m.font = '20px Inter, sans-serif'; // page font, no .ttf is loaded: canvasLines is only a rough monotonicity check
  const wrapLines = (t: string, w: number) => {
    let lines = 1;
    let cur = '';
    for (const word of t.split(' ')) {
      const next = cur ? `${cur} ${word}` : word;
      if (cur && m.measureText(next).width > w) { lines++; cur = word; } else cur = next;
    }
    return lines;
  };
  for (const w of [200, 400]) for (const text of ['One', long]) {
    const i = createInst(rive, file, null, { x: 10, y: 10, w, h: 280 });
    i.ab.textRun('').text = text;
    frame(rive, r, [i], 0.016, dpr);
    frame(rive, r, [i], 0.5, dpr);
    const img = snapshot(c);
    // The first button is the only dark-green shape taller than a row when the text wraps.
    // Button fill (0,128,0): the first contiguous run of rows is the first button, which grows with the wrapped text.
    const pixelH = colorRun(img, { x: 10, y: 10, w, h: 280 }, [0, 128, 0], 20).rows;
    read.push({ w, text: text === 'One' ? 'short' : 'long', artboardH: i.ab.height, boundsH: i.ab.bounds.maxY - i.ab.bounds.minY, pixelH, canvasLines: wrapLines(text, w - 80) });
    destroyInst(i);
  }
  return read;
}

// S5 (AC-0.5), exploratory only: scans local points and compares frames against the idle frame. look.riv has an
// idle animation, so a frame change is NOT proof of a pointer effect (the causal check is s5Vm; kitgen e2e proves frames).
export async function s5(name = 'look.riv', artboard = 'Avatar 1', w = 300, h = 300) {
  const { rive, file } = await loadFile(name);
  const { r, dpr, c } = stage(rive, w + 40, h + 40, 1);
  const rect = { x: 20, y: 20, w, h };
  const i = createInst(rive, file, artboard, rect);
  frame(rive, r, [i], 0.016, dpr);
  frame(rive, r, [i], 0.3, dpr);
  const idle = snapshot(c);
  const hits: { x: number; y: number; diff: number }[] = [];
  let downDiff = 0;
  for (let y = 10; y < rect.h; y += rect.h / 10) {
    for (let x = 10; x < rect.w; x += rect.w / 10) {
      i.sm!.pointerMove(x, y, 0);
      frame(rive, r, [i], 0.3, dpr);
      const d = diffCount(idle, snapshot(c), rect);
      if (d > 0) hits.push({ x, y, diff: d });
    }
  }
  // Press on the strongest hover point, then release and leave.
  const best = hits.sort((a, b) => b.diff - a.diff)[0];
  if (best) {
    i.sm!.pointerMove(best.x, best.y, 0);
    frame(rive, r, [i], 0.3, dpr);
    const hovered = snapshot(c);
    i.sm!.pointerDown(best.x, best.y, 0);
    frame(rive, r, [i], 0.3, dpr);
    downDiff = diffCount(hovered, snapshot(c), rect);
    i.sm!.pointerUp(best.x, best.y, 0);
    i.sm!.pointerExit(best.x, best.y, 0);
    frame(rive, r, [i], 0.5, dpr);
  }
  const back = diffCount(idle, snapshot(c), rect);
  return { hasListeners: rive.hasListeners(i.sm!), pointsChanged: hits.length, best: best ?? null, pressDiff: downDiff, afterExitDiffVsIdle: back };
}

// S5 (AC-0.5): the listItem artboard exposes `isHovered` in its VM. Does a pointer over it set the VM boolean
// (hover readable by the host), and does the frame change (pixels)?
export async function s5Vm() {
  const { rive, file } = await loadFile('data_binding_lists.riv');
  const { r, dpr, c } = stage(rive, 264, 80, 1);
  const rect = { x: 20, y: 20, w: 224, h: 40 };
  const i = createInst(rive, file, 'listItem', rect);
  i.vmi!.string('label').value = 'hover me';
  frame(rive, r, [i], 0.016, dpr);
  frame(rive, r, [i], 0.5, dpr);
  const idle = snapshot(c);
  const before = i.vmi!.boolean('isHovered').value;
  i.sm!.pointerMove(100, 20, 0);
  frame(rive, r, [i], 0.5, dpr);
  const hoveredByPointer = i.vmi!.boolean('isHovered').value;
  const pointerDiff = diffCount(idle, snapshot(c), rect);
  i.sm!.pointerExit(100, 20, 0);
  frame(rive, r, [i], 0.5, dpr);
  i.vmi!.boolean('isHovered').value = true;
  frame(rive, r, [i], 0.5, dpr);
  const vmWriteDiff = diffCount(idle, snapshot(c), rect);
  return { isHoveredBefore: before, isHoveredAfterPointer: hoveredByPointer, pointerDiffPixels: pointerDiff, vmWriteDiffPixels: vmWriteDiff, hasListeners: rive.hasListeners(i.sm!) };
}

// AC-0.5 structure listing: basis for kit-lint.
export { describe } from './rive.ts';

// S8 (AC-0.6, P3): VM list filled from code. Path vertices from VM numbers need a file with a bound path: not available (fixme in e2e).
export async function s8List() {
  const { rive, file } = await loadFile('data_binding_lists.riv');
  const { r, dpr, c } = stage(rive, 600, 540, 1);
  const main = createInst(rive, file, 'Main', { x: 10, y: 10, w: 562, h: 507 });
  const list = main.vmi!.list('menu');
  const before = list.size;
  const item = file.viewModelByName('listItem');
  for (const label of ['alpha', 'beta', 'gamma', 'delta']) {
    const v = item.instance();
    v.string('label').value = label;
    list.addInstance(v);
  }
  frame(rive, r, [main], 0.016, dpr);
  const afterAdd = list.size;
  const labels = Array.from({ length: list.size }, (_, k) => list.instanceAt(k).string('label').value);
  const drawnA = snapshot(c);
  list.removeInstanceAt(0);
  frame(rive, r, [main], 0.5, dpr);
  const drawnB = snapshot(c);
  return { before, afterAdd, afterRemove: list.size, labels, frameChangedOnRemove: diffCount(drawnA, drawnB, { x: 0, y: 0, w: c.width, h: c.height }) > 0 };
}

export async function webgl2() {
  const c = document.createElement('canvas');
  const gl = c.getContext('webgl2');
  const ext = gl?.getExtension('WEBGL_debug_renderer_info');
  return { ok: gl !== null, renderer: gl && ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : null };
}

// Manual: continuous rAF loop with an fps overlay (HUD). Run on a real GPU: `window.__probe.live(300)`; stop with `stopLive()`.
let liveId = 0;
export async function live(n = 300, { cols = 18, cw = 100, ch = 80 } = {}) {
  const { rive, file } = await loadFile(PERSON);
  const rects = heroGrid(n, cols, cw, ch);
  const { r, dpr } = stage(rive, cols * cw, Math.max(...rects.map((q) => q.y + q.h)));
  const insts = makeAll(rive, file, null, rects);
  insts.forEach((i, k) => i.vmi!.color('favColor').argb(255, ...PALETTE[k % 3]!));
  let last = 0;
  let acc = 0;
  let frames = 0;
  const tick = (ts: number) => {
    const dt = last ? (ts - last) / 1000 : 0.016;
    last = ts;
    frame(rive, r, insts, dt, dpr);
    acc += dt;
    frames++;
    if (acc >= 0.5) {
      hud(`${n} instances: ${(frames / acc).toFixed(1)} fps`);
      acc = 0;
      frames = 0;
    }
    liveId = requestAnimationFrame(tick);
  };
  liveId = requestAnimationFrame(tick);
  return 'running';
}
export const stopLive = async () => cancelAnimationFrame(liveId);
