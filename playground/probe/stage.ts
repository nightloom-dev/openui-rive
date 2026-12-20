import type { Artboard, File, RiveCanvas, StateMachineInstance, ViewModelInstance } from '@rive-app/webgl2-advanced';

type Renderer = ReturnType<RiveCanvas['makeRenderer']>;
export interface Rect { x: number; y: number; w: number; h: number }
export interface Inst { ab: Artboard; sm: StateMachineInstance | null; vmi: ViewModelInstance | null; rect: Rect }

export function setupCanvas(canvas: HTMLCanvasElement, cssW: number, cssH: number, dpr = window.devicePixelRatio) {
  canvas.style.width = `${cssW}px`;
  canvas.style.height = `${cssH}px`;
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  return dpr;
}

// artboardName null = default artboard. Own VM instance per artboard instance (S2).
export function createInst(rive: RiveCanvas, file: File, artboardName: string | null, rect: Rect): Inst {
  const ab = artboardName ? file.artboardByName(artboardName) : file.defaultArtboard();
  const smCount = ab.stateMachineCount();
  const sm = smCount > 0 ? new rive.StateMachineInstance(ab.stateMachineByIndex(0), ab) : null;
  const vm = file.defaultArtboardViewModel(ab);
  const vmi = vm ? vm.instance() : null;
  if (vmi) {
    if (sm) sm.bindViewModelInstance(vmi);
    else ab.bindViewModelInstance(vmi);
  }
  return { ab, sm, vmi, rect };
}

export function destroyInst(i: Inst) {
  i.sm?.delete();
  i.vmi?.unref();
  i.ab.delete();
}

export function advanceInst(i: Inst, dt: number) {
  const { ab, rect } = i;
  // Assign only on change: a write every frame re-lays-out the artboard.
  if (ab.width !== rect.w) ab.width = rect.w;
  if (ab.height !== rect.h) ab.height = rect.h;
  i.sm?.advance(dt);
  ab.advance(dt);
}

export function drawInst(rive: RiveCanvas, r: Renderer, i: Inst, dpr: number) {
  const { ab, rect } = i;
  r.save();
  // Fit.layout: the artboard size matches the rect; the alignment matrix carries only scale and offset.
  const m = rive.computeAlignment(
    rive.Fit.layout,
    rive.Alignment.center,
    { minX: 0, minY: 0, maxX: rect.w * dpr, maxY: rect.h * dpr },
    { minX: 0, minY: 0, maxX: rect.w, maxY: rect.h },
    dpr,
  );
  m.tx += Math.round(rect.x * dpr);
  m.ty += Math.round(rect.y * dpr);
  r.transform(m);
  ab.draw(r);
  r.restore();
}

// phases (optional) accumulates the time spent in advance, so a probe can split advance from draw.
export function frame(rive: RiveCanvas, r: Renderer, insts: Inst[], dt: number, dpr: number, phases?: { advanceMs: number }) {
  const t = performance.now();
  for (const i of insts) advanceInst(i, dt);
  if (phases) phases.advanceMs += performance.now() - t;
  r.clear();
  for (const i of insts) drawInst(rive, r, i, dpr);
  r.flush();
}
