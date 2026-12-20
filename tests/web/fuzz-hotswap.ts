// Hot-swap fuzzer: real Core + real host running on a stand-in Rive runtime and fake DOM, without a browser.
// Seeded run: stream a program to a random point -> user input -> snapshot -> `setKit` (host and Core, as in the
// playground) -> snapshot -> remaining stream. Twin run: same stream and input directly in the final kit; final
// states must match. Helper module — see fuzz-hotswap.test.ts for tests.
import { readFileSync, readdirSync } from 'node:fs';
import type { File, RiveCanvas } from '@rive-app/webgl2-advanced';
import { sceneProblems, type Core, type KitTokens, type Scene, type SceneNode } from '../../src/contracts';
import { createCore } from '../../src/index';
import { genProgram, rng as prng, type Rng } from '../core/fuzz-scene';
import { createHost, loadKit, type Host, type KitMetrics, type LoadedKit } from '../../src/modules/web';
import { isFlowPart } from '../core/ac4';

// ---------- PRNG (mulberry32 from the scene fuzzer) ----------
type Rnd = Rng;
const int = (r: Rnd, n: number) => Math.floor(r() * n);
const pick = <T>(r: Rnd, xs: readonly T[]): T => xs[int(r, xs.length)]!;

// ---------- stand-in kits ----------
type PType = 'string' | 'number' | 'boolean' | 'enumType';
const ENUMS = ['variant', 'tone', 'style', 'kind'];
const PROPS: [string, PType][] = [
  ...ENUMS.map((k): [string, PType] => [k, 'enumType']),
  ...['text', 'label', 'placeholder', 'src'].map((k): [string, PType] => [k, 'string']),
  ...['value', 'caret', 'selectionEnd', 'start', 'end', 'thickness', 'caretX'].map((k): [string, PType] => [k, 'number']),
  ...['active', 'horizontal', 'invalid', 'multiline', 'open', 'checked', 'selected', 'disabled', 'focused', 'hover', 'pressed'].map((k): [string, PType] => [k, 'boolean']),
];
const ALL = ['Surface', 'Text', 'Number', 'Button', 'Input', 'Toggle', 'Slider', 'Select', 'MenuItem', 'Tab', 'Tag', 'Divider', 'Progress', 'Bar', 'Arc', 'Segment', 'Dot', 'Ghost', 'Image', 'Scrim', 'Fallback'];
const styles = (k: number): KitMetrics['styles'] =>
  Object.fromEntries(['body', 'h1', 'h2', 'h3', 'caption', 'label', 'code'].map((s, i) => [s, { size: Math.round((s === 'h1' ? 28 : s === 'caption' ? 11 : 14 + i % 2) * k), lineHeight: Math.round((s === 'h1' ? 34 : 18) * k), firstLine: Math.round(16 * k) }]));

interface KitDef { name: string; artboards: string[]; props: string[]; metrics: KitMetrics; tokens: Partial<KitTokens> }
const KITS: KitDef[] = [
  { name: 'full', artboards: ALL, props: PROPS.map(([k]) => k), tokens: { enterStagger: 20, springStiffness: 200, springDamping: 20 },
    metrics: { unitsPerEm: 1000, advances: { ' ': 250, i: 250, W: 900 }, fallback: 500, styles: styles(1) } },
  // omits Slider, Tag, and Fallback (nodes without an artboard are skipped) as well as some properties
  { name: 'lean', artboards: ALL.filter((a) => !['Slider', 'Tag', 'Fallback'].includes(a)), props: PROPS.map(([k]) => k).filter((k) => !['caretX', 'hover', 'tone', 'placeholder'].includes(k)),
    tokens: { enterStagger: 0, springStiffness: 400, springDamping: 30 },
    metrics: { unitsPerEm: 1000, advances: { ' ': 300, i: 300, W: 1000 }, fallback: 560, styles: styles(1.1) } },
  // wider glyphs, different layout; Toggle falls back to Fallback; omits focused, invalid, variant
  { name: 'wide', artboards: ALL.filter((a) => a !== 'Toggle'), props: PROPS.map(([k]) => k).filter((k) => !['focused', 'invalid', 'variant'].includes(k)),
    tokens: { enterStagger: 40, springStiffness: 120, springDamping: 14 },
    metrics: { unitsPerEm: 1000, advances: { ' ': 400, i: 400, W: 1100 }, fallback: 680, styles: styles(1.25) } },
];

