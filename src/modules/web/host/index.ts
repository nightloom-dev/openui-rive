// Host (SPEC §6.1): one WebGL2 canvas, own rAF loop, artboard instances pooled by SceneNode.key; rects spring and
// snap to device px, clip, viewport scroll with culling.
import type { Artboard, File, Renderer, RiveCanvas, StateMachineInstance, ViewModelInstance } from '@rive-app/webgl2-advanced';
import type { Rect, Scene, SceneNode } from '../../../contracts';
import { diffScene, nodeMatrix, overlaps, snap, turnedBounds } from './diff';
import { stepSpring, type SpringTokens } from './spring';

export interface HostOptions {
  /** Rive runtime (`@rive-app/webgl2-advanced`, ADR-0004) and the kit file loaded with it. */
  rive: RiveCanvas;
  file: File;
  /** Device px per CSS px. Default: `window.devicePixelRatio`, read every frame. */
  dpr?: number;
  /** How long a node that left the scene plays `exit` before its instance is removed. Default 300. */
  exitMs?: number;
  /** Viewport height in CSS px; a taller scene scrolls by wheel and touch. Default: the scene height (no scroll). */
  height?: number;
  /** Rect spring of kept keys: `Kit.tokens`. Default 170 / 26, the kit stub's and kitgen's values. */
  tokens?: SpringTokens;
}

export interface HostStats {
  /** Live instances: one per scene node whose primitive (or `Fallback`) has an artboard in the kit. */
  instances: number;
  /** Instances of removed keys still playing `exit`. */
  exiting: number;
  /** Instances created since start. Kept keys reuse theirs, so this grows only with new keys. */
  created: number;
  /** Instances drawn in the last frame: those on screen and inside their clip. */
  drawn: number;
  /** Scene px scrolled off the top of the viewport. */
  scrollY: number;
}

export interface Host {
  /** Diff against the previous scene by key: new keys enter, gone keys exit, kept keys get only their changes. */
  setScene(scene: Scene): void;
  /** Advance all instances by `dt` seconds and draw. The host's own rAF loop calls it every frame. */
  frame(dt: number): void;
  stats(): HostStats;
  destroy(): void;
}

interface Inst {
  node: SceneNode;
  ab: Artboard;
  sm: StateMachineInstance | null;
  vmi: ViewModelInstance | null;
  /** View model property name -> Rive DataType (`string`, `number`, `boolean`, `enumType`, `trigger`, ...). */
  types: Map<string, string>;
  /** Drawn rect (CSS px), springing toward `node.rect`; `v` is its velocity. */
  rect: Rect;
  v: Rect;
}

/** WebGL2Renderer methods of the 2.60.0 runtime that its .d.ts lacks: save, then clip to a rect in canvas px; restore. */
interface ClipRect {
  saveClipRect(left: number, top: number, right: number, bottom: number): void;
  restoreClipRect(): void;
}

const DEFAULT_TOKENS: SpringTokens = { springStiffness: 170, springDamping: 26 };

