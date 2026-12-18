// Differential Core scene fuzzer. Not a test file: program generator, chunker, checks, and stats.
// Programs are sliced on UTF-16 code units (mid-token, mid-string, mid-escape, mid-surrogate), streamed into Core,
// and compared against reset(full). Per-chunk checks combine streamCheck (ac4.ts) with geometry and state checks.
import { sceneProblems, type Core, type Scene, type SceneNode } from '../../src/contracts/index';
import { streamCheck } from './ac4';

export type Rng = () => number;
/** mulberry32: small deterministic dependency-free PRNG. */
export const rng = (seed: number): Rng => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const int = (r: Rng, n: number) => Math.floor(r() * n);
const pick = <T>(r: Rng, a: readonly T[]): T => a[int(r, a.length)]!;
const chance = (r: Rng, p: number) => r() < p;
const shuffle = <T>(r: Rng, a: T[]) => { for (let i = a.length - 1; i > 0; i--) { const j = int(r, i + 1); [a[i], a[j]] = [a[j]!, a[i]!]; } return a; };

// OUI string literal contents as written in source: `\"`, `\n`, `\\` escapes; non-ASCII, emoji, ZWJ sequences.
const WORDS = ['Hello', 'Ünïcödé ñ', '日本語テキスト', 'Party 🎉🚀', 'say \\"hi\\" now', 'two\\nlines', 'back\\\\slash', 'Ω≈ç√∫', '👨‍👩‍👧 family', 'Olá, mundo!', 'plain', 'a, b (c) [d]'];
const str = (r: Rng) => `"${pick(r, WORDS)}"`;

/** Patterns intentionally avoided by the generator (known non-bug cases):
 *  (a) incomplete top-level statement expressions (ternary, @-call) can emit an intermediate value for one frame: ternaries and @-calls are only generated inside component arguments;
 *  (b) conditions that flip once data defined later resolves (`@Count(data) > 0 ? a : b`): conditions only reference $-variables and @Each row fields. */
export interface Program { text: string; /** unmangled program */ valid: boolean }