// ---------- fake Rive and DOM ----------
interface Ab { gen: number; file: string; name: string; vm: Record<string, unknown>; deletes: number; width: number; height: number }
const TYPES = new Map(PROPS);

function fakeRive() {
  const abs: Ab[] = [];
  const files = new Map<Uint8Array, unknown>();
  let n = 0;
  const makeFile = (def: KitDef) => {
    const id = `${def.name}#${n++}`;
    const types = [...def.props.map((k): [string, string] => [k, TYPES.get(k)!]), ['enter', 'trigger'], ['exit', 'trigger']];
    let bound!: Ab;
    return {
      artboardCount: () => def.artboards.length,
      artboardByIndex: (i: number) => ({ name: def.artboards[i], delete() {} }),
      artboardByName: (name: string) => {
        const ab = Object.assign({ gen: abs.length, file: id, name, vm: {} as Record<string, unknown>, deletes: 0, width: 0, height: 0 }, {
          stateMachineCount: () => 1, stateMachineByIndex: () => ({ name: 'SM' }), advance() {}, draw() {}, bindViewModelInstance() {},
          delete() { ab.deletes++; },
        });
        abs.push(ab);
        return (bound = ab);
      },
      defaultArtboardViewModel: () => ({
        getProperties: () => types.map(([name, type]) => ({ name, type })),
        instance: () => {
          const ab = bound;
          const w = (k: string) => ({ set value(v: unknown) { ab.vm[k] = v; } });
          return { string: w, enum: w, number: w, boolean: w, trigger: () => ({ trigger() {} }), unref() {} };
        },
      }),
      viewModelCount: () => 0,
      viewModelByName: (name: string) => (name === 'Tokens' ? { defaultInstance: () => ({ number: (k: string) => (k in def.tokens ? { value: (def.tokens as Record<string, number>)[k] } : null), color: () => null, string: () => null, unref() {} }) } : null),
      unref() {},
    };
  };
  class Mat2D { xx = 1; xy = 0; yx = 0; yy = 1; tx = 0; ty = 0; delete() {} }
  class StateMachineInstance { bindViewModelInstance() {} advance() {} delete() {} pointerMove() {} pointerDown() {} pointerUp() {} pointerExit() {} }
  const renderer = { clear() {}, flush() {}, save() {}, restore() {}, transform() {}, saveClipRect() {}, restoreClipRect() {}, delete() {} };
  const rive = { makeRenderer: () => renderer, Mat2D, StateMachineInstance, requestAnimationFrame: () => 1, cancelAnimationFrame() {}, hasListeners: () => false,
    load: async (riv: Uint8Array) => files.get(riv) as File } as unknown as RiveCanvas;
  const riv = (def: KitDef) => { const b = new Uint8Array(1); files.set(b, makeFile(def)); return b; };
  return { rive, riv, abs };
}

/** Minimal DOM for the host's hidden text input (input/text.ts): element, activeElement, and events. */
function fakeDoc() {
  const doc = Object.assign(new EventTarget(), { activeElement: null as unknown, input: null as FakeInput | null, body: { append() {} }, createElement: (): FakeInput => (doc.input = new FakeInput()) });
  class FakeInput extends EventTarget {
    dataset: Record<string, string> = {}; style: Record<string, string> = {}; value = ''; selectionStart = 0; hidden = false; localName = 'input';
    type = ''; autocomplete = ''; spellcheck = true;
    setAttribute() {} remove() {}
    setSelectionRange(a: number) { this.selectionStart = a; }
    focus() { doc.activeElement = this; }
    blur() { if (doc.activeElement === this) doc.activeElement = null; }
  }
  return doc;
}

// ---------- environment: Core + host ----------
interface Env {
  core: Core; host: Host; def: KitDef; kit: LoadedKit; rive: ReturnType<typeof fakeRive>; doc: ReturnType<typeof fakeDoc>;
  scene: Scene; keys: Set<string>; byKey: Map<string, Ab>; width: number; broken: boolean;
}