export function createHost(
  canvas: HTMLCanvasElement,
  { rive, file, dpr: fixedDpr, exitMs = 300, height, tokens = DEFAULT_TOKENS }: HostOptions,
): Host {
  const renderer = rive.makeRenderer(canvas) as Renderer & ClipRect;
  const m = new rive.Mat2D();
  const artboards = new Set<string>();
  for (let i = 0; i < file.artboardCount(); i++) {
    const ab = file.artboardByIndex(i);
    artboards.add(ab.name);
    ab.delete();
  }
  const types = new Map<string, Map<string, string>>(); // per artboard name
  const pool = new Map<string, Inst>();
  let exiting: { inst: Inst; until: number }[] = [];
  let nodes = new Map<string, SceneNode>();
  let scene: Scene | null = null;
  let order: Inst[] = [];
  let clock = 0;
  let created = 0;
  let drawn = 0;
  let scrollY = 0;
  let maxScroll = 0;
  let viewH = 0;

  // Draw order: z, then order in `nodes` (sort is stable); exiting instances keep their last z.
  const reorder = () => {
    order = [...(scene?.nodes ?? []).flatMap((n) => pool.get(n.key) ?? []), ...exiting.map((e) => e.inst)].sort((a, b) => a.node.z - b.node.z);
  };

  // A kit may lack a primitive or a property (KIT.md): skip silently, draw `Fallback` if the kit has it.
  function writeProps({ vmi, types: t }: Inst, props: SceneNode['props']) {
    if (!vmi) return;
    for (const [k, v] of Object.entries(props)) {
      const type = t.get(k);
      if (typeof v === 'string' && type === 'string') vmi.string(k).value = v;
      else if (typeof v === 'string' && type === 'enumType') vmi.enum(k).value = v;
      else if (typeof v === 'number' && type === 'number') vmi.number(k).value = v;
      else if (typeof v === 'boolean' && type === 'boolean') vmi.boolean(k).value = v;
    }
  }

  const fire = (i: Inst, trigger: 'enter' | 'exit') => {
    const has = i.types.get(trigger) === 'trigger';
    if (has) i.vmi!.trigger(trigger).trigger();
    return has;
  };

  function spawn(node: SceneNode) {
    const name = artboards.has(node.primitive) ? node.primitive : artboards.has('Fallback') ? 'Fallback' : null;
    if (!name) return;
    const ab = file.artboardByName(name);
    // KIT.md: one state machine `SM` per artboard; files without it get their first one.
    const smCount = ab.stateMachineCount();
    const smDef = Array.from({ length: smCount }, (_, k) => ab.stateMachineByIndex(k)).find((s) => s.name === 'SM') ?? (smCount ? ab.stateMachineByIndex(0) : null);
    const sm = smDef ? new rive.StateMachineInstance(smDef, ab) : null;
    const vm = file.defaultArtboardViewModel(ab);
    const vmi = vm ? vm.instance() : null; // own VM instance per node (probe S2)
    if (vmi) {
      if (sm) sm.bindViewModelInstance(vmi);
      else ab.bindViewModelInstance(vmi);
    }
    if (!types.has(name)) types.set(name, new Map((vm?.getProperties() ?? []).map((p) => [p.name, String(p.type)])));
    const inst: Inst = { node, ab, sm, vmi, types: types.get(name)!, rect: { ...node.rect }, v: { x: 0, y: 0, w: 0, h: 0 } };
    writeProps(inst, node.props);
    fire(inst, 'enter');
    pool.set(node.key, inst);
    created++;
  }

  function destroyInst(i: Inst) {
    i.sm?.delete();
    i.vmi?.unref();
    i.ab.delete();
  }

  function retire(key: string) {
    const inst = pool.get(key);
    if (!inst) return;
    pool.delete(key);
    if (fire(inst, 'exit')) exiting.push({ inst, until: clock + exitMs / 1000 });
    else destroyInst(inst);
  }

  function frame(dt: number) {
    clock += dt;
    if (exiting.some((e) => e.until <= clock)) {
      for (const e of exiting) if (e.until <= clock) destroyInst(e.inst);
      exiting = exiting.filter((e) => e.until > clock);
      reorder();
    }
    if (!scene) return;
    const dpr = fixedDpr ?? window.devicePixelRatio;
    viewH = height ?? scene.height;
    maxScroll = Math.max(0, scene.height - viewH);
    scrollBy(0); // the scene may have shrunk
    const w = Math.round(scene.width * dpr);
    const h = Math.round(viewH * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      canvas.style.width = `${scene.width}px`;
      canvas.style.height = `${viewH}px`;
    }
    const view = { x: 0, y: 0, w, h };
    const sy = Math.round(scrollY * dpr); // whole device px: scrolling never changes a snapped size
    renderer.clear();
    drawn = 0;
    for (const { ab, sm, node, rect, v } of order) {
      stepSpring(rect, v, node.rect, dt, tokens);
      const d = snap(rect, dpr);
      d.y -= sy;
      // Assign only on change: a write re-lays-out the artboard (Fit.layout: artboard size = rect).
      if (ab.width !== d.w / dpr) ab.width = d.w / dpr;
      if (ab.height !== d.h / dpr) ab.height = d.h / dpr;
      sm?.advance(dt);
      ab.advance(dt);
      const clip = node.clip && snap(node.clip, dpr);
      if (clip) clip.y -= sy;
      const box = turnedBounds(d, node.rotate ?? 0);
      if (!overlaps(box, view) || (clip && !(overlaps(clip, view) && overlaps(clip, box)))) continue;
      [m.xx, m.xy, m.yx, m.yy, m.tx, m.ty] = nodeMatrix(d, node.rotate ?? 0, dpr);
      if (clip) renderer.saveClipRect(clip.x, clip.y, clip.x + clip.w, clip.y + clip.h);
      renderer.save();
      renderer.transform(m);
      ab.draw(renderer);
      renderer.restore();
      if (clip) renderer.restoreClipRect();
      drawn++;
    }
    renderer.flush();
  }

  const scrollBy = (dy: number) => {
    scrollY = Math.min(Math.max(0, scrollY + dy), maxScroll);
  };
  // Wheel and touch scroll the scene only when it is taller than the viewport; otherwise the page scrolls.
  const onWheel = (e: WheelEvent) => {
    if (!maxScroll) return;
    e.preventDefault();
    scrollBy(e.deltaY * [1, 16, viewH][e.deltaMode]!); // pixels, lines, pages
  };
  let touchY = 0;
  const onTouchStart = (e: TouchEvent) => {
    touchY = e.touches[0]!.clientY;
  };
  const onTouchMove = (e: TouchEvent) => {
    if (!maxScroll) return;
    e.preventDefault();
    scrollBy(touchY - e.touches[0]!.clientY);
    touchY = e.touches[0]!.clientY;
  };
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('touchstart', onTouchStart, { passive: true });
  canvas.addEventListener('touchmove', onTouchMove, { passive: false });

  let last = 0;
  let raf = 0;
  const tick = (ts: number) => {
    frame(last ? (ts - last) / 1000 : 0);
    last = ts;
    raf = rive.requestAnimationFrame(tick);
  };
  raf = rive.requestAnimationFrame(tick);

  return {
    setScene(next) {
      const d = diffScene(nodes, next);
      for (const key of d.exit) retire(key);
      for (const { node, props } of d.update) {
        const inst = pool.get(node.key);
        if (!inst) continue;
        inst.node = node;
        writeProps(inst, props);
      }
      for (const node of d.enter) spawn(node);
      nodes = new Map(next.nodes.map((n) => [n.key, n]));
      scene = next;
      reorder();
    },
    frame,
    stats: () => ({ instances: pool.size, exiting: exiting.length, created, drawn, scrollY }),
    destroy() {
      rive.cancelAnimationFrame(raf);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('touchstart', onTouchStart);
      canvas.removeEventListener('touchmove', onTouchMove);
      for (const i of [...pool.values(), ...exiting.map((e) => e.inst)]) destroyInst(i);
      pool.clear();
      exiting = [];
      scene = null;
      order = [];
      m.delete();
      renderer.delete();
    },
  };
}
