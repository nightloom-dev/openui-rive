// Host (SPEC §6.1, §6.2): one WebGL2 canvas, own rAF loop, artboard instances pooled by SceneNode.key, `enter` staggered
// (§6.3); rects spring and snap to device px, clip, viewport scroll with culling. Input: pointer hit test on the drawn
// scene into the instance state machine and Core, slider drag, focus ring, hidden <input> for text.
import type { Artboard, Renderer, RiveCanvas, StateMachineInstance, TransformComponent, ViewModelInstance } from '@rive-app/webgl2-advanced';
import type { ChartPayload, Core, HostEvent, Rect, Scene, SceneNode } from '../../../contracts';
import { createTextField } from '../input/text';
import type { CustomRegistry } from '../kit/inspect';
import type { LoadedKit } from '../kit/index';
import { drawBackdrop, grainTile, type BackdropLive } from './backdrop';
import { drawChart, drawChartMorph, canMorph, CHART_COLORS } from './chart';
import { diffScene, nodeMatrix, overlaps, snap, toLocal, turnedBounds } from './diff';
import { CARD_POWER, cardSpeed, drawWaves, reachIn, waveLife, type Impulse, type Wave } from './pulse';
import { stepSpring } from './spring';
import { revealWords, wordCount } from './reveal';
import { drawBend, SAG_MAX, sliderText } from './sag';

export interface HostOptions {
  /** Rive runtime (`@rive-app/webgl2-advanced`, ADR-0004) and a kit loaded with it by `loadKit`: artboards come
   *  from `kit.resolve(primitive)`, the rect spring from `kit.kit.tokens`. The host does not dispose the kit; `setKit`
   *  replaces it. */
  rive: RiveCanvas;
  kit: LoadedKit;
  /** Device px per CSS px. Default: `window.devicePixelRatio`, read every frame. */
  dpr?: number;
  /** How long a node that left the scene plays `exit` before its instance is removed. Default 300. */
  exitMs?: number;
  /** At most this height in CSS px (a function is read every frame); a taller scene scrolls by wheel and touch, a
   *  shorter one gets a canvas its own height. Default: the scene height (no scroll). */
  height?: number | (() => number);
  /** Input (SPEC §6.2): pointer, slider drag and text entry go to `core.dispatch`; the VM `focused` and the hidden
   *  <input> follow `core.focusedKey()`. Without it the host only draws. */
  core?: Pick<Core, 'dispatch' | 'focusedKey'>;
  /** Where the DOM mirror of this host lives (its container). The text field hands Tab to the mirror element inside it
   *  and takes focus back from it there, so two hosts on one page do not mix up keys. Default: the whole document. */
  mirrorScope?: ParentNode;
  /** Reduced motion: no enter stagger, no springs (a rect jumps to its target), VM `reveal` (if the kit has it) is 1.
   *  Default: `matchMedia('(prefers-reduced-motion: reduce)')`, read at start. */
  reducedMotion?: boolean;
  /** `Custom` nodes (ADR-0013, plan §4.3.3): the .riv of each component by name. A node whose component is not in it, or
   *  without this option, draws nothing and raises no error. The artboard is drawn whole (Fit.contain) in the node's rect;
   *  a State Machine that changes a bindable property or fires a trigger / Rive Event reaches Core as `vmChange` /
   *  `vmEvent`; what Core wrote itself is never sent back. */
  custom?: CustomRegistry;
  /** v1 (ADR-0019): a 2D canvas the caller lays over the Rive canvas (same CSS box, `pointer-events: none`). `Chart`
   *  nodes are drawn on it; without it they are not drawn (no error). A line or area is live (b49.177): a pulse runs it
   *  every LIVE_PERIOD s on the layer's own rAF clock (none for reducedMotion), the pointer gets a visor. */
  chartLayer?: HTMLCanvasElement;
  /** v1 (ADR-0021 п.4): a 2D canvas the caller lays under the Rive canvas (its CSS box grown by `backdropMargin`,
   *  `pointer-events: none`). The host paints the kit's page on it: `Tokens.bg` and the pattern `Tokens.backdrop`, again
   *  only when the size, the scroll, the margin, the kit or (for `metal`, whose traces go around the cards) the scene
   *  changes, and every frame while an impulse's wave runs over it (ADR-0021 п.5, pulse.ts). A kit without `bg` leaves it
   *  clear. */
  backdropLayer?: HTMLCanvasElement;
  /** CSS px the backdrop layer reaches past the canvas on each side (the padding of the sheet around it), read every frame:
   *  the page and Blueprint's rulers run to the layer's edges, off the scene; the caller lays the layer `left` px left and
   *  `top` px above the canvas. None: the layer is the canvas's box. */
  backdropMargin?: () => { top: number; right: number; bottom: number; left: number };
}

export interface HostStats {
  /** Live instances: one per scene node that `kit.resolve` finds an artboard for. */
  instances: number;
  /** Instances of removed keys still playing `exit`. */
  exiting: number;
  /** Instances created since start. Kept keys reuse theirs, so this grows only with new keys and on `setKit`. */
  created: number;
  /** Instances drawn in the last frame: those on screen and inside their clip. */
  drawn: number;
  /** Scene px scrolled off the top of the viewport. */
  scrollY: number;
}

export interface Host {
  /** Diff against the previous scene by key: new keys enter, gone keys exit, kept keys get only their changes. */
  setScene(scene: Scene): void;
  /**
   * Hot-swap (SPEC §6.3): every node of the current scene gets a new instance from `kit` (props from the scene,
   * `enter`), keeping its drawn rect and spring velocity; the spring takes the new kit's tokens. Keys, scene, scroll,
   * Core focus and the hidden <input> stay. Nodes still playing `exit` go at once. Afterwards no instance refers to the
   * old kit: the caller may dispose it.
   */
  setKit(kit: LoadedKit): void;
  /**
   * Call after `CustomRegistry.add`: every `Custom` node whose component now resolves to another file than its instance
   * (a file added for a node that had none, or replaced under the same name) gets a new instance; the drawn rect and
   * spring velocity carry over. Other nodes are untouched.
   */
  refreshCustom(): void;
  /** Advance all instances by `dt` seconds and draw. The host's own rAF loop calls it every frame. */
  frame(dt: number): void;
  /** True once the node of `key` has an instance that has played `enter`; until then it is neither drawn nor hit. */
  entered(key: string): boolean;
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
  /** The SM has pointer listeners (KIT.md main path for hover/pressed); without them the host writes those VM booleans. */
  listens: boolean;
  /** The artboard drawn (not the primitive) is only its text: a base kit without Text draws `Fallback`, which has a body. */
  textOnly: boolean;
  /** Host clock time its `enter` fires (stagger, SPEC §6.3); until then it is neither advanced nor drawn. null: fired. */
  enterAt: number | null;
  /** Word reveal of a streaming `Text`: words shown so far; undefined: all of it. */
  shown?: number;
  /** A `Custom` node: the artboard's own size, the bindable properties to poll with the last value seen. */
  entry?: object; // the registry entry this instance was made from (`refreshCustom` compares it)
  custom?: { w: number; h: number; watch: Map<string, string>; triggers: string[]; last: Map<string, string | number | boolean> };
}

/** Nodes entering in one frame wait `min(index, STAGGER_STEPS) × Tokens.enterStagger` ms: the cascade stays short. */
const STAGGER_STEPS = 12;
const MORPH_S = 0.45; // chart morph (ADR-0019 §5): the spring is cut off here
const MORPH_TO: Rect = { x: 1, y: 0, w: 0, h: 0 };

/** WebGL2Renderer methods of the 2.60.0 runtime that its .d.ts lacks: save, then clip to a rect in canvas px; restore. */
interface ClipRect {
  saveClipRect(left: number, top: number, right: number, bottom: number): void;
  restoreClipRect(): void;
}

/** Artboards that draw their text and nothing else. */
const TEXT_ONLY: ReadonlySet<string> = new Set(['Text', 'Number']);
/** CSS px over the rect of such a primitive: Core rounds a rect to 0.01, so it can be 0.005 narrower than Kit.measure
 *  (which is the width the runtime lays the line out at, kit/measure.ts). */
