// A stand-in Rive runtime shared by the web tests: what the host asks of it is recorded, no WebGL.
import type { File, RiveCanvas } from '@rive-app/webgl2-advanced';
import type { KitTokens } from '../../src/contracts';
export interface Draw { from: string; label: string; w: number; h: number; tx: number; ty: number; clip: number[] | null; flags: Record<string, boolean>; numbers: Record<string, number> }

/**
 * A stand-in .riv: `artboards` (each with a VM that has `label` and, if `triggers`, `enter` and `exit`) and `tokens`.
 * `sm`: each artboard has a state machine `SM`, with or without pointer listeners, and the VM booleans of an interactive
 * artboard (KIT.md).
 */
export interface FakeFile { name: string; artboards: string[]; triggers?: boolean; tokens?: Partial<KitTokens>; sm?: 'listeners' | 'none'; numbers?: string[]; patched?: boolean; pulse?: boolean; stream?: boolean; strings?: string[] }

export function fakeRive() {
  const draws: Draw[] = [];
  /** Pointer calls into state machines: `<call> <artboard label> <x>,<y>` in artboard px. */
  const pointers: string[] = [];
  /** Artboard width and `enter` fired at each pointer `down`. */
  const downs: string[] = [];
  /** VM triggers fired: `<trigger> <artboard label>`. */
  const fired: string[] = [];
  /** Writes to the global VM `Stream`: `{ <property>: value }`. */
  const streamLog: Record<string, string | number>[] = [];
  let deleted = 0;
  let sizeWrites = 0;
  const state = { tx: 0, ty: 0, clip: null as number[] | null };
  const renderer = {
    clear: () => draws.splice(0),
    flush() {},
    save() {},
    restore() {},
    transform: (m: { tx: number; ty: number }) => Object.assign(state, { tx: m.tx, ty: m.ty }),
    saveClipRect: (...r: number[]) => (state.clip = r),
    restoreClipRect: () => (state.clip = null),
    delete() {},
  };
  const files = new Map<Uint8Array, unknown>();
  const file = ({ name: fileName, artboards, triggers = true, tokens = {}, sm, numbers = [], patched, pulse, stream, strings = [] }: FakeFile) => {
    const props = [
      { name: 'label', type: 'string' },
      { name: 'name', type: 'string' },
      ...strings.map((name) => ({ name, type: 'string' })),
      ...(triggers ? ['enter', 'exit'].map((name) => ({ name, type: 'trigger' })) : []),
      ...(sm ? ['hover', 'pressed', 'focused', 'disabled'].map((name) => ({ name, type: 'boolean' })) : []),
      ...(patched ? [{ name: 'patched', type: 'trigger' }] : []),
      ...(pulse ? [{ name: 'pulse', type: 'trigger' }] : []),
      ...numbers.map((name) => ({ name, type: 'number' })),
    ];
    const artboard = (name: string) => {
      let w = 0;
      let h = 0;
      const ab = {
        name, label: '', flags: {} as Record<string, boolean>, numbers: {} as Record<string, number>,
        // Like the runtime: reads back as float32; `sizeWrites` counts the writes.
        get width() { return w; },
        set width(v: number) { w = Math.fround(v); sizeWrites++; },
        get height() { return h; },
        set height(v: number) { h = Math.fround(v); sizeWrites++; },
        stateMachineCount: () => (sm ? 1 : 0),
        stateMachineByIndex: () => ({ name: 'SM', listens: sm === 'listeners' }),
        advance() {},
        draw: () => draws.push({ from: `${fileName}/${name}`, label: ab.label, w: ab.width, h: ab.height, tx: state.tx, ty: state.ty, clip: state.clip, flags: { ...ab.flags }, numbers: { ...ab.numbers } }),
        bindViewModelInstance() {},
        delete: () => deleted++,
      };
      return ab;
    };
    let bound: ReturnType<typeof artboard>;
    const t = { enterStagger: 0, ...tokens } as unknown as Record<string, number>; // no stagger unless a test sets it
    const streamVm = {
      name: 'Stream',
      defaultInstance: () => ({
        enum: (k: string) => ({ set value(v: string) { streamLog.push({ [k]: v }); } }),
        number: (k: string) => ({ set value(v: number) { streamLog.push({ [k]: v }); } }),
        unref() {},
      }),
    };
    return {
      artboardCount: () => artboards.length,
      artboardByIndex: (i: number) => artboard(artboards[i]!),
      artboardByName: (name: string) => (bound = artboard(name)),
      defaultArtboardViewModel: () => ({
        getProperties: () => props,
        instance: () => {
          const ab = bound;
          return {
            string: () => ({ set value(v: string) { ab.label = v; } }),
            boolean: (k: string) => ({ set value(v: boolean) { ab.flags[k] = v; } }),
            number: (k: string) => ({ set value(v: number) { ab.numbers[k] = v; } }),
            trigger: (k: string) => ({ trigger: () => fired.push(`${k} ${ab.label}`) }),
            unref() {},
          };
        },
      }),
      viewModelCount: () => (stream ? 1 : 0),
      viewModelByIndex: () => streamVm,
      viewModelByName: (n: string) => n === 'Stream' && stream ? streamVm : (n === 'Tokens' ? { defaultInstance: () => ({ number: (k: string) => (k in t ? { value: t[k] } : null), string: (k: string) => { const v = (tokens as Record<string, unknown>)[k]; return typeof v === 'string' ? { value: v } : null; }, color: (k: string) => { const v = k === 'bg' || k === 'backdropInk' ? tokens[k] : tokens.chart?.[Number(k.slice(5)) - 1]; return v === undefined ? null : { value: v | 0 }; }, enum: (k: string) => (k === 'backdrop' && tokens.backdrop ? { value: tokens.backdrop } : null), unref() {} }) } : null), // colours signed, as the runtime gives them
      unref() {},
    };
  };
  class Mat2D { xx = 1; xy = 0; yx = 0; yy = 1; tx = 0; ty = 0; delete() {} }
  const advances: number[] = [];
  class StateMachineInstance {
    constructor(readonly def: { listens: boolean }, readonly ab: { label: string }) {}
    log(call: string, x: number, y: number) { if (call === 'down') downs.push(`${(this.ab as unknown as { width: number }).width} ${fired.includes(`enter ${this.ab.label}`)}`); pointers.push(`${call} ${this.ab.label} ${+x.toFixed(3)},${+y.toFixed(3)}`); }
    pointerMove(x: number, y: number) { this.log('move', x, y); }
    pointerDown(x: number, y: number) { this.log('down', x, y); }
    pointerUp(x: number, y: number) { this.log('up', x, y); }
    pointerExit(x: number, y: number) { this.log('exit', x, y); }
    bindViewModelInstance() {}
    advance(dt: number) { advances.push(dt); }
    delete() {}
  }
  const rive = {
    makeRenderer: () => renderer, Mat2D, StateMachineInstance, requestAnimationFrame: () => 1, cancelAnimationFrame() {},
    hasListeners: (sm: StateMachineInstance) => sm.def.listens,
    load: async (riv: Uint8Array) => files.get(riv) as File,
  } as unknown as RiveCanvas;
  /** Bytes that the stand-in `rive.load` turns into this file. */
  const riv = (f: FakeFile) => {
    const bytes = new Uint8Array(1);
    files.set(bytes, file(f));
    return bytes;
  };
  // The canvas sits at (100, 50) in the viewport.
  const canvas = Object.assign(new EventTarget(), { width: 0, height: 0, style: {}, getBoundingClientRect: () => ({ left: 100, top: 50 }), setPointerCapture() {} });
  return { rive, riv, canvas, streamLog, advances, draws, pointers, downs, fired, deleted: () => deleted, sizeWrites: () => sizeWrites };
}
