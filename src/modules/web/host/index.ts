// Host (SPEC §6.1): one WebGL2 canvas, own rAF loop, artboard instances pooled by SceneNode.key.
import type { Artboard, File, RiveCanvas, StateMachineInstance, ViewModelInstance } from '@rive-app/webgl2-advanced';
import type { Scene, SceneNode } from '../../../contracts';
import { diffScene, nodeMatrix } from './diff';

export interface HostOptions {
  /** Rive runtime (`@rive-app/webgl2-advanced`, ADR-0004) and the kit file loaded with it. */
  rive: RiveCanvas;
  file: File;
  /** Device px per CSS px. Default: `window.devicePixelRatio`, read every frame. */
  dpr?: number;
  /** How long a node that left the scene plays `exit` before its instance is removed. Default 300. */
  exitMs?: number;
}

export interface HostStats {
  /** Live instances: one per scene node whose primitive (or `Fallback`) has an artboard in the kit. */
  instances: number;
  /** Instances of removed keys still playing `exit`. */
  exiting: number;
  /** Instances created since start. Kept keys reuse theirs, so this grows only with new keys. */
  created: number;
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
}

export function createHost(canvas: HTMLCanvasElement, { rive, file, dpr: fixedDpr, exitMs = 300 }: HostOptions): Host {
  const renderer = rive.makeRenderer(canvas);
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
    const inst: Inst = { node, ab, sm, vmi, types: types.get(name)! };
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
    const w = Math.round(scene.width * dpr);
    const h = Math.round(scene.height * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      canvas.style.width = `${scene.width}px`;
      canvas.style.height = `${scene.height}px`;
    }
    for (const { ab, sm, node } of order) {
      // Assign only on change: a write re-lays-out the artboard (Fit.layout: artboard size = rect).
      if (ab.width !== node.rect.w) ab.width = node.rect.w;
      if (ab.height !== node.rect.h) ab.height = node.rect.h;
      sm?.advance(dt);
      ab.advance(dt);
    }
    renderer.clear();
    for (const { ab, node } of order) {
      [m.xx, m.xy, m.yx, m.yy, m.tx, m.ty] = nodeMatrix(node.rect, node.rotate ?? 0, dpr);
      renderer.save();
      renderer.transform(m);
      ab.draw(renderer);
      renderer.restore();
    }
    renderer.flush();
  }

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
    stats: () => ({ instances: pool.size, exiting: exiting.length, created }),
    destroy() {
      rive.cancelAnimationFrame(raf);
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