const TEXT_SLACK = 0.01;

/** Stream telemetry (KIT.md): no chunk for this long while streaming is `stalled`; `tokenRate` is 1 at this many chunks per second. */
const STALL_S = 1;
const FULL_RATE = 20;
const RATE_TAU_S = 0.3; // EMA time constant

/** Streaming `Text` shows this many words per second (word reveal, reveal.ts). */
const REVEAL_WORDS_PER_S = 40;

/** The live backdrop: idle repaints (Atelier's field breathes at 15 fps, Blueprint's calibration line runs at 30), the
 *  cursor's strength easing in and out. */
const IDLE_MS: Partial<Record<string, number>> = { dots: 66, grid: 33 };
const LAMP_UP_S = 0.16;
const LAMP_DOWN_S = 0.5;

const REDUCED_ENTER_S = 1; // longer than any kit's enter (KIT.md: a short fade+scale)

/** Slider sag (KIT.md `Slider.bent`, sag.ts): the kit's marks, in the order of `Marks`; the hand back to the kit (its
 *  parts fade in over its switchMs while the host's drawing fades out); the drag speed's smoothing and the bubble's
 *  turn per px/s, at most `TILT_MAX` radians; CSS px the bent drawing reaches above and below the node's rect (the
 *  bubble; the sag and the tick fan). */
const MARKS = ['bendFrom', 'bendTo', 'bendThumb', 'bendTicks'] as const;
const SAG_FADE_S = 0.12;
const TILT_TAU_S = 0.08;
const TILT = 1 / 2500;
const TILT_MAX = 0.2;
const BEND_REACH = [72, 40] as const;

