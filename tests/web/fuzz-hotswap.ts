// Фаззер hot-swap (план §4.1.4): настоящий Core + настоящий хост на фейковом Rive и фейковом DOM, без браузера.
// Прогон с сидом: стрим программы до случайной точки -> ввод -> снимок -> `setKit` (хост и Core, как в песочнице) -> снимок ->
// остаток стрима. Двойник: тот же стрим и ввод, но сразу в конечном ките; финалы обязаны совпасть. Не тест, см. fuzz-hotswap.test.ts.
import { readFileSync, readdirSync } from 'node:fs';
import type { File, RiveCanvas } from '@rive-app/webgl2-advanced';
import { sceneProblems, type Core, type KitTokens, type Scene, type SceneNode } from '../../src/contracts';
import { createCore } from '../../src/index';
import { createHost, loadKit, type Host, type KitMetrics, type LoadedKit } from '../../src/modules/web';
import { isFlowPart } from '../core/ac4';

// ---------- PRNG (mulberry32) ----------
type Rnd = () => number;
const prng = (seed: number): Rnd => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const int = (r: Rnd, n: number) => Math.floor(r() * n);
const pick = <T>(r: Rnd, xs: readonly T[]): T => xs[int(r, xs.length)]!;

// ---------- киты фейка ----------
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
  // без Slider, Tag и Fallback (узел без артборда пропускается) и без части свойств
  { name: 'lean', artboards: ALL.filter((a) => !['Slider', 'Tag', 'Fallback'].includes(a)), props: PROPS.map(([k]) => k).filter((k) => !['caretX', 'hover', 'tone', 'placeholder'].includes(k)),
    tokens: { enterStagger: 0, springStiffness: 400, springDamping: 30 },
    metrics: { unitsPerEm: 1000, advances: { ' ': 300, i: 300, W: 1000 }, fallback: 560, styles: styles(1.1) } },
  // широкие знаки, другая раскладка; Toggle падает на Fallback; нет focused, invalid, variant
  { name: 'wide', artboards: ALL.filter((a) => a !== 'Toggle'), props: PROPS.map(([k]) => k).filter((k) => !['focused', 'invalid', 'variant'].includes(k)),
    tokens: { enterStagger: 40, springStiffness: 120, springDamping: 14 },
    metrics: { unitsPerEm: 1000, advances: { ' ': 400, i: 400, W: 1100 }, fallback: 680, styles: styles(1.25) } },
];

// ---------- фейковые Rive и DOM ----------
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
      viewModelByName: (name: string) => (name === 'Tokens' ? { defaultInstance: () => ({ number: (k: string) => (k in def.tokens ? { value: (def.tokens as Record<string, number>)[k] } : null), unref() {} }) } : null),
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

/** Минимальный DOM под скрытое поле ввода хоста (input/text.ts): элемент, activeElement, события. */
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

// ---------- окружение: Core + хост ----------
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