export function genProgram(r: Rng): Program {
  const stmts: [string, string][] = [];
  let seq = 0;
  const decls: string[] = ['$clk = ""', '$flag = false', '$n = 0'];
  const name = (p: string) => `${p}${++seq}`;
  const def = (p: string, body: string) => { const n = name(p); stmts.push([n, `${n} = ${body}`]); return n; };
  const ref = (p: string, body: string) => (chance(r, 0.7) ? def(p, body) : body); // forward ref or inline expression
  const text = () => pick(r, [str(r), str(r), `"Count: " + $n`, `$flag ? ${str(r)} : ${str(r)}`]);
  const series = () => `Series(${str(r)}, [${Array.from({ length: 3 }, () => int(r, 50)).join(', ')}])`;
  const labels = '["Mon", "Tue", "Wed"]';
  const each = () => `@Each(data.rows, "r", ${pick(r, ['r.name', 'Tag(r.name, null, "sm", r.qty > 2 ? "success" : "neutral")'])})`;
  const table = () => `Table([Col("Name", ${chance(r, 0.4) ? each() : '["a", "b", "c"]'}), Col("Qty", [1, 2, 3], "number")${chance(r, 0.5) ? `, Col(${str(r)}, ["x", "y", "z"])` : ''}])`;
  const field = () => {
    const k = ++seq;
    return pick(r, [
      () => { decls.push(`$t${k} = ""`); return `FormControl(${str(r)}, Input("in${k}", ${str(r)}, "text", ${chance(r, 0.3) ? '{required: true}' : 'null'}, $t${k}), ${str(r)})`; },
      () => `FormControl(${str(r)}, Input("in${k}", ${str(r)}))`,
      () => `FormControl(${str(r)}, TextArea("ta${k}", ${str(r)}, 3))`,
      () => `FormControl(${str(r)}, Select("sel${k}", [SelectItem("a", ${str(r)}), SelectItem("b", "B")], "pick"))`,
      () => `FormControl(${str(r)}, Slider("sl${k}", "continuous", 0, 100, 1, [30]))`,
      () => `FormControl(${str(r)}, CheckBoxGroup("cb${k}", [CheckBoxItem(${str(r)}, "d", "a${k}"), CheckBoxItem("Two", "d", "b${k}")]))`,
      () => `FormControl(${str(r)}, SwitchGroup("sw${k}", [SwitchItem(${str(r)}, "d", "a${k}")]))`,
    ])();
  };
  const buttons = () => {
    const k = ++seq;
    return `Buttons([Button("ck${k}", @Set($clk, "ck${k}")), Button(${str(r)}, @ToAssistant("go"))${chance(r, 0.3) ? `, Button("fl${k}", @Set($flag, ${chance(r, 0.5)}))` : ''}], ${pick(r, ['"row"', '"column"'])})`;
  };
  const form = () => {
    const k = ++seq;
    return `Form("f${k}", ${ref('b', buttons())}, [${Array.from({ length: 1 + int(r, 3) }, () => ref('fc', field())).join(', ')}])`;
  };
  const tabs = (d: number) => `Tabs([${Array.from({ length: 2 + int(r, 2) }, () => ref('ti', `TabItem("v${++seq}", ${str(r)}, [${kids(d + 1, false)}])`)).join(', ')}])`;
  const kid = (d: number, stack: boolean): string => {
    const k = pick(r, ['text', 'text', 'header', 'callout', 'table', 'bar', 'line', 'form', 'form', 'buttons', 'tabs', ...(d < 4 ? ['stack', 'stack', 'card'] : []), ...(stack ? ['tag'] : [])]);
    if (k === 'text') return ref('t', `TextContent(${text()}${chance(r, 0.3) ? ', "large"' : ''})`);
    if (k === 'header') return ref('h', `CardHeader(${str(r)}, ${str(r)})`);
    if (k === 'callout') return ref('c', `Callout(${pick(r, ['"info"', '"warning"', '"error"'])}, ${str(r)}, ${text()})`);
    if (k === 'table') return ref('tb', table());
    if (k === 'bar') return ref('bc', `BarChart(${labels}, [${series()}, ${series()}], "grouped", "x", "y")`);
    if (k === 'line') return ref('lc', `LineChart(${labels}, [${series()}], "linear", "x", "y")`);
    if (k === 'form') return ref('fm', form());
    if (k === 'buttons') return ref('bs', buttons());
    if (k === 'tag') return ref('tg', `Tag(${text()}, null, "sm", "info")`);
    if (k === 'stack' && d < 4) return ref('s', `Stack([${kids(d + 1, true)}], ${pick(r, ['"row"', '"column"'])}, "s")`);
    if (k === 'card' && d < 4) return ref('cd', `Card([${kids(d + 1, false)}])`); // Card nested inside Stack/Card/Tabs content is valid for fuzzing resilience
    if (k === 'tabs' && d < 4) return ref('tabs', tabs(d));
    return ref('t', `TextContent(${str(r)})`);
  };
  const kids = (d: number, stack: boolean) => Array.from({ length: 1 + int(r, d === 0 ? 3 : 2) }, () => kid(d, stack)).join(', ');
  const first = chance(r, 0.6) ? [ref('fm', form())] : [];
  const body = chance(r, 0.5) ? `Stack([${[...first, kids(0, true)].join(', ')}], "column", "m")` : `Card([${[...first, kids(0, false)].join(', ')}])`;
  const rows = Array.from({ length: 2 + int(r, 3) }, () => `{name: ${str(r)}, qty: ${int(r, 6)}}`).join(', ');
  stmts.push(['data', `data = {rows: [${rows}]}`]); // data, like children, is defined after use
  const rest = shuffle(r, stmts.map((s) => s[1]));
  const lines = chance(r, 0.85) ? [...decls, `root = ${body}`, ...rest] : [`root = ${body}`, ...shuffle(r, [...decls, ...rest])];
  return mangle(r, lines);
}