const EXIT_MS = 300;
async function makeEnv(def: KitDef, width: number, ghosts: boolean): Promise<Env> {
  const rive = fakeRive();
  const kit = await loadKit(rive.rive, { riv: rive.riv(def), metrics: def.metrics });
  const core = createCore({ ghosts });
  core.setKit(kit.kit);
  const doc = fakeDoc();
  const canvas = Object.assign(new EventTarget(), { width: 0, height: 0, style: {}, ownerDocument: doc, getBoundingClientRect: () => ({ left: 0, top: 0 }), setPointerCapture() {} });
  const host = createHost(canvas as unknown as HTMLCanvasElement, { rive: rive.rive, kit, dpr: 1, exitMs: EXIT_MS, core });
  return { core, host, def, kit, rive, doc, scene: { width, height: 0, nodes: [] }, keys: new Set(), byKey: new Map(), width, broken: false };
}

/** layout -> host.setScene -> frame; tracks which fake artboard belongs to each key (in scene creation order). */
function show(e: Env): Scene {
  const scene = e.core.layout(e.width);
  const fresh = scene.nodes.filter((n) => !e.keys.has(n.key) && n.primitive !== 'Chart' && e.kit.resolve(n.primitive));
  const before = e.rive.abs.length;
  e.host.setScene(scene);
  const made = e.rive.abs.slice(before);
  if (made.length !== fresh.length) e.broken = true;
  else fresh.forEach((n, i) => e.byKey.set(n.key, made[i]!));
  const now = new Set(scene.nodes.map((n) => n.key));
  for (const k of e.keys) if (!now.has(k)) e.byKey.delete(k);
  e.keys = now;
  e.scene = scene;
  e.host.frame(0.016);
  return scene;
}
const settle = (e: Env) => { for (let i = 0; i < 16; i++) e.host.frame(0.05); }; // longer than exitMs and 12 stagger steps of the slowest kit

// ---------- input ----------
type Op = { kind: 'type'; key: string; value: string; caret: number } | { kind: 'change'; key: string; value: number } | { kind: 'click'; key: string } | { kind: 'focus'; key: string };
const TEXTS = ['Hello, world', 'ünï côdé', '日本語 text', 'smile 😀 ok', 'café', 'a b  c', 'key=value', '✔ done'];

function planOps(r: Rnd, scene: Scene): Op[] {
  const by = (role: string) => scene.nodes.filter((n) => n.role === role && n.props.disabled !== true);
  const ops: Op[] = [];
  for (let i = int(r, 4) + 1; i > 0; i--) {
    const kind = pick(r, ['type', 'type', 'change', 'click', 'focus']);
    if (kind === 'type') {
      const n = by('input')[int(r, by('input').length)];
      if (!n) continue;
      const value = pick(r, TEXTS), cut = [...value].map((_, k) => [...value].slice(0, k).join('').length).concat(value.length); // code point boundaries
      ops.push({ kind, key: n.key, value, caret: pick(r, cut) });
    } else if (kind === 'change') {
      const n = by('slider')[int(r, by('slider').length)];
      if (n) ops.push({ kind, key: n.key, value: Math.round(r() * 100) / 100 });
    } else {
      const pool = kind === 'focus' ? scene.nodes.filter((n) => n.role && n.props.disabled !== true) : [...by('toggle'), ...by('tab'), ...by('select')];
      const n = pool[int(r, pool.length)];
      if (n) ops.push({ kind, key: n.key } as Op);
    }
  }
  return ops;
}

/** Input along the same path as the browser: focus in Core, frame (host binds hidden input), `input` event from field. Returns whether delivered. */
function apply(e: Env, op: Op): boolean {
  if (!e.scene.nodes.some((n) => n.key === op.key)) return false;
  if (op.kind === 'change') e.core.dispatch({ type: 'change', key: op.key, value: op.value });
  else if (op.kind === 'click') e.core.dispatch({ type: 'click', key: op.key });
  else {
    e.core.dispatch({ type: 'focus', key: op.key });
    e.host.frame(0);
    const el = e.doc.input;
    if (op.kind === 'type') {
      if (el && e.doc.activeElement === el && el.dataset.key === op.key) {
        el.value = op.value;
        el.selectionStart = op.caret;
        el.dispatchEvent(new Event('input'));
      } else e.core.dispatch({ type: 'input', key: op.key, value: op.value, caret: op.caret });
    }
  }
  show(e);
  return true;
}