/** layout -> host.setScene -> кадр; следит, какой фейковый артборд чей (по порядку создания: новые ключи в порядке сцены). */
function show(e: Env): Scene {
  const scene = e.core.layout(e.width);
  const fresh = scene.nodes.filter((n) => !e.keys.has(n.key) && e.kit.resolve(n.primitive));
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
const settle = (e: Env) => { for (let i = 0; i < 16; i++) e.host.frame(0.05); }; // дольше exitMs и 12 шагов stagger самого медленного кита

// ---------- ввод ----------
type Op = { kind: 'type'; key: string; value: string; caret: number } | { kind: 'change'; key: string; value: number } | { kind: 'click'; key: string } | { kind: 'focus'; key: string };
const TEXTS = ['Привет, мир', 'ünï côdé', '日本語 текст', 'смайл 😀 ok', 'ёжик', 'a b  c', 'ключ=значение', '✔ done'];

function planOps(r: Rnd, scene: Scene): Op[] {
  const by = (role: string) => scene.nodes.filter((n) => n.role === role && n.props.disabled !== true);
  const ops: Op[] = [];
  for (let i = int(r, 4) + 1; i > 0; i--) {
    const kind = pick(r, ['type', 'type', 'change', 'click', 'focus']);
    if (kind === 'type') {
      const n = by('input')[int(r, by('input').length)];
      if (!n) continue;
      const value = pick(r, TEXTS), cut = [...value].map((_, k) => [...value].slice(0, k).join('').length).concat(value.length); // границы кодовых точек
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

/** Ввод тем же путём, что в браузере: фокус в Core, кадр (хост привязывает скрытое поле), `input` из поля. Возвращает, дошло ли. */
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

// ---------- программы ----------
const FORM_PARTS: (() => [string, string[]])[] = [
  () => ['TextContent("Привет, мир ✔ 日本語")', []],
  () => ['FormControl("Name", Input("name", "Ada", "text", null, $name))', ['$name = ""']],
  () => ['FormControl("Notes", TextArea("notes", "Notes", 3))', []],
  () => ['FormControl("Pick", Select("pick", [SelectItem("a", "A"), SelectItem("b", "B")], "Pick", null, $sel))', ['$sel = "a"']],
  () => ['FormControl("Level", Slider("level", "continuous", 0, 100, 1, [40], "Level", null, $lvl))', ['$lvl = [40]']],
  () => ['FormControl("Terms", CheckBoxGroup("terms", [CheckBoxItem("Terms", "Required", "tos"), CheckBoxItem("News", "Monthly", "news", true)], null, $agree))', ['$agree = {}']],
  () => ['FormControl("Plan", RadioGroup("plan", [RadioItem("Monthly", "", "m"), RadioItem("Yearly", "", "y")], "y"))', []],
];
function genProgram(r: Rnd): string {
  const parts = FORM_PARTS.map((f) => f()).filter(() => r() < 0.6);
  parts.push(FORM_PARTS[1]!(), FORM_PARTS[4]!()); // в каждой форме есть поле и слайдер
  const vars = [...new Set(parts.flatMap(([, v]) => v))];
  const stmts = [
    `root = Stack([${r() < 0.5 ? 'title, ' : ''}tabs, form])`,
    'title = CardHeader("Заказ", "ünï")',
    `tabs = Tabs([TabItem("a", "Alpha", [TextContent("one")]), TabItem("b", "Beta", [TextContent("two ✔")]), TabItem("c", "Gamma", [${parts[0]![0]}])])`,
    `form = Form("f", Buttons([Button("Go", @ToAssistant("go", "f"), "primary"), Button("Clear", @Set($lvl, [10]), "secondary")]), [${parts.slice(1).map(([s]) => (s.startsWith('FormControl') ? s : `FormControl("x", ${s})`)).join(', ')}])`,
  ];
  for (let i = stmts.length - 1; i > 1; i--) { const j = 1 + int(r, i); [stmts[i], stmts[j]] = [stmts[j]!, stmts[i]!]; } // ссылки вперёд
  const need = ['$name', '$sel', '$lvl', '$agree'].filter((v) => !vars.some((d) => d.startsWith(v)));
  return [...vars, ...need.map((v) => `${v} = ""`), ...stmts].join('\n');
}
const lines = (jsonl: string) => jsonl.trim().split('\n').map((l) => (JSON.parse(l) as { chunk: string }).chunk).join('');
/** Реплеи песочницы (кроме патча q4-revenue-weekly), gallery.oui и t1.oui. */
export function fixedPrograms(): { name: string; text: string }[] {
  const streams = readdirSync('playground/streams').filter((f) => f.endsWith('.jsonl') && !f.includes('weekly')).map((f) => ({ name: f, text: lines(readFileSync(`playground/streams/${f}`, 'utf8')) }));
  return [...streams, ...['spec/gallery.oui', 'spec/t1.oui'].map((f) => ({ name: f, text: readFileSync(f, 'utf8') }))];
}

// ---------- прогон ----------
export interface Totals { checks: number; runs: number; swaps: number; midSwaps: number; inputs: number; violations: string[] }
export const totals = (): Totals => ({ checks: 0, runs: 0, swaps: 0, midSwaps: 0, inputs: 0, violations: [] });

const nodeJson = (n: SceneNode) => JSON.stringify({ ...n, rect: n.rect });
const fieldsOf = (s: Scene) => s.nodes.filter((n) => n.role === 'input').map((n) => `${n.key}|${JSON.stringify(n.props.text)}|${n.props.caret}|${n.props.selectionEnd}`);
// части переноса inline-flow (ADR-0018) зависят от метрик кита — при смене кита их число законно меняется
const nodesOf = (s: Scene) => s.nodes.filter((n) => !isFlowPart(s, n.key));
const snap = (e: Env) => ({
  state: JSON.stringify(e.core.state()), focus: e.core.focusedKey(), fields: fieldsOf(e.scene),
  prims: nodesOf(e.scene).map((n) => `${n.key}=${n.primitive}`).sort(), keys: nodesOf(e.scene).map((n) => n.key).sort(),
});

/** Одно нарушение ловится как строка `<имя>: <деталь>`; сид и шаг добавляет вызывающий. */
export async function runOnce(seed: number, t: Totals, programs: { name: string; text: string }[]): Promise<void> {
  const r = prng(seed);
  const at = (step: string) => `seed ${seed} @${step}`;
  let step = 'init';
  const check = (name: string, ok: boolean, detail: () => string) => {
    t.checks++;
    if (!ok) t.violations.push(`${name}: ${at(step)}: ${detail()}`);
  };
  const heavy = r() < 0.12;
  const prog = heavy ? pick(r, programs) : { name: 'gen', text: genProgram(r) };
  const width = pick(r, [320, 400, 640]), ghosts = r() < 0.4;
  const pattern = pick(r, ['one', 'one', 'same', 'sameKit', 'back']);
  const a = int(r, KITS.length), b = (a + 1 + int(r, KITS.length - 1)) % KITS.length;
  const seq = pattern === 'one' ? [b] : pattern === 'back' ? [b, a] : [a];
  const final = KITS[seq.at(-1)!]!;
  // куски стрима: случайные чанки; точка смены — после k-го
  const K = 3 + int(r, heavy ? 6 : 12), chunks: string[] = [];
  const cuts = [...new Set(Array.from({ length: K - 1 }, () => int(r, prog.text.length)))].sort((x, y) => x - y);
  [0, ...cuts, prog.text.length].forEach((c, i, all) => i && chunks.push(prog.text.slice(all[i - 1], c)));
  const at0 = r() < 0.15 ? chunks.length : 1 + int(r, chunks.length - 1 || 1); // иногда — до конца
  const early = chunks.slice(0, at0), late = chunks.slice(at0);

  const main = await makeEnv(KITS[a]!, width, ghosts), twin = await makeEnv(final, width, ghosts);
  t.runs++;
  try {
    step = 'stream';
    for (const c of early) { main.core.push(c); twin.core.push(c); show(main); }
    check('sceneProblems до', sceneProblems(show(main)).length === 0, () => sceneProblems(main.scene).join('; '));
    show(twin);
    step = 'input';
    const ops = planOps(r, main.scene);
    for (const op of ops) if (apply(main, op)) { t.inputs++; apply(twin, op); }
    settle(main);
    const before = snap(main), liveBefore = nodesOf(main.scene).length;
    check('сцена без ошибок после ввода', sceneProblems(main.scene).length === 0, () => sceneProblems(main.scene).join('; '));

    for (const [i, k] of seq.entries()) {
      step = `setKit ${i + 1}/${seq.length} -> ${KITS[k]!.name}`;
      const old = main.kit, oldGen = main.rive.abs.length;
      const next = pattern === 'sameKit' ? old : await loadKit(main.rive.rive, { riv: main.rive.riv(KITS[k]!), metrics: KITS[k]!.metrics });
      const created = main.host.stats().created;
      Object.assign(main, { kit: next, def: KITS[k]! });
      const sceneAt = main.scene;
      main.host.setKit(next); // как в песочнице: хост, затем Core, затем перерисовка
      const made = main.rive.abs.slice(oldGen);
      const want = sceneAt.nodes.filter((n) => next.resolve(n.primitive));
      const st = main.host.stats();
      check('created вырос на число живых узлов с артбордом', st.created - created === want.length, () => `+${st.created - created}, ждали +${want.length}`);
      check('instances = узлов с артбордом', st.instances === want.length, () => `${st.instances} != ${want.length}`);
      check('exiting пуст сразу после setKit', st.exiting === 0, () => String(st.exiting));
      check('старые инстансы уничтожены', main.rive.abs.slice(0, oldGen).every((x) => x.deletes === 1), () => `живых старых: ${main.rive.abs.slice(0, oldGen).filter((x) => x.deletes !== 1).length}`);
      check('в пуле ровно живые инстансы', main.rive.abs.filter((x) => !x.deletes).length === st.instances, () => `${main.rive.abs.filter((x) => !x.deletes).length} != ${st.instances}`);
      if (made.length === want.length) { main.byKey = new Map(want.map((n, j) => [n.key, made[j]!])); main.broken = false; } else main.broken = true;
      check('число созданных артбордов = ожидаемому', made.length === want.length, () => `${made.length} != ${want.length}`);
      vmChecks(main, sceneAt, check, 'сразу после host.setKit');
      main.core.setKit(next.kit);
      step += ' + кадры';
      show(main);
      if (r() < 0.5 || i === seq.length - 1) settle(main);
      if (old !== next) old.dispose();
      t.swaps++;
      if (late.length) t.midSwaps++;
      sameChecks(main, before, check, liveBefore);
      if (i === seq.length - 1) for (const x of main.rive.abs.slice(0, oldGen)) check('старый инстанс уничтожен ровно один раз', x.deletes === 1, () => `${x.file}/${x.name}: ${x.deletes}`);
    }
    settle(main);
    const st = main.host.stats();
    check('exiting пуст после exitMs', st.exiting === 0, () => String(st.exiting));
    const owned = new Set(main.byKey.values());
    check('нет живых инстансов, не принадлежащих узлам сцены', main.rive.abs.filter((x) => !x.deletes).every((x) => owned.has(x)), () => `${main.rive.abs.filter((x) => !x.deletes && !owned.has(x)).length} лишних`);
    vmChecks(main, main.scene, check, 'после смены и кадров');
    check('сцена ок после смены', sceneProblems(main.scene).length === 0, () => sceneProblems(main.scene).join('; '));

    step = 'continue';
    for (const c of late) { main.core.push(c); twin.core.push(c); show(main); show(twin); }
    main.core.end(); twin.core.end();
    show(main); show(twin); settle(main); settle(twin);
    check('сцена ок в конце', sceneProblems(main.scene).length === 0, () => sceneProblems(main.scene).join('; '));
    check('exiting пуст в конце', main.host.stats().exiting === 0, () => String(main.host.stats().exiting));
    // сравнение с двойником: тот же стрим и ввод без смены
    check('финал: state', JSON.stringify(main.core.state()) === JSON.stringify(twin.core.state()), () => 'state различается');
    check('финал: focusedKey', main.core.focusedKey() === twin.core.focusedKey(), () => `${main.core.focusedKey()} != ${twin.core.focusedKey()}`);
    check('финал: число узлов', main.scene.nodes.length === twin.scene.nodes.length, () => `${main.scene.nodes.length} != ${twin.scene.nodes.length}`);
    const tw = new Map(twin.scene.nodes.map((n) => [n.key, n]));
    for (const n of main.scene.nodes) check('финал: узел как у двойника (ключ, примитив, props, rect)', tw.has(n.key) && nodeJson(tw.get(n.key)!) === nodeJson(n), () => `${n.key}: ${nodeJson(n)} != ${tw.has(n.key) ? nodeJson(tw.get(n.key)!) : 'нет'}`);
    const vm = (a?: Ab) => JSON.stringify(Object.entries(a?.vm ?? {}).filter(([k, v]) => !(k === 'focused' && v === false)).sort()); // focused:false = «не был в фокусе»
    for (const [k, ab] of main.byKey) {
      const o = twin.byKey.get(k);
      check('финал: VM инстанса как у двойника', !!o && vm(o) === vm(ab), () => `${k}: ${vm(ab)} != ${vm(o)}`);
    }
    check('финал: число инстансов', main.host.stats().instances === twin.host.stats().instances, () => `${main.host.stats().instances} != ${twin.host.stats().instances}`);
  } finally {
    step = 'destroy';
    for (const e of [main, twin]) {
      settle(e);
      e.host.destroy();
      check('destroy: создано = удалено', e.rive.abs.every((x) => x.deletes === 1), () => `${e.rive.abs.filter((x) => x.deletes !== 1).length} из ${e.rive.abs.length}`);
    }
  }
}

type Check = (name: string, ok: boolean, detail: () => string) => void;

/** Что обязано не измениться при смене кита. */
function sameChecks(e: Env, before: ReturnType<typeof snap>, check: Check, liveBefore: number) {
  const after = snap(e);
  check('core.state() равен', after.state === before.state, () => `${before.state} != ${after.state}`);
  check('focusedKey тот же', after.focus === before.focus, () => `${before.focus} != ${after.focus}`);
  check('значение и каретка полей те же', after.fields.join('\n') === before.fields.join('\n'), () => `${before.fields.join(',')} != ${after.fields.join(',')}`);
  check('ключи сцены те же', after.keys.join('\n') === before.keys.join('\n'), () => `${before.keys.length} != ${after.keys.length}`);
  check('примитивы ключей те же', after.prims.join('\n') === before.prims.join('\n'), () => 'примитив ключа сменился');
  check('узлов столько же', nodesOf(e.scene).length === liveBefore, () => `${liveBefore} != ${nodesOf(e.scene).length}`);
  const fk = e.core.focusedKey();
  const ab = fk === null ? undefined : e.byKey.get(fk);
  if (ab && e.def.props.includes('focused')) check('у инстанса фокусного узла focused', ab.vm.focused === true, () => `${fk}: ${ab.vm.focused}`);
}

/** Свойства VM каждого инстанса = props узла (то, что в ките есть и подходит по типу); у узла без артборда инстанса нет. */
function vmChecks(e: Env, scene: Scene, check: Check, when: string) {
  if (e.broken) return;
  for (const n of scene.nodes) {
    const ab = e.byKey.get(n.key);
    if (!e.kit.resolve(n.primitive)) { check('узел без артборда не рисуется', !ab, () => `${n.key} ${n.primitive}`); continue; }
    if (!ab) { check('у узла есть инстанс', false, () => `${n.key} ${n.primitive}`); continue; }
    const bad: string[] = [];
    for (const [k, v] of Object.entries(n.props)) {
      const type = e.def.props.includes(k) ? TYPES.get(k) : undefined;
      const want = typeof v === 'string' && (type === 'string') ? e.kit.drawable(v) : typeof v === 'string' && type === 'enumType' ? v : typeof v === 'number' && type === 'number' ? v : typeof v === 'boolean' && type === 'boolean' ? v : undefined;
      if (ab.vm[k] !== want) bad.push(`${k}: ${JSON.stringify(ab.vm[k])} != ${JSON.stringify(want)}`);
    }
    check(`props узла записаны в VM (${when})`, bad.length === 0, () => `${n.key}: ${bad.join('; ')}`);
  }
}