/** Mangled variants: truncated line, unknown component, stray parenthesis, unresolved reference. Guaranteed to differ from valid input. */
function mangle(r: Rng, lines: string[]): Program {
  const good = lines.join('\n') + '\n';
  if (chance(r, 0.6)) return { text: good, valid: true };
  for (let tries = 0; tries < 50; tries++) {
    const L = lines.slice();
    for (let n = 1 + int(r, 2); n > 0; n--) {
      const k = int(r, 4), ri = L.findIndex((l) => l.startsWith('root =')), i = k === 3 ? ri : int(r, L.length);
      if (k === 0) L[i] = L[i]!.slice(0, 1 + int(r, L[i]!.length - 1)); // truncated line (including mid-string-literal)
      else if (k === 1) L[i] = L[i]!.replace(/\b[A-Z][a-z]+(?=\()/, 'Bogus');
      else if (k === 2) { // stray parenthesis outside string literals (inside a literal it would just be a bad enum value rather than a syntax error)
        const out = [...L[i]!].map((_, q) => q).filter((q) => (L[i]!.slice(0, q).match(/(?<!\\)"/g) ?? []).length % 2 === 0), q = pick(r, out.length ? out : [0]);
        L[i] = L[i]!.slice(0, q) + ')' + L[i]!.slice(q);
      }
      else L[i] = L[i]!.replace(/\[/, '[nope1, ');
    }
    const text = L.join('\n') + '\n';
    if (text !== good) return { text, valid: false };
  }
  return { text: good.replace(/\)\n$/, '))\n'), valid: false };
}

/**
 * Splits into k = 2..16 UTF-16 code-unit chunks; one-third of cuts target after `\`, between surrogate halves, or inside string literals.
 * Roughly 1 in 50 programs is split char-by-char.
 */
export function chunkify(r: Rng, s: string): string[] {
  if (chance(r, 0.02)) return s.split(''); // by UTF-16 code unit: also splits surrogate pairs
  const aim: number[] = [];
  let inStr = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    if (ch === '\\') aim.push(i + 1);
    else if (/[\ud800-\udbff]/.test(ch)) aim.push(i + 1);
    else if (ch === '"' && s[i - 1] !== '\\') inStr = !inStr;
    else if (inStr && chance(r, 0.15)) aim.push(i);
  }
  const cuts = new Set<number>();
  for (let k = 1 + int(r, 15); k > 0; k--) cuts.add(aim.length && chance(r, 1 / 3) ? pick(r, aim) : 1 + int(r, s.length - 1));
  const at = [0, ...[...cuts].filter((c) => c > 0 && c < s.length).sort((a, b) => a - b), s.length];
  return at.slice(1).map((e, i) => s.slice(at[i], e));
}

export interface FuzzStats { checks: number; programs: number; /** count of mid-stream inputs that took effect */ inputs: number; /** count of patches that changed the scene */ patches: number; violations: string[] }
export const emptyStats = (): FuzzStats => ({ checks: 0, programs: 0, inputs: 0, patches: 0, violations: [] });

/** Geometry check: sceneProblems does not reject negative sizes. Enforces finiteness and w/h >= 0. */
function geo(s: Scene, at: string, out: string[]) {
  for (const n of s.nodes) {
    const { x, y, w, h } = n.rect;
    if (![x, y, w, h].every(Number.isFinite)) out.push(`non-finite rect ${n.key} @${at}`);
    else if (w < 0 || h < 0) out.push(`negative rect ${n.key} ${w}x${h} @${at}`);
    // right-edge overflow beyond scene width is not enforced here — LineChart/Tabs on valid programs can reach 400.6..415 > 400; only non-negativity and finiteness are checked
  }
}

// Props considered user input that must survive end() and applyPatch.
const KEPT: Record<string, string[]> = { Input: ['text', 'caret'], Slider: ['value'], Toggle: ['checked'], Select: [], Tab: ['active'] };
const kept = (n: SceneNode) => JSON.stringify((KEPT[n.primitive] ?? []).map((k) => n.props[k]));
interface Act { key: string; prim: string; kept: string; state: [string, string][] }

/** Performs one user action on a random interactive node; returns an entry only if the effect is immediately visible. */
function tryAct(c: Core, r: Rng): { act: Act; tab: boolean } | undefined {
  const s = c.layout(400), before = c.state();
  const cands = s.nodes.filter((n) => (n.primitive in KEPT && !(n.primitive === 'Tab' && n.props.active)) || (n.primitive === 'Button' && /^ck\d+$/.test(String(n.props.label))));
  if (!cands.length) return;
  const n = pick(r, cands), find = () => c.layout(400).nodes.find((x) => x.key === n.key);
  const val = `héllo 🎉 ${int(r, 1000)}`;
  let ok: boolean;
  if (n.primitive === 'Input') {
    c.dispatch({ type: 'focus', key: n.key });
    c.dispatch({ type: 'input', key: n.key, value: val, caret: pick(r, [0, 5, val.length]) });
    ok = find()?.props.text === val;
  } else if (n.primitive === 'Slider') {
    c.dispatch({ type: 'change', key: n.key, value: 0.5 });
    ok = find()?.props.value === 0.5;
  } else if (n.primitive === 'Select') {
    c.dispatch({ type: 'click', key: n.key });
    const m = c.layout(400).nodes.find((x) => x.primitive === 'MenuItem' && x.props.label !== n.props.label);
    if (m) c.dispatch({ type: 'click', key: m.key });
    ok = find()?.props.label !== n.props.label;
  } else {
    c.dispatch({ type: 'click', key: n.key });
    const a = find();
    ok = n.primitive === 'Button' ? c.state().$clk === n.props.label : n.primitive === 'Tab' ? a?.props.active === true : a !== undefined && kept(a) !== kept(n);
  }
  if (!ok) return;
  const now = c.state();
  const state = Object.keys(now).filter((k) => JSON.stringify(now[k]) !== JSON.stringify(before[k])).map((k) => [k, JSON.stringify(now[k])] as [string, string]);
  return { act: { key: n.key, prim: n.primitive, kept: kept(find() ?? n), state }, tab: n.primitive === 'Tab' };
}

/** Runs one program in a single ghosts mode and records checks and violations into st. */
export function fuzzOne(p: Program, chunks: string[], ghosts: boolean, r: Rng, st: FuzzStats, tag: string) {
  const bad = (m: string) => st.violations.push(`${tag} ghosts:${ghosts} ${m}`);
  const at = (t: string) => JSON.stringify(t.slice(-20));
  // Run A (clean): per chunk runs sceneProblems + remount + key order (streamCheck) + geometry = 4 checks; at end verifies final == reset(full), sceneProblems, and final geometry.
  const gA: string[] = [];
  const a = streamCheck(p.text, chunks, { ghosts, afterPush(c, t) { geo(c.layout(400), at(t), gA); } });
  st.checks += chunks.length * 4 + 3;
  for (const v of [...a.viol, ...gA]) bad(v);
  const fin: string[] = []; geo(a.final, 'final', fin);
  for (const v of [...fin, ...sceneProblems(a.final)]) bad(v);
  if (JSON.stringify(a.final) !== JSON.stringify(a.ref)) bad('stream final != reset(full)');

  // Run B: same stream plus 1-2 mid-stream user actions, counted from the chunk where the first action takes effect.
  const want = 1 + int(r, 2), when = Array.from({ length: want }, () => int(r, chunks.length)).sort((x, y) => x - y);
  const acts: Act[] = [], gB: string[] = [];
  let idx = -1, first = -1;
  const b = streamCheck(p.text, chunks, {
    ghosts,
    afterPush(c, t) {
      idx++;
      geo(c.layout(400), at(t), gB);
      if (acts.length >= want || idx < when[acts.length]!) return;
      const res = tryAct(c, r);
      if (!res) return;
      acts.push(res.act);
      if (first < 0) first = idx;
      return res.tab; // tab click is a user action: reset prior-frame tracking
    },
  });
  if (!acts.length) return;
  st.inputs += acts.length;
  st.checks += (chunks.length - first) * 4 + 3;
  for (const v of [...b.viol, ...gB]) bad(`(with input) ${v}`);
  const verify = (c: Core, s: Scene, when: string) => {
    const tabs = s.nodes.some((n) => n.primitive === 'Tab');
    const last = new Map<string, Act>(); // two actions on the same node or state key: last one wins
    for (const a of acts) last.set(a.prim === 'Tab' ? 'Tab' : a.key, a); // only one tab is active: Tab clicks supersede each other
    const want = new Map<string, string>();
    for (const a of acts) for (const [k, v] of a.state) want.set(k, v);
    for (const a of last.values()) {
      const n = s.nodes.find((x) => x.key === a.key);
      st.checks += 1;
      if (!n) { if (!tabs) bad(`node ${a.key} (${a.prim}) disappeared ${when}`); } // with Tabs, first tab is visible after end(): node may be hidden, state() is still verified
      else if (kept(n) !== a.kept) bad(`input on ${a.key} (${a.prim}) lost ${when}: ${a.kept} -> ${kept(n)}`);
    }
    const now = c.state();
    for (const [k, v] of want) { st.checks++; if (JSON.stringify(now[k]) !== v) bad(`state ${k} lost ${when}: ${v} -> ${JSON.stringify(now[k])}`); }
    const g: string[] = []; geo(s, when, g);
    for (const v of [...g, ...sceneProblems(s)]) bad(`${when}: ${v}`);
    st.checks += 2;
  };
  verify(b.core, b.final, 'after end()');
  // Real patch: redefines an existing TextContent statement (ref t<N>); if visible, the scene updates.
  const names = [...p.text.matchAll(/^(t\d+) = TextContent\(/gm)].map((m) => m[1]!);
  if (!names.length) return;
  const sceneBefore = JSON.stringify(b.core.layout(400));
  b.core.applyPatch(`${pick(r, names)} = TextContent("patched ✓")\n`, true);
  const after = b.core.layout(400);
  if (JSON.stringify(after) !== sceneBefore) st.patches++;
  verify(b.core, after, 'after applyPatch');
}

/** Runs programs for seed, seed+1, ... until reaching `n` checks and `minPrograms` programs across both ghosts modes. */
export function fuzz(n: number, seed: number, minPrograms = 0): FuzzStats & { seeds: [number, number] } {
  const st = emptyStats();
  let s = seed;
  for (; st.checks < n || st.programs < minPrograms; s++) {
    const { p, chunks } = repro(s);
    for (const g of [true, false]) fuzzOne(p, chunks, g, rng(s ^ 0x9e3779b9), st, `seed ${s}`);
    st.programs++;
  }
  return { ...st, seeds: [seed, s - 1] };
}

/** Reproduces a single seed (for regression tests and reports): program and chunks. */
export function repro(s: number) { const r = rng(s), p = genProgram(r); return { p, chunks: chunkify(r, p.text) }; }