export function createHost(
  canvas: HTMLCanvasElement,
  { rive, kit, dpr: fixedDpr, exitMs = 300, height, core, mirrorScope, reducedMotion, custom: registry, chartLayer, backdropLayer, backdropMargin }: HostOptions,
): Host {
  const reduced = reducedMotion ?? (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const renderer = rive.makeRenderer(canvas) as Renderer & ClipRect;
  const m = new rive.Mat2D();
  let { tokens } = kit.kit;
  const types = new Map<string, Map<string, string>>(); // per artboard name: one source per name in a kit (resolve)
  const customTypes = new WeakMap<object, Map<string, string>>(); // per registry entry: a re-added file is a new entry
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
  let menuView: { top: number; bot: number } | null = null; // an opened Select's menu, to bring into view
  let viewH = 0;
  let dpr = fixedDpr ?? 1; // of the last frame: the hit test works on the scene as drawn
  let focus: string | null = null; // key whose VM `focused` is on
  // Global VM `Stream` of the kit (active file, else base): the host writes it every frame; a kit without it is fine.
  // viewModelByName logs an error for a missing VM, and most kits have no Stream: look it up by index.
  const findStream = (f: LoadedKit['files']['base']) => {
    for (let i = 0; i < f.viewModelCount(); i++) { const vm = f.viewModelByIndex(i); if (vm.name === 'Stream') return vm; }
    return null;
  };
  const openStream = (k: LoadedKit) => (k.files.active && findStream(k.files.active) || findStream(k.files.base))?.defaultInstance() ?? null;
  let stream = openStream(kit);
  let phase: NonNullable<Scene['stream']>['phase'] = 'idle';
  let chunks = 0; // scenes with new content since the last frame
  let lastChunk = 0; // host clock of the last one
  let rate = 0;
  // ponytail: the host sees scenes, not bytes: a chunk is a scene that arrives while streaming (Core emits one per push).
  // Weigh by text growth if the rate must follow chunk size.
  function writeStream(dt: number) {
    if (phase === 'streaming' || phase === 'stalled') phase = clock - lastChunk > STALL_S ? 'stalled' : 'streaming';
    if (dt > 0) rate += (Math.min(chunks / dt / FULL_RATE, 1) - rate) * (1 - Math.exp(-dt / RATE_TAU_S));
    chunks = 0;
    if (!stream) return;
    const open = phase === 'streaming' || phase === 'stalled';
    const e = stream.enum('phase'), r = stream.number('tokenRate'), ms = stream.number('stalledMs');
    if (e) e.value = phase;
    if (r) r.value = rate;
    if (ms) ms.value = open ? Math.round((clock - lastChunk) * 1000) : 0;
  }
  const streaming = () => !reduced && (phase === 'streaming' || phase === 'stalled');
  const canReveal = (i: Inst) => i.node.primitive === 'Text' && i.types.get('text') === 'string';
  let entering = 0; // nodes spawned since the last frame: their stagger index

  // Draw order: z, then order in `nodes` (sort is stable); exiting instances keep their last z.
  const reorder = () => {
    order = [...(scene?.nodes ?? []).flatMap((n) => pool.get(n.key) ?? []), ...exiting.map((e) => e.inst)].sort((a, b) => a.node.z - b.node.z);
  };

  // A kit may lack a property (KIT.md): skip it silently.
  function writeProps(inst: Inst, props: SceneNode['props']) {
    const { vmi, types: t, node } = inst;
    if (!vmi) return;
    // Input.caretX (KIT.md): where the caret stands, in px from the start of the text. Core sends the index; the kit
    // cannot measure text, the host can.
    // ponytail: kerning counts but not across a space, and in a multiline Input the x is right only on a line that did not wrap
    // (the kit keeps the caret on the first line anyway); exact needs glyph positions from the runtime.
    // With a selection (`selectionEnd`, KIT.md) the bar is selX/selW and the caret stands at its right end: caretX 0.
    const wantsX = 'text' in props || 'caret' in props || 'selectionEnd' in props;
    if ((t.get('caretX') === 'number' || t.get('selX') === 'number') && wantsX) {
      const text = String(node.props.text ?? '');
      const at = (v: unknown) => Math.min(Math.max(Number(v) || 0, 0), text.length);
      const caret = at(node.props.caret);
      const end = node.props.selectionEnd === undefined ? caret : at(node.props.selectionEnd);
      const [lo, hi] = [Math.min(caret, end), Math.max(caret, end)];
      // A selection across a newline: the bar covers its first line only.
      const eol = text.indexOf('\n', lo);
      const selEnd = eol < 0 ? hi : Math.min(hi, eol);
      const line = (s: string) => s.slice(s.lastIndexOf('\n') + 1);
      const px = (s: string) => kit.runWidth('Input', line(s), node.primitive);
      if (t.get('caretX') === 'number') vmi.number('caretX').value = lo === hi ? px(text.slice(0, caret)) : 0;
      if (t.get('selX') === 'number') vmi.number('selX').value = lo === hi ? 0 : px(text.slice(0, lo));
      if (t.get('selW') === 'number') vmi.number('selW').value = lo === hi ? 0 : Math.max(0, px(text.slice(0, selEnd)) - px(text.slice(0, lo)));
    }
    // Input.caret counts characters of the string the kit draws: a replacement of another length must not shift it.
    if (t.get('caret') === 'number' && ('text' in props || 'caret' in props)) {
      const text = String(node.props.text ?? '');
      vmi.number('caret').value = kit.drawable(text.slice(0, Math.max(0, Number(node.props.caret) || 0)), node.primitive).length;
    }
    for (const [k, v] of Object.entries(props)) {
      const type = t.get(k);
      if (k === 'caret' && type === 'number') continue;
      // Icon.name holds the glyph, not the icon name (KIT.md): the icon font's glyph is not in the text metrics.
      if (node.primitive === 'Icon' && k === 'name' && typeof v === 'string' && type === 'string') vmi.string(k).value = kit.icon(v);
      else if (typeof v === 'string' && type === 'string') {
        const text = k === 'text' && inst.shown !== undefined ? revealWords(v, inst.shown / wordCount(v)) : v;
        vmi.string(k).value = inst.custom ? text : kit.drawable(text, node.primitive);
      }
      else if (typeof v === 'string' && type === 'enumType') vmi.enum(k).value = v;
      else if (typeof v === 'number' && type === 'number') vmi.number(k).value = v;
      else if (typeof v === 'boolean' && type === 'boolean') vmi.boolean(k).value = v;
    }
    if (inst.custom) remember(inst, Object.keys(props)); // what Core wrote is not a change of the State Machine
  }

  const readProp = ({ vmi, custom }: Inst, name: string) => {
    const type = custom!.watch.get(name);
    return type === 'number' ? vmi!.number(name).value : type === 'boolean' ? vmi!.boolean(name).value : type === 'enumType' ? vmi!.enum(name).value : vmi!.string(name).value;
  };
  const remember = (inst: Inst, names: string[]) => {
    for (const k of names) if (inst.custom!.watch.has(k)) inst.custom!.last.set(k, readProp(inst, k));
  };
  // Once per frame after the State Machine ran: bindable values that differ from the last seen, triggers that fired and
  // Rive Events go to Core (spike S-A: polling; the runtime has no VM subscription).
  // Core's onChange may be synchronous (setScene retires instances): events are queued and sent after the draw loop.
  function report(inst: Inst, out: HostEvent[]) {
    const { custom, vmi, sm, node } = inst;
    if (!custom || !core || !vmi) return;
    for (const k of custom.watch.keys()) {
      const v = readProp(inst, k);
      if (v === custom.last.get(k)) continue;
      custom.last.set(k, v);
      out.push({ type: 'vmChange', key: node.key, prop: k, value: v });
    }
    for (const k of custom.triggers) {
      const t = vmi.trigger(k);
      if (!t.hasChanged) continue;
      t.clearChanges();
      out.push({ type: 'vmEvent', key: node.key, event: k });
    }
    for (let k = 0; k < (sm?.reportedEventCount() ?? 0); k++) {
      const e = sm!.reportedEventAt(k);
      if (e) out.push({ type: 'vmEvent', key: node.key, event: e.name, ...(e.properties && { payload: { ...e.properties } }) });
    }
  }

  /** Write a VM boolean the kit may lack (`focused`, `hover`, `pressed`). */
  const flag = (i: Inst | undefined, name: string, v: boolean) => {
    if (i?.types.get(name) === 'boolean') i.vmi!.boolean(name).value = v;
  };

  const fire = (i: Inst, trigger: 'enter' | 'exit') => {
    const has = !i.custom && i.types.get(trigger) === 'trigger'; // a component's own triggers are its State Machine's
    if (has) i.vmi!.trigger(trigger).trigger();
    return has;
  };

  // A kit may lack a primitive (KIT.md): `resolve` picks active, base, then `Fallback`; null skips the node.
  function spawn(node: SceneNode, fresh = false) {
    const entry = node.primitive === 'Custom' ? registry?.get(node.custom?.component ?? '') : undefined;
    const pick = node.primitive === 'Custom' ? entry && { file: entry.file, artboard: entry.spec.artboard } : kit.resolve(node.primitive);
    if (node.primitive === 'Chart') { // no artboard: the chart layer draws it (ADR-0019), after its own stagger step like an instance
      chartAt.set(node.key, clock + (Math.min(entering++, STAGGER_STEPS) * (reduced ? 0 : tokens.enterStagger)) / 1000);
      return;
    }
    if (!pick) return;
    const { file, artboard } = pick;
    const name = entry ? `custom:${entry.spec.name}` : artboard;
    const ab = file.artboardByName(artboard);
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
    const cache = entry ? customTypes : types;
    const id = entry ?? name;
    if (!cache.has(id as never)) cache.set(id as never, new Map((vm?.getProperties() ?? []).map((p) => [p.name, String(p.type)])));
    const enterAt = clock + (Math.min(entering++, STAGGER_STEPS) * (reduced ? 0 : tokens.enterStagger)) / 1000;
    const inst: Inst = { node, ab, sm, vmi, types: cache.get(id as never)!, entry, rect: { ...node.rect }, v: { x: 0, y: 0, w: 0, h: 0 }, listens: !!entry || (!!sm && rive.hasListeners(sm)), textOnly: TEXT_ONLY.has(name), enterAt };
    if (inst.types.get('reveal') === 'number') vmi!.number('reveal').value = 1; // a new instance reads 0 (KIT.md): shown until a driver writes it
    if (entry) {
      const watch = new Map(entry.spec.props.filter((p) => p.bindable && p.type !== 'trigger' && p.type !== 'image').map((p) => [p.name, inst.types.get(p.name) ?? ''] as const).filter(([, t]) => ['string', 'number', 'boolean', 'enumType'].includes(t)));
      const triggers = entry.spec.props.filter((p) => p.type === 'trigger' && inst.types.get(p.name) === 'trigger').map((p) => p.name);
      inst.custom = { w: ab.width, h: ab.height, watch, triggers, last: new Map() };
    }
    if (fresh && streaming() && canReveal(inst)) inst.shown = 0; // not a kit swap: what is shown stays
    writeProps(inst, node.props);
    if (inst.custom) remember(inst, [...inst.custom.watch.keys()]);
    if (node.key === focus) flag(inst, 'focused', true);
    pool.set(node.key, inst);
    created++;
  }

  function destroyInst(i: Inst) {
    i.sm?.delete();
    i.vmi?.unref();
    i.ab.delete();
  }

  // A Custom node whose registry entry changed: new instance, drawn rect and spring velocity carry over.
  function respawnCustom(node: SceneNode, was: Inst) {
    pool.delete(node.key);
    if (over === was) over = null;
    if (press?.i === was) press = null;
    destroyInst(was);
    spawn(node);
    const now = pool.get(node.key);
    if (now) Object.assign(now, { rect: was.rect, v: was.v });
  }

  function retire(key: string) {
    const inst = pool.get(key);
    if (!inst) return;
    pool.delete(key);
    if (inst.enterAt === null && fire(inst, 'exit')) exiting.push({ inst, until: clock + exitMs / 1000 });
    else destroyInst(inst);
  }

  // The node's drawn rect and clip in canvas device px.
  const placed = ({ rect, node }: Inst, sy: number) => {
    const d = snap(rect, dpr);
    d.y -= sy;
    const clip = node.clip && snap(node.clip, dpr);
    if (clip) clip.y -= sy;
    return { d, clip };
  };

  // The artboard's layout size in CSS px: the snapped rect (Fit.layout: artboard size = rect). Core makes the rect of a
  // text as wide as Kit.measure, rounded to 0.01 px, and the kit lays the text out again inside the artboard. A width
  // that lost any fraction wraps the last character: snapping shaves up to a device px ("No" / "v"), the rounding
  // 0.005 px ("Apr" measures 20.004, its rect is 20: "Ap" / "r"). So the artboard of a primitive that is only its text
  // is its rect rounded up to a whole device px, plus TEXT_SLACK. It draws nothing at its edge, so the extra width
  // shows nowhere; a primitive with a body keeps the snapped size (neighbours share an edge).
  // ponytail: the shipped kits leave a label inside a body (Button, Tag, Tab) 8 px or more of room, so those are not
  // widened; a user kit whose label box is exactly the measure can still wrap it.
  const size = ({ ab, rect, textOnly, custom }: Inst, d: Rect) => {
    if (custom) return; // keeps its own size: `fitCustom` scales it
    const w = Math.fround(textOnly ? Math.max(d.w, Math.ceil(rect.w * dpr)) / dpr + TEXT_SLACK : d.w / dpr);
    const h = Math.fround(d.h / dpr);
    // Assign only on change: a write re-lays-out the artboard. Artboard sizes read back as float32: compare as such.
    if (ab.width !== w) ab.width = w;
    if (ab.height !== h) ab.height = h;
  };

  const fit = () => {
    viewH = Math.min(scene!.height, (typeof height === 'function' ? height() : height) ?? Infinity);
    maxScroll = Math.max(0, scene!.height - viewH);
  };

  // Fit.contain (plan §4.3.3): a Custom artboard keeps its proportions and sits centred in its rect `d`; `s` scales it.
  const fitCustom = ({ custom }: Inst, d: Rect) => {
    if (!custom || !(custom.w > 0 && custom.h > 0)) return { d, s: 1 };
    const s = Math.min(d.w / dpr / custom.w, d.h / dpr / custom.h);
    const w = custom.w * s * dpr, h = custom.h * s * dpr;
    return { d: { x: d.x + (d.w - w) / 2, y: d.y + (d.h - h) / 2, w, h }, s };
  };

  // ADR-0019: Chart nodes on the layer above the canvas, in device px like the artboards (snap, scroll, clip). A Chart has no
  // artboard, so it springs here like one: its drawn rect and the rects of the cut-outs are the ones the artboards are drawn at.
  // What the scene draws after a Chart (an instance still entering is not drawn yet; one playing `exit` still is) and overlaps
  // it is cut out of the layer afterwards, within that instance's own clip.
  // ponytail: cut-outs are erased with destination-out per chart (not one evenodd clip: overlapping cut-outs would
  // toggle back); rounded corners are not followed, the whole rect goes.
  const chartAt = new Map<string, number>(); // key -> enterAt of a Chart that entered with this setScene
  // `morph`: a changed `chart` of a kept key springs from the previous payload to the new one (ADR-0019 §5), at most MORPH_S.
  // ponytail: a patch during a morph restarts it from the previous payload (a jump), not from the frame on screen.
  type Morph = { from: ChartPayload; p: Rect; v: Rect; age: number };
  let charts: { node: SceneNode; rect: Rect; v: Rect; at: number; enterAt: number | null; morph?: Morph }[] = [];
  let sceneAt = new Map<string, number>(); // key -> index in the scene (draw order within one z); exiting keys are absent:
  // an exiting instance is drawn after every node of its z (reorder), so it counts as after the Chart
  let layerDirty = false; // something is drawn on the layer: it is cleared once when the last Chart goes (ADR-0019 §1)
  // Live layer of the charts (b49.177): a clock on its own rAF, not the host's frames, so the settled frame e2e waits for
  // and stats() never depend on it. It runs while a line or area is drawn (never for reducedMotion); a hidden tab gets no
  // frames, so there it stands too. The host frame draws the layer at the clock's time and the pointer's place (the visor).
  let chartT = 0, chartTs: number | undefined, chartRaf = 0, chartWanted = false;
  let chartPointer: { x: number; y: number } | undefined; // CSS px on the canvas (onLivePointer)
  const chartTick = (ts: number) => {
    chartT += chartTs === undefined ? 0 : Math.min(ts - chartTs, 100) / 1000; // back from a hidden tab: on from where it stood
    chartTs = ts;
    chartRaf = chartWanted ? requestAnimationFrame(chartTick) : 0;
    if (!chartRaf) chartTs = undefined;
  };
  // What the scene draws after something on the layer (`after(i, k)`, `k` its index in `order`) and overlaps the rect `d`
  // is cut out of the layer: the instance's rect inside its own clip.
  function cutOut(ctx: CanvasRenderingContext2D, d: Rect, sy: number, after: (i: Inst, k: number) => boolean) {
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    order.forEach((i, k) => {
      if (i.enterAt !== null || !after(i, k)) return;
      const o = placed(i, sy);
      if (!overlaps(o.d, d)) return;
      const x0 = Math.max(o.d.x, o.clip?.x ?? -Infinity), y0 = Math.max(o.d.y, o.clip?.y ?? -Infinity);
      const x1 = Math.min(o.d.x + o.d.w, o.clip ? o.clip.x + o.clip.w : Infinity), y1 = Math.min(o.d.y + o.d.h, o.clip ? o.clip.y + o.clip.h : Infinity);
      if (x1 > x0 && y1 > y0) ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    });
    ctx.restore();
  }
  function paintCharts(w: number, h: number, sy: number, dt: number) {
    chartWanted = false;
    if (!charts.length && !layerDirty && !bend) return;
    const ctx = chartLayer!.getContext('2d');
    if (!ctx) return;
    if (chartLayer!.width !== w || chartLayer!.height !== h) {
      chartLayer!.width = w;
      chartLayer!.height = h;
      chartLayer!.style.width = canvas.style.width;
      chartLayer!.style.height = canvas.style.height;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    layerDirty = charts.length > 0 || !!bend;
    const view = { x: 0, y: 0, w, h };
    for (const c of charts) {
      if (reduced) {
        Object.assign(c.rect, c.node.rect);
        Object.assign(c.v, { x: 0, y: 0, w: 0, h: 0 });
      } else stepSpring(c.rect, c.v, c.node.rect, dt, tokens);
      const m = c.morph; // ages also off screen
      if (m) {
        m.age += dt;
        stepSpring(m.p, m.v, MORPH_TO, dt, tokens);
        if (m.age >= MORPH_S || m.p.x === 1) c.morph = undefined;
      }
      if (c.enterAt !== null) {
        if (c.enterAt - clock > 1e-9) continue; // waits for its stagger step
        c.enterAt = null;
      }
      const d = snap(c.rect, dpr);
      d.y -= sy;
      const clip = c.node.clip && snap(c.node.clip, dpr);
      if (clip) clip.y -= sy;
      if (!overlaps(d, view) || (clip && !(overlaps(clip, view) && overlaps(clip, d)))) continue;
      ctx.save();
      if (clip) {
        ctx.beginPath();
        ctx.rect(clip.x, clip.y, clip.w, clip.h);
        ctx.clip();
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const into = { x: d.x / dpr, y: d.y / dpr, w: d.w / dpr, h: d.h / dpr }, colors = tokens.chart ?? CHART_COLORS;
      if (c.morph) drawChartMorph(ctx, c.morph.from, c.node.chart!, c.morph.p.x, into, colors, tokens);
      else {
        chartWanted ||= !reduced && c.node.chart!.kind !== 'bar';
        drawChart(ctx, c.node.chart!, into, colors, tokens, reduced ? { hover: chartPointer } : { t: chartT, hover: chartPointer });
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.restore();
      cutOut(ctx, d, sy, (i) => !(i.node.z < c.node.z || (i.node.z === c.node.z && (sceneAt.get(i.node.key) ?? Infinity) < c.at)));
    }
    if (bend) paintBend(ctx, bend, sy);
    if (chartWanted && !chartRaf && typeof requestAnimationFrame === 'function') chartRaf = requestAnimationFrame(chartTick);
  }

  // Impulses (ADR-0021 п.5, pulse.ts): a wave on the backdrop and the trigger `pulse` (KIT.md) of every Surface that has it,
  // when the wave reaches it: at once for the one it is born in (only a `pulse` impulse), later for the others (from
  // CARD_POWER). `from` and `gap`: one source sends at most one impulse per `gap` s (a drag, a counting Number, a stream).
  let waves: Wave[] = [];
  let due: { inst: Inst; at: number }[] = [];
  const quietUntil = new Map<string, number>();
  function emit(i: Impulse, from?: string, gap = 0) {
    if (reduced) return; // the kits: under Reduce Motion no impulse is sent
    if (from !== undefined) {
      if ((quietUntil.get(from) ?? -Infinity) > clock) return;
      quietUntil.set(from, clock + gap);
    }
    if (backdropLayer && waveLife(tokens.backdrop, i.power) > 0) waves = [...waves.slice(-17), { ...i, t: clock }];
    if (i.quiet) return;
    for (const inst of pool.values()) {
      if (inst.node.primitive !== 'Surface' || inst.types.get('pulse') !== 'trigger') continue;
      const wait = reachIn(i, inst.node.rect, cardSpeed(tokens));
      if (wait === 0 ? i.pulse : i.power > CARD_POWER) due.push({ inst, at: clock + wait });
    }
  }
  const mid = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

  // what the backdrop was painted for: w, h, dpr, sy, kit, (metal) scene, wave clock, margin top, right, bottom, left
  let backdropAt: unknown[] = [];
  let grain: CanvasPattern | null | undefined; // the metal's noise, made on first use
  function paintBackdrop(w: number, h: number, sy: number) {
    waves = waves.filter((v) => clock - v.t < waveLife(tokens.backdrop, v.power));
    const m = backdropMargin?.();
    const at = [w, h, dpr, sy, tokens, tokens.backdrop === 'metal' && scene, waves.length && clock, // a frame after the last wave: painted clean
      m?.top ?? 0, m?.right ?? 0, m?.bottom ?? 0, m?.left ?? 0];
    if (at.every((v, i) => v === backdropAt[i])) return;
    backdropAt = at;
    drawBackdropLayer();
    wakeLive();
  }
  function drawBackdropLayer() {
    type At = [number, number, number, number, unknown, unknown, unknown, number, number, number, number];
    const [w, h, dpr, sy, , , , mt, mr, mb, ml] = backdropAt as At, layer = backdropLayer!, metal = tokens.backdrop === 'metal';
    const ctx = layer.getContext('2d');
    if (!ctx) return;
    const lw = w + Math.round((ml + mr) * dpr), lh = h + Math.round((mt + mb) * dpr);
    if (layer.width !== lw || layer.height !== lh) {
      layer.width = lw;
      layer.height = lh;
      layer.style.width = `${parseFloat(canvas.style.width) + ml + mr}px`;
      layer.style.height = `${parseFloat(canvas.style.height) + mt + mb}px`;
    }
    if (metal && grain === undefined) {
      const doc = layer.ownerDocument;
      const tile = doc && grainTile((tw, th) => Object.assign(doc.createElement('canvas'), { width: tw, height: th }));
      grain = tile ? ctx.createPattern(tile, 'repeat') : null;
    }
    // ponytail: the traces go around the cards' target rects, so while a card springs they show where it lands.
    const cards = metal ? scene!.nodes.filter((n) => n.primitive === 'Surface' && (n.props.variant === 'card' || n.props.variant === 'panel')) : [];
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const view = { w: lw / dpr, h: lh / dpr, top: sy / dpr - mt, left: -ml }, modules = cards.map((n) => n.rect);
    drawBackdrop(ctx, tokens, view, modules, grain, pageLive);
    if (waves.length) drawWaves(ctx, tokens, view, waves, clock, modules);
  }

  // The live page (b49.176): the cursor and the idle motion of the backdrop on the layer's own rAF loop, so host frames,
  // stats() and the settled Rive frame never wait for it. rAF stands while the tab is hidden; the loop stops when the page
  // has nothing left to move (no pattern; metal with the lamp out). reducedMotion: the static page only.
  const pageLive: BackdropLive | undefined = backdropLayer && !reduced ? { x: 0, y: 0, inside: false, on: 0, t: 0 } : undefined;
  let liveRaf = 0, liveTs = 0, livePaint = -Infinity, moved = false;
  const wakeLive = () => {
    if (pageLive && !liveRaf && typeof requestAnimationFrame === 'function') liveRaf = requestAnimationFrame(liveTick);
  };
  function liveTick(ts: number) {
    const dt = liveTs ? (ts - liveTs) / 1000 : 0, want = pageLive!.inside ? 1 : 0, was = pageLive!.on;
    pageLive!.on += (want - was) * (1 - Math.exp(-dt / (want > was ? LAMP_UP_S : LAMP_DOWN_S))); // a lamp: on fast, out slow
    if (Math.abs(want - pageLive!.on) < 0.01) pageLive!.on = want;
    const idle = tokens.bg === undefined ? undefined : IDLE_MS[tokens.backdrop!]; // the page moves by itself this often
    if (moved || pageLive!.on !== was || (idle !== undefined && ts - livePaint >= idle)) {
      pageLive!.t = ts / 1000;
      drawBackdropLayer();
      livePaint = ts;
      moved = false;
    }
    liveRaf = idle !== undefined || pageLive!.on !== want ? requestAnimationFrame(liveTick) : 0;
    liveTs = liveRaf ? ts : 0;
  }
  const onLivePointer = (e: PointerEvent) => {
    const b = canvas.getBoundingClientRect(), leave = e.type === 'pointerleave';
    chartPointer = leave ? undefined : { x: e.clientX - b.left, y: e.clientY - b.top }; // the chart's visor
    if (!pageLive || e.pointerType === 'touch') return; // ponytail: no cursor on touch; Hardware's lamp at a touch point is skipped
    if (leave) pageLive.inside = false; // the cursor eases out where it was
    else { // on the layer: the canvas point moved by the margin the backdrop was last painted with (left, top)
      Object.assign(pageLive, { x: e.clientX - b.left + ((backdropAt[10] as number) || 0), y: e.clientY - b.top + ((backdropAt[7] as number) || 0), inside: true });
    }
    moved = true;
    if (backdropAt.length) wakeLive();
  };
  const livePointer = ['pointermove', 'pointerleave'] as const;
  if (pageLive || chartLayer) for (const type of livePointer) canvas.addEventListener(type, onLivePointer as EventListener);

  // The text is whole once the stream is over or all words are shown (reveal 1: no more rewrites).
  function stepReveal(inst: Inst, dt: number) {
    const text = String(inst.node.props.text ?? ''), total = wordCount(text);
    const next = streaming() ? Math.min(inst.shown! + REVEAL_WORDS_PER_S * dt, total) : total;
    const before = Math.floor(inst.shown!);
    inst.shown = next >= total ? undefined : next;
    if (inst.shown === undefined || Math.floor(next) !== before) writeProps(inst, { text });
  }

  function frame(dt: number) {
    clock += dt;
    writeStream(dt);
    entering = 0;
    syncFocus();
    stepBend(dt);
    if (exiting.some((e) => e.until <= clock)) {
      for (const e of exiting) if (e.until <= clock) destroyInst(e.inst);
      exiting = exiting.filter((e) => e.until > clock);
      reorder();
    }
    if (!scene) return;
    if (due.some((p) => p.at - clock <= 1e-9)) { // the wave reached these Surfaces
      for (const p of due) if (p.at - clock <= 1e-9 && live(p.inst)) p.inst.vmi!.trigger('pulse').trigger();
      due = due.filter((p) => p.at - clock > 1e-9);
    }
    dpr = fixedDpr ?? window.devicePixelRatio;
    fit();
    scrollBy(0); // the scene may have shrunk
    if (menuView) {
      // Minimal scroll to show the opened menu whole, but never past the Select's own top (it stays visible).
      const { top, bot } = menuView;
      menuView = null;
      if (bot > scrollY + viewH) scrollBy(Math.min(bot - viewH, top) - scrollY);
    }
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
    if (backdropLayer) paintBackdrop(w, h, sy);
    renderer.clear();
    drawn = 0;
    const reported: HostEvent[] = [];
    for (const inst of order) {
      const { ab, sm, node, rect, v } = inst;
      if (reduced) {
        Object.assign(rect, node.rect);
        Object.assign(v, { x: 0, y: 0, w: 0, h: 0 });
      } else stepSpring(rect, v, node.rect, dt, tokens);
      if (inst.enterAt !== null) {
        if (inst.enterAt - clock > 1e-9) continue; // waits for its stagger step: no frame before `enter`, no flash
        fire(inst, 'enter');
        if (reduced && !inst.custom) sm?.advance(REDUCED_ENTER_S); // enter is over before the first draw; a Custom has no `enter`, and this advance would drop its Rive Events
        inst.enterAt = null;
      }
      if (inst.shown !== undefined) stepReveal(inst, dt);
      const { d, clip } = placed(inst, sy);
      size(inst, d);
      sm?.advance(dt);
      ab.advance(dt);
      report(inst, reported);
      const box = turnedBounds(d, node.rotate ?? 0);
      if (!overlaps(box, view) || (clip && !(overlaps(clip, view) && overlaps(clip, box)))) continue;
      const f = fitCustom(inst, d);
      [m.xx, m.xy, m.yx, m.yy, m.tx, m.ty] = nodeMatrix(f.d, node.rotate ?? 0, dpr);
      m.xx *= f.s; m.xy *= f.s; m.yx *= f.s; m.yy *= f.s;
      if (clip) renderer.saveClipRect(clip.x, clip.y, clip.x + clip.w, clip.y + clip.h);
      renderer.save();
      renderer.transform(m);
      ab.draw(renderer);
      renderer.restore();
      if (clip) renderer.restoreClipRect();
      drawn++;
    }
    renderer.flush();
    if (chartLayer) paintCharts(w, h, sy, dt); // after the instances stepped: cut-outs use the rects they were just drawn at
    if (revealFor > 0) revealFor--;
    for (const e of reported) core!.dispatch(e);
  }

  const scrollBy = (dy: number) => {
    scrollY = Math.min(Math.max(0, scrollY + dy), maxScroll);
  };
  // Wheel and touch scroll the scene only while it can move that way; at an edge (or when it fits) the page scrolls on.
  const take = (e: Event, dy: number) => {
    if (dy < 0 ? scrollY <= 0 : dy === 0 || scrollY >= maxScroll) return;
    e.preventDefault();
    scrollBy(dy);
  };
  const onWheel = (e: WheelEvent) => take(e, e.deltaY * [1, 16, viewH][e.deltaMode]!); // pixels, lines, pages
  let touchY = 0;
  const onTouchStart = (e: TouchEvent) => {
    touchY = e.touches[0]!.clientY;
  };
  const onTouchMove = (e: TouchEvent) => {
    // A slider drag holds the finger: no scroll, and no page pan (it would cancel the pointer with `pointercancel`).
    if (press?.i.node.role === 'slider') { e.preventDefault(); return; }
    const y = e.touches[0]!.clientY;
    take(e, touchY - y);
    touchY = y;
  };
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('touchstart', onTouchStart, { passive: true });
  canvas.addEventListener('touchmove', onTouchMove, { passive: false });

  // Input (SPEC §6.2). The hit test runs on the scene as drawn (last frame's dpr, springing snapped rect, rotation, clip,
  // scroll), topmost first; only interactive nodes (`role`) that are not disabled take the pointer, which goes to their
  // state machine in artboard px (KIT.md: listeners draw hover and press) and to Core as HostEvents.
  // A Scrim blocks the pointer for everything below it: with a `role` (Core's Modal: click closes it) it is an ordinary
  // hit; without one it is a hit that goes nowhere (`swallow`: no SM calls, no HostEvents, hover off).
  const text = core && createTextField(canvas.ownerDocument, (e) => core.dispatch(e), () => core.focusedKey(), mirrorScope);
  const byKey = (key: string | null) => (key === null ? undefined : pool.get(key));
  const live = (i: Inst | null): i is Inst => !!i && pool.get(i.node.key) === i; // not exiting or destroyed
  const point = (e: PointerEvent) => {
    const b = canvas.getBoundingClientRect();
    return [(e.clientX - b.left) * dpr, (e.clientY - b.top) * dpr] as const;
  };
  /** Canvas device px (`x`, `y`) in artboard px of `i` (may lie outside it); `on`: inside its rect and clip. */
  const at = (i: Inst, x: number, y: number) => {
    const { d, clip } = placed(i, Math.round(scrollY * dpr));
    const f = fitCustom(i, d);
    const l = toLocal(f.d, i.node.rotate ?? 0, dpr, x, y);
    const p = { x: l.x / f.s, y: l.y / f.s };
    const w = f.d.w / dpr / f.s;
    const inClip = !clip || (x >= clip.x && y >= clip.y && x < clip.x + clip.w && y < clip.y + clip.h);
    return { ...p, w, on: inClip && p.x >= 0 && p.y >= 0 && p.x < w && p.y < f.d.h / dpr / f.s };
  };
  const hitAt = (x: number, y: number) => {
    for (let k = order.length - 1; k >= 0; k--) {
      const i = order[k]!;
      const scrim = i.node.primitive === 'Scrim';
      if ((!i.node.role && !scrim && !i.custom) || i.node.props.disabled === true || !live(i) || i.enterAt !== null) continue;
      const p = at(i, x, y);
      // A Scrim is also swallowed when something is drawn above it at the point (Modal's role-less sheet): only a Scrim, so
      // text inside a button or card still clicks the node below.
      if (p.on) return { i, swallow: scrim && (!i.node.role || order.slice(k + 1).some((j) => live(j) && j.enterAt === null && at(j, x, y).on)), ...p };
    }
    return null;
  };

  let over: Inst | null = null; // takes pointer moves: hovered
  // pressed, holds the pointer until up; `x`, `y`: where the pointer last was (canvas device px)
  let press: { i: Inst; id: number; value: number; x: number; y: number } | null = null;
  const hover = (next: Inst | null, x: number, y: number, id: number) => {
    if (over === next) return;
    if (live(over)) {
      const p = at(over, x, y);
      over.sm?.pointerExit(p.x, p.y, id);
      if (!over.listens) flag(over, 'hover', false);
    }
    over = next;
    if (next && !next.listens) flag(next, 'hover', true);
  };
  // Slider: the value is the pointer's share of the artboard width (rotation included), sent once per change.
  const slide = (i: Inst, p: { x: number; w: number }) => {
    if (!press || !(p.w > 0)) return;
    const value = Math.min(1, Math.max(0, p.x / p.w));
    if (press.value === value) return;
    press.value = value;
    core!.dispatch({ type: 'change', key: i.node.key, value });
    emit({ ...thumb(i.node.rect, value), power: 0.14, kind: 'data' }, i.node.key, 0.14); // a step: weak, the backdrop only
  };
  const thumb = (r: Rect, value: number) => ({ x: r.x + value * r.w, y: r.y + r.h / 2 });

  // Slider sag (KIT.md `Slider.bent`, sag.ts): a held Slider whose kit marks its parts bends toward the pointer (`at.x`,
  // px off the track, clamped) and lifts its tick fan and value bubble (`at.y`, 0..1), both on the kit's spring; on
  // release they spring back to 0, then the host hands the Slider back to the kit (`fade` 1 → 0) and draws it no more.
  // Drawn on the chart layer (sag.ts), so only with one. Not under reduced motion, not from keys (no press). One at a
  // time: the press holds one pointer.
  type Bending = { i: Inst; marks: TransformComponent[]; y: number; at: Rect; v: Rect; vx: number; px: number | null; fade: number };
  let bend: Bending | null = null;
  function startBend(i: Inst) {
    if (reduced || !chartLayer || !tokens.slider || i.types.get('bent') !== 'boolean') return;
    const marks = MARKS.map((name) => i.ab.transformComponent(name));
    if (marks.some((c) => !c)) return; // the kit draws the bent state but marks nothing: no bend
    if (bend?.i !== i) {
      if (bend && live(bend.i)) flag(bend.i, 'bent', false);
      const from = marks[0]!.worldTransform();
      bend = { i, marks, y: from.ty, at: { x: 0, y: 0, w: 0, h: 0 }, v: { x: 0, y: 0, w: 0, h: 0 }, vx: 0, px: null, fade: 1 };
      from.delete();
    }
    bend.fade = 1;
    flag(i, 'bent', true);
  }
  function stepBend(dt: number) {
    if (!bend) return;
    if (!live(bend.i)) { bend = null; return; }
    const to = { x: 0, y: 0, w: 0, h: 0 };
    let vx = 0;
    if (press?.i === bend.i) {
      const p = at(bend.i, press.x, press.y);
      Object.assign(to, { x: Math.min(Math.max(p.y - bend.y, -SAG_MAX), SAG_MAX), y: 1 });
      if (bend.px !== null && dt > 0) vx = (p.x - bend.px) / dt;
      bend.px = p.x;
    } else bend.px = null;
    if (dt > 0) bend.vx += (vx - bend.vx) * (1 - Math.exp(-dt / TILT_TAU_S));
    stepSpring(bend.at, bend.v, to, dt, tokens);
    if (to.y || bend.at.x || bend.at.y || bend.v.x || bend.v.y) return;
    if (bend.fade === 1) flag(bend.i, 'bent', false); // settled: the kit fades its own parts back in
    bend.fade = Math.max(0, bend.fade - dt / SAG_FADE_S);
    if (bend.fade === 0) bend = null;
  }
  // On the layer under the instance's transform and clip, after the instances stepped (the marks are this frame's); what
  // the scene draws after the Slider is cut out of it, as for a Chart.
  function paintBend(ctx: CanvasRenderingContext2D, b: Bending, sy: number) {
    if (!tokens.slider || b.i.enterAt !== null) return;
    const [from, to, knob, ticks] = b.marks.map((c) => {
      const w = c.worldTransform();
      const p = { x: w.tx, y: w.ty };
      w.delete();
      return p;
    });
    b.y = from!.y;
    const { d, clip } = placed(b.i, sy);
    ctx.save();
    if (clip) {
      ctx.beginPath();
      ctx.rect(clip.x, clip.y, clip.w, clip.h);
      ctx.clip();
    }
    ctx.setTransform(...nodeMatrix(d, b.i.node.rotate ?? 0, dpr));
    const tilt = Math.min(Math.max(-b.vx * TILT, -TILT_MAX), TILT_MAX);
    drawBend(ctx, tokens.slider, { from: from!, to: to!, thumb: knob!, ticks: ticks! },
      { sag: b.at.x, lift: b.at.y, tilt, alpha: b.fade, text: sliderText(b.i.node.props) });
    ctx.restore();
    const k = order.indexOf(b.i), [up, down] = BEND_REACH;
    cutOut(ctx, { x: d.x, y: d.y - up * dpr, w: d.w, h: d.h + (up + down) * dpr }, sy, (_, j) => j > k);
  }

  // Focus moved (Tab in the mirror) to a node not fully in the viewport: a hidden one scrolls to the middle, a
  // clipped one that fits scrolls just enough to show it whole. A press is on a drawn node.
  const reveal = (n: SceneNode) => {
    const top = n.rect.y, bot = top + n.rect.h;
    const hidden = bot <= scrollY || top >= scrollY + viewH;
    if (hidden || n.rect.h > viewH) scrollBy(top + (n.rect.h - viewH) / 2 - scrollY);
    else if (top < scrollY) scrollBy(top - scrollY);
    else if (bot > scrollY + viewH) scrollBy(bot - viewH - scrollY);
  };
  // The scene a focus change causes (an error line under the blurred field) reaches the host a frame or two later:
  // the reveal runs again on it, against its new height.
  let revealFor = 0;

  // VM `focused` and the hidden <input> follow Core's focus (KIT.md). Called every frame and after pointer events.
  function syncFocus() {
    if (!core) return;
    const fk = core.focusedKey();
    const n = fk === null ? undefined : nodes.get(fk);
    if (fk !== focus) {
      flag(byKey(focus), 'focused', false);
      flag(byKey(fk), 'focused', true);
      focus = fk;
      revealFor = 3;
      if (n) reveal(n);
    }
    if (n?.role !== 'input' || n.props.disabled === true) text!.sync(null, null);
    else {
      const b = canvas.getBoundingClientRect();
      text!.sync(n, { x: b.left + n.rect.x, y: b.top + n.rect.y - scrollY, w: n.rect.w, h: n.rect.h });
    }
  }

  const onPointerMove = (e: PointerEvent) => {
    const [x, y] = point(e);
    if (press) {
      Object.assign(press, { x, y });
      if (!live(press.i)) return;
      const p = at(press.i, x, y);
      press.i.sm?.pointerMove(p.x, p.y, e.pointerId);
      if (press.i.node.role === 'slider') slide(press.i, p);
      return;
    }
    const h = hitAt(x, y);
    hover(h && !h.swallow ? h.i : null, x, y, e.pointerId);
    if (!h?.swallow) h?.i.sm?.pointerMove(h.x, h.y, e.pointerId);
  };
  const onPointerDown = (e: PointerEvent) => {
    if (press || e.button !== 0) return; // one pointer at a time, primary button only
    const [x, y] = point(e);
    const h = hitAt(x, y);
    const fk = core!.focusedKey();
    if (h?.swallow) { // closes Select menus; the Modal stays; Core focus goes like on a press off every node
      core!.dispatch({ type: 'dismiss' });
      if (fk !== null) core!.dispatch({ type: 'blur', key: fk });
      return;
    }
    if (!h || !h.i.node.role) { // off every node or on a role-less Custom: like a press on empty canvas for Core
      core!.dispatch({ type: 'dismiss' });
      if (fk !== null) core!.dispatch({ type: 'blur', key: fk });
    }
    if (!h) emit({ x: x / dpr, y: y / dpr + scrollY, power: 0.3, kind: 'ui', quiet: true }); // a ring dropped on the backdrop
    if (h) {
      const { key, role } = h.i.node;
      hover(h.i, x, y, e.pointerId);
      canvas.setPointerCapture(e.pointerId);
      press = { i: h.i, id: e.pointerId, value: Number(h.i.node.props.value), x, y };
      h.i.sm?.pointerDown(h.x, h.y, e.pointerId);
      if (!h.i.listens) flag(h.i, 'pressed', true);
      if (role && fk !== key) core!.dispatch({ type: 'focus', key });
      if (role === 'slider') {
        startBend(h.i);
        slide(h.i, h);
      }
    }
    syncFocus(); // inside the gesture: a mobile keyboard opens only for a focus() made in one
  };
  const onPointerUp = (e: PointerEvent) => {
    if (press?.id !== e.pointerId) return;
    const { i, value: press0 } = press;
    press = null;
    if (live(i)) {
      const [x, y] = point(e);
      const p = at(i, x, y);
      i.sm?.pointerUp(p.x, p.y, e.pointerId);
      if (!i.listens) flag(i, 'pressed', false);
      // A click is a press and release on the same node; a slider drags, an Input takes focus only.
      const { role, rect } = i.node;
      if (hitAt(x, y)?.i === i && role && role !== 'slider' && role !== 'input') {
        core!.dispatch({ type: 'click', key: i.node.key });
        emit({ ...mid(rect), kind: 'ui', ...(role === 'tab' ? { power: 0.3 } : { power: 0.45, pulse: true }) });
      }
      if (role === 'slider') emit({ ...thumb(rect, press0), power: 0.4, kind: 'ui', pulse: true }); // let go
    }
    syncFocus();
  };
  // Off the canvas (not mid-press: the canvas holds the capture) or a cancelled gesture: no click, hover off.
  const onLeave = (e: PointerEvent) => {
    if (press && e.type === 'pointerleave') return;
    if (press && live(press.i) && !press.i.listens) flag(press.i, 'pressed', false);
    press = null;
    const [x, y] = point(e);
    hover(null, x, y, e.pointerId);
  };
  // A press on the canvas keeps DOM focus on the scene's own elements (the mirror's, the bound text field: `data-key`):
  // Core's focus moves through the HostEvents above, a DOM blur would undo it. Page controls lose focus as usual.
  const keepFocus = (e: MouseEvent) => {
    if ((canvas.ownerDocument?.activeElement as HTMLElement | null)?.dataset?.key !== undefined) e.preventDefault();
  };
  // Double click on the focused Input selects the word under the pointer. The text starts `KitTokens.space` inside the
  // rect; a focused one-line text wider than the field is scrolled by the kit so its caret (the right end of a
  // selection) stands at the field's right edge (kitgen/theme.ts). ponytail: the kit's padding is taken to be
  // `space` on both sides; a kit with another padding is off by the difference.
  const onDblClick = (e: MouseEvent) => {
    const fk = core!.focusedKey();
    const n = fk === null ? undefined : nodes.get(fk);
    if (n?.role !== 'input' || n.props.disabled === true) return;
    const [x, y] = point(e as PointerEvent);
    const value = String(n.props.text ?? '');
    const pad = tokens.space;
    const at = (v: unknown) => Math.min(Math.max(Number(v) || 0, 0), value.length);
    const end = n.props.selectionEnd === undefined ? at(n.props.caret) : Math.max(at(n.props.caret), at(n.props.selectionEnd));
    const scrolled = n.props.multiline === true || value.includes('\n') ? 0 : Math.max(0, kit.runWidth('Input', value.slice(0, end), n.primitive) - (n.rect.w - 2 * pad));
    const rel = x / dpr - n.rect.x - pad + scrolled;
    // The line under the pointer: the kit's line height is what two lines measure more than one.
    // ponytail: no top padding of the Input and no wrapped lines (as caretX); exact needs glyph positions from the runtime.
    const lh = kit.kit.measure('Input', 'a\nb', 1e9).h - kit.kit.measure('Input', 'a', 1e9).h;
    const lines = value.split('\n');
    const row = lh > 0 ? Math.min(Math.max(Math.floor((y / dpr + scrollY - n.rect.y) / lh), 0), lines.length - 1) : 0;
    const start = lines.slice(0, row).reduce((a, l) => a + l.length + 1, 0);
    const lineText = lines[row]!;
    let i = 0;
    while (i < lineText.length && kit.runWidth('Input', lineText.slice(0, i + 1), n.primitive) <= rel) i++;
    text!.selectWord(start + i);
  };
  const inputs = [['pointermove', onPointerMove], ['pointerdown', onPointerDown], ['pointerup', onPointerUp],
    ['pointerleave', onLeave], ['pointercancel', onLeave], ['mousedown', keepFocus], ['dblclick', onDblClick]] as const;
  if (core) for (const [type, f] of inputs) canvas.addEventListener(type, f as EventListener);

  let last = 0;
  let raf = 0;
  const tick = (ts: number) => {
    frame(last ? (ts - last) / 1000 : 0);
    last = ts;
    raf = rive.requestAnimationFrame(tick);
  };
  raf = rive.requestAnimationFrame(tick);

  return {
    setKit(next) {
      stream?.unref();
      stream = openStream(next);
      kit = next;
      tokens = next.kit.tokens;
      types.clear(); // property types are per kit
      for (const e of exiting) destroyInst(e.inst);
      exiting = [];
      const old = new Map(pool);
      pool.clear();
      for (const i of old.values()) destroyInst(i);
      entering = 0; // the whole scene enters again, staggered in scene order
      for (const node of scene?.nodes ?? []) {
        spawn(node);
        const was = old.get(node.key);
        const now = pool.get(node.key);
        if (was && now) Object.assign(now, { rect: was.rect, v: was.v }); // the rect springs on, no jump
      }
      // A drag in progress goes on with the new instance of its node, pressed where the pointer is; hover starts again
      // with the next pointer move.
      over = null;
      const i = press && pool.get(press.i.node.key);
      if (!press || !i) press = null;
      else {
        press.i = i;
        // The pressed node enters at once (no stagger step) and gets its size before the pointer goes down.
        if (i.enterAt !== null) { fire(i, 'enter'); i.enterAt = null; }
        size(i, placed(i, 0).d);
        const p = at(i, press.x, press.y);
        i.sm?.pointerDown(p.x, p.y, press.id);
        if (!i.listens) flag(i, 'pressed', true);
      }
      // The old instance is gone; a held Slider bends again from its new one (the new kit's look, from straight).
      bend = null;
      if (press?.i.node.role === 'slider') startBend(press.i);
      reorder();
    },
    refreshCustom() {
      for (const node of scene?.nodes ?? []) {
        if (node.primitive !== 'Custom') continue;
        const was = pool.get(node.key);
        if (was?.entry === registry?.get(node.custom?.component ?? '')) continue;
        if (was) respawnCustom(node, was);
        else spawn(node);
      }
      reorder();
    },
    setScene(next) {
      const d = diffScene(nodes, next);
      for (const key of d.exit) retire(key);
      for (const node of next.nodes) { // a Custom file re-added to the registry: new types, new instance (rect and velocity stay)
        const inst = pool.get(node.key);
        if (inst?.entry && inst.entry !== registry?.get(node.custom?.component ?? '')) respawnCustom(node, inst);
      }
      let grew = false;
      if (next.stream) {
        grew = next.stream.phase === 'streaming' && next !== scene;
        if (grew) { chunks++; lastChunk = clock; }
        phase = next.stream.phase === 'streaming' && !grew && phase === 'stalled' ? 'stalled' : next.stream.phase;
      }
      const born: [Impulse, string, number][] = [];
      for (const { node, props } of d.update) {
        const inst = pool.get(node.key);
        if (!inst) continue;
        // A Number that changed: power by how much (the kits' Number); the card it stands in lights up from 1 %.
        const prev = Number(inst.node.props.value), rel = Math.abs(Number(node.props.value) - prev) / Math.max(Math.abs(prev), 1e-9);
        if (node.primitive === 'Number' && rel > 0) {
          born.push([{ ...mid(node.rect), power: Math.min(0.12 + rel * 5, 0.6), kind: 'data', pulse: rel > 0.01 }, node.key, 0.26]);
        }
        const was = String(inst.node.props.text ?? '');
        inst.node = node;
        if ('text' in props && streaming() && canReveal(inst)) { // grown text keeps what is shown; a rewrite starts over
          const now = String(node.props.text ?? '');
          inst.shown = now.startsWith(was) ? Math.min(inst.shown ?? wordCount(was), wordCount(now)) : 0;
        }
        writeProps(inst, props);
      }
      for (const node of next.nodes) { // the front of `justPatched` (Core clears it with the next push), or a patch over a patched node
        if (!node.justPatched) continue;
        const was = nodes.get(node.key);
        const inst = pool.get(node.key);
        if (inst?.types.get('patched') === 'trigger' && (!was?.justPatched || d.update.some((u) => u.node === node))) inst.vmi!.trigger('patched').trigger();
      }
      for (const node of d.enter) spawn(node, true);
      // A chunk: an impulse where the model writes (the last node it added, else the last it changed); the backdrop only.
      const writes = d.enter.at(-1) ?? d.update.at(-1)?.node;
      if (grew && writes) born.push([{ ...mid(writes.rect), power: 0.2, kind: 'stream', quiet: true }, '\0stream', 0.26]);
      for (const [i, from, gap] of born) emit(i, from, gap);
      // A Select that opened (open false -> true): its menu is the MenuItems right after it (Core). Scrolled to in `frame`.
      next.nodes.forEach((n, k) => {
        if (n.primitive !== 'Select' || n.props.open !== true || nodes.get(n.key)?.props.open === true) return;
        let bot = n.rect.y + n.rect.h;
        for (let j = k + 1; next.nodes[j]?.primitive === 'MenuItem'; j++) bot = Math.max(bot, next.nodes[j]!.rect.y + next.nodes[j]!.rect.h);
        menuView = { top: n.rect.y, bot };
      });
      nodes = new Map(next.nodes.map((n) => [n.key, n]));
      scene = next;
      if (revealFor > 0 && focus !== null && nodes.has(focus)) { fit(); reveal(nodes.get(focus)!); }
      sceneAt = new Map(next.nodes.map((n, k) => [n.key, k]));
      const had = new Map(charts.map((c) => [c.node.key, c]));
      charts = next.nodes
        .flatMap((n, at) => {
          if (n.primitive !== 'Chart' || !n.chart) return [];
          const old = had.get(n.key);
          const prev = old?.node.chart;
          const ok = !!prev && canMorph(prev, n.chart);
          const changed = !reduced && ok && JSON.stringify(prev) !== JSON.stringify(n.chart);
          // an incompatible payload drops the running morph: its `from` no longer fits the new shape
          const morph = changed ? { from: prev!, p: { x: 0, y: 0, w: 0, h: 0 }, v: { x: 0, y: 0, w: 0, h: 0 }, age: 0 } : ok ? old?.morph : undefined;
          return [{ node: n, rect: old?.rect ?? { ...n.rect }, v: old?.v ?? { x: 0, y: 0, w: 0, h: 0 }, at, enterAt: old?.enterAt ?? chartAt.get(n.key) ?? null, morph }];
        })
        .sort((a, b) => a.node.z - b.node.z);
      chartAt.clear();
      reorder();
    },
    frame,
    entered: (key) => pool.get(key)?.enterAt === null,
    stats: () => ({ instances: pool.size, exiting: exiting.length, created, drawn, scrollY }),
    destroy() {
      rive.cancelAnimationFrame(raf);
      if (liveRaf) cancelAnimationFrame(liveRaf);
      if (chartRaf) cancelAnimationFrame(chartRaf);
      for (const type of livePointer) canvas.removeEventListener(type, onLivePointer as EventListener);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('touchstart', onTouchStart);
      canvas.removeEventListener('touchmove', onTouchMove);
      for (const [type, f] of inputs) canvas.removeEventListener(type, f as EventListener);
      text?.destroy();
      stream?.unref();
      for (const i of [...pool.values(), ...exiting.map((e) => e.inst)]) destroyInst(i);
      pool.clear();
      exiting = [];
      scene = null;
      order = [];
      m.delete();
      renderer.delete();
      // the last frame would stay over whatever the page shows next (another host, a scene without a Chart)
      if (layerDirty) chartLayer!.getContext('2d')?.clearRect(0, 0, chartLayer!.width, chartLayer!.height);
    },
  };
}