// ---------- programs ----------
// state key order depends on declaration order and is not significant
const sorted = (o: object) => JSON.stringify(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
const lines = (jsonl: string) => jsonl.trim().split('\n').map((l) => (JSON.parse(l) as { chunk: string }).chunk).join('');
/** Playground replays (excluding the q4-revenue-weekly patch), plus gallery.oui and t1.oui. */
export function fixedPrograms(): { name: string; text: string }[] {
  const streams = readdirSync('playground/streams').filter((f) => f.endsWith('.jsonl') && !f.includes('weekly')).map((f) => ({ name: f, text: lines(readFileSync(`playground/streams/${f}`, 'utf8')) }));
  return [...streams, ...['spec/gallery.oui', 'spec/t1.oui'].map((f) => ({ name: f, text: readFileSync(f, 'utf8') }))];
}

// ---------- run ----------
export interface Totals { checks: number; runs: number; swaps: number; midSwaps: number; inputs: number; violations: string[] }
export const totals = (): Totals => ({ checks: 0, runs: 0, swaps: 0, midSwaps: 0, inputs: 0, violations: [] });

const nodeJson = (n: SceneNode) => JSON.stringify({ ...n, rect: n.rect });
const fieldsOf = (s: Scene) => s.nodes.filter((n) => n.role === 'input').map((n) => `${n.key}|${JSON.stringify(n.props.text)}|${n.props.caret}|${n.props.selectionEnd}`);
// inline-flow wrap parts depend on kit metrics, so their count legitimately changes on kit swap
const nodesOf = (s: Scene) => s.nodes.filter((n) => !isFlowPart(s, n.key));
const snap = (e: Env) => ({
  state: JSON.stringify(e.core.state()), focus: e.core.focusedKey(), fields: fieldsOf(e.scene),
  prims: nodesOf(e.scene).map((n) => `${n.key}=${n.primitive}`).sort(), keys: nodesOf(e.scene).map((n) => n.key).sort(),
});

/** Each violation is recorded as `<name>: <detail>`; seed and step are attached by the caller. */
export async function runOnce(seed: number, t: Totals, programs: { name: string; text: string }[]): Promise<void> {
  const r = prng(seed);
  const at = (step: string) => `seed ${seed} @${step}`;
  let step = 'init';
  const check = (name: string, ok: boolean, detail: () => string) => {
    t.checks++;
    if (!ok) t.violations.push(`${name}: ${at(step)}: ${detail()}`);
  };
  const heavy = r() < 0.12;
  const prog = heavy ? pick(r, programs) : { name: 'gen', text: genProgram(r).text };
  const width = pick(r, [320, 400, 640]), ghosts = r() < 0.4;
  const pattern = pick(r, ['one', 'one', 'same', 'sameKit', 'back']);
  const a = int(r, KITS.length), b = (a + 1 + int(r, KITS.length - 1)) % KITS.length;
  const seq = pattern === 'one' ? [b] : pattern === 'back' ? [b, a] : [a];
  const final = KITS[seq.at(-1)!]!;
  // stream chunks: random cut points; swap happens after the k-th chunk
  const K = 3 + int(r, heavy ? 6 : 12), chunks: string[] = [];
  const cuts = [...new Set(Array.from({ length: K - 1 }, () => int(r, prog.text.length)))].sort((x, y) => x - y);
  [0, ...cuts, prog.text.length].forEach((c, i, all) => i && chunks.push(prog.text.slice(all[i - 1], c)));
  const at0 = r() < 0.15 ? chunks.length : 1 + int(r, chunks.length - 1 || 1); // sometimes swap at the end
  const early = chunks.slice(0, at0), late = chunks.slice(at0);

  const main = await makeEnv(KITS[a]!, width, ghosts), twin = await makeEnv(final, width, ghosts);
  t.runs++;
  try {
    step = 'stream';
    for (const c of early) { main.core.push(c); twin.core.push(c); show(main); }
    check('sceneProblems before', sceneProblems(show(main)).length === 0, () => sceneProblems(main.scene).join('; '));
    show(twin);
    step = 'input';
    const ops = planOps(r, main.scene);
    for (const op of ops) if (apply(main, op)) { t.inputs++; apply(twin, op); }
    settle(main);
    const before = snap(main), liveBefore = nodesOf(main.scene).length;
    check('scene valid after input', sceneProblems(main.scene).length === 0, () => sceneProblems(main.scene).join('; '));

    for (const [i, k] of seq.entries()) {
      step = `setKit ${i + 1}/${seq.length} -> ${KITS[k]!.name}`;
      const old = main.kit, oldGen = main.rive.abs.length;
      const next = pattern === 'sameKit' ? old : await loadKit(main.rive.rive, { riv: main.rive.riv(KITS[k]!), metrics: KITS[k]!.metrics });
      const created = main.host.stats().created;
      Object.assign(main, { kit: next, def: KITS[k]! });
      const sceneAt = main.scene;
      main.host.setKit(next); // same order as the playground: host, then Core, then redraw
      const made = main.rive.abs.slice(oldGen);
      const want = sceneAt.nodes.filter((n) => n.primitive !== 'Chart' && next.resolve(n.primitive));
      const st = main.host.stats();
      check('created increased by live nodes with artboards', st.created - created === want.length, () => `+${st.created - created}, expected +${want.length}`);
      check('instances equals nodes with artboards', st.instances === want.length, () => `${st.instances} != ${want.length}`);
      check('exiting is empty right after setKit', st.exiting === 0, () => String(st.exiting));
      check('old instances destroyed', main.rive.abs.slice(0, oldGen).every((x) => x.deletes === 1), () => `still live: ${main.rive.abs.slice(0, oldGen).filter((x) => x.deletes !== 1).length}`);
      check('pool holds exactly the live instances', main.rive.abs.filter((x) => !x.deletes).length === st.instances, () => `${main.rive.abs.filter((x) => !x.deletes).length} != ${st.instances}`);
      if (made.length === want.length) { main.byKey = new Map(want.map((n, j) => [n.key, made[j]!])); main.broken = false; } else main.broken = true;
      check('created artboard count matches expected', made.length === want.length, () => `${made.length} != ${want.length}`);
      vmChecks(main, sceneAt, check, 'right after host.setKit');
      main.core.setKit(next.kit);
      step += ' + frames';
      show(main);
      if (r() < 0.5 || i === seq.length - 1) settle(main);
      if (old !== next) old.dispose();
      t.swaps++;
      if (late.length) t.midSwaps++;
      sameChecks(main, before, check, liveBefore);
      if (i === seq.length - 1) for (const x of main.rive.abs.slice(0, oldGen)) check('old instance destroyed exactly once', x.deletes === 1, () => `${x.file}/${x.name}: ${x.deletes}`);
    }
    settle(main);
    const st = main.host.stats();
    check('exiting empty after exitMs', st.exiting === 0, () => String(st.exiting));
    const owned = new Set(main.byKey.values());
    check('no live instances orphaned from scene nodes', main.rive.abs.filter((x) => !x.deletes).every((x) => owned.has(x)), () => `${main.rive.abs.filter((x) => !x.deletes && !owned.has(x)).length} extra`);
    vmChecks(main, main.scene, check, 'after swap and frames');
    check('scene valid after swap', sceneProblems(main.scene).length === 0, () => sceneProblems(main.scene).join('; '));

    step = 'continue';
    for (const c of late) { main.core.push(c); twin.core.push(c); show(main); show(twin); }
    main.core.end(); twin.core.end();
    show(main); show(twin); settle(main); settle(twin);
    check('scene valid at end', sceneProblems(main.scene).length === 0, () => sceneProblems(main.scene).join('; '));
    check('exiting empty at end', main.host.stats().exiting === 0, () => String(main.host.stats().exiting));
    // compare against the twin: identical stream and input without a kit swap
    check('final: state', sorted(main.core.state()) === sorted(twin.core.state()), () => 'state differs');
    check('final: focusedKey', main.core.focusedKey() === twin.core.focusedKey(), () => `${main.core.focusedKey()} != ${twin.core.focusedKey()}`);
    check('final: node count', main.scene.nodes.length === twin.scene.nodes.length, () => `${main.scene.nodes.length} != ${twin.scene.nodes.length}`);
    const tw = new Map(twin.scene.nodes.map((n) => [n.key, n]));
    for (const n of main.scene.nodes) check('final: node matches twin (key, primitive, props, rect)', tw.has(n.key) && nodeJson(tw.get(n.key)!) === nodeJson(n), () => `${n.key}: ${nodeJson(n)} != ${tw.has(n.key) ? nodeJson(tw.get(n.key)!) : 'missing'}`);
    const vm = (a?: Ab) => JSON.stringify(Object.entries(a?.vm ?? {}).filter(([k, v]) => !(k === 'focused' && v === false)).sort()); // focused:false = never focused
    for (const [k, ab] of main.byKey) {
      const o = twin.byKey.get(k);
      check('final: instance VM matches twin', !!o && vm(o) === vm(ab), () => `${k}: ${vm(ab)} != ${vm(o)}`);
    }
    check('final: instance count', main.host.stats().instances === twin.host.stats().instances, () => `${main.host.stats().instances} != ${twin.host.stats().instances}`);
  } finally {
    step = 'destroy';
    for (const e of [main, twin]) {
      settle(e);
      e.host.destroy();
      check('destroy: created equals deleted', e.rive.abs.every((x) => x.deletes === 1), () => `${e.rive.abs.filter((x) => x.deletes !== 1).length} of ${e.rive.abs.length}`);
    }
  }
}

type Check = (name: string, ok: boolean, detail: () => string) => void;

/** Invariants that must survive a kit swap. */
function sameChecks(e: Env, before: ReturnType<typeof snap>, check: Check, liveBefore: number) {
  const after = snap(e);
  check('core.state() unchanged', after.state === before.state, () => `${before.state} != ${after.state}`);
  check('focusedKey unchanged', after.focus === before.focus, () => `${before.focus} != ${after.focus}`);
  check('field values and carets unchanged', after.fields.join('\n') === before.fields.join('\n'), () => `${before.fields.join(',')} != ${after.fields.join(',')}`);
  check('scene keys unchanged', after.keys.join('\n') === before.keys.join('\n'), () => `${before.keys.length} != ${after.keys.length}`);
  check('key primitives unchanged', after.prims.join('\n') === before.prims.join('\n'), () => 'primitive changed for a key');
  check('node count unchanged', nodesOf(e.scene).length === liveBefore, () => `${liveBefore} != ${nodesOf(e.scene).length}`);
  const fk = e.core.focusedKey();
  const ab = fk === null ? undefined : e.byKey.get(fk);
  if (ab && e.def.props.includes('focused')) check('focused node instance has focused=true', ab.vm.focused === true, () => `${fk}: ${ab.vm.focused}`);
}

/** VM properties on each instance match node props (for props present with matching type in the kit); nodes without an artboard have no instance. */
function vmChecks(e: Env, scene: Scene, check: Check, when: string) {
  if (e.broken) return;
  for (const n of scene.nodes) {
    const ab = e.byKey.get(n.key);
    if (n.primitive === 'Chart' || !e.kit.resolve(n.primitive)) { check('node without artboard is not instantiated', !ab, () => `${n.key} ${n.primitive}`); continue; }
    if (!ab) { check('node has an instance', false, () => `${n.key} ${n.primitive}`); continue; }
    const bad: string[] = [];
    for (const [k, v] of Object.entries(n.props)) {
      const type = e.def.props.includes(k) ? TYPES.get(k) : undefined;
      const want = typeof v === 'string' && (type === 'string') ? e.kit.drawable(v, n.primitive) : typeof v === 'string' && type === 'enumType' ? v : typeof v === 'number' && type === 'number' ? v : typeof v === 'boolean' && type === 'boolean' ? v : undefined;
      if (ab.vm[k] !== want) bad.push(`${k}: ${JSON.stringify(ab.vm[k])} != ${JSON.stringify(want)}`);
    }
    check(`node props written to VM (${when})`, bad.length === 0, () => `${n.key}: ${bad.join('; ')}`);
  }
}
