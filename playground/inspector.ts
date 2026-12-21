// Inspector (docs/design/studio: .insp, .ed, .L, .kv, .log, .rl, .prm, .rail; AC-33): tabs Code, $state, Spec & .riv.
// Code: the run's OpenUI Lang by lines, highlighted; the streamed line, a patch's added and deleted lines and the lines
// with errors are marked; a transparent textarea over the lines takes edits. The width follows a drag of the left edge
// (double click resets it); on a wide window the inspector collapses to a 44 px rail.
import { mergeStatements } from '@openuidev/lang-core';
import library from '../spec/openui-library.json';
import type { Core, CoreError, CustomComponentSpec } from '../src/contracts';
import { createCore } from '../src/index';
import { buildSystemPrompt } from '../src/modules/llm/prompt';
import { lineStatement } from './xray';

// c comment, s string, v $state, k component, u literal, p prop name, x punctuation (prototype `hl`); n is the statement name.
const HL = /(\/\/.*|#.*)|("(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?)|(\$\w+)|(\b[A-Z]\w*(?=\())|(-?\b\d+(?:\.\d+)?\b|\b(?:true|false|null)\b)|(\b[a-z_]\w*(?=\s*:))|([[\](){},=])/g;
const KINDS = 'csvkupx';
/** One source line as runs of [token class, text]; '' is plain text. */
export function highlight(line: string): [string, string][] {
  const out: [string, string][] = [];
  const name = /^[a-z_]\w*(?=\s*=(?!=))/.exec(line)?.[0];
  if (name) out.push(['n', name]);
  let last = name?.length ?? 0;
  let m: RegExpExecArray | null;
  HL.lastIndex = last;
  while ((m = HL.exec(line))) {
    if (m.index > last) out.push(['', line.slice(last, m.index)]);
    out.push([KINDS[m.slice(1).findIndex(Boolean)]!, m[0]]);
    last = HL.lastIndex;
  }
  if (last < line.length) out.push(['', line.slice(last)]);
  return out;
}

export interface Line { text: string; cls: string }
const plain = (lines: string[]): Line[] => lines.map((text) => ({ text, cls: '' }));
/** `next` marked against `base` by a line LCS: lines not in `base` are `add`, the base lines gone are `del` where they stood. */
export function diffLines(base: string[], next: string[]): Line[] {
  let a = 0, z = 0;
  while (a < base.length && a < next.length && base[a] === next[a]) a++;
  while (z < base.length - a && z < next.length - a && base[base.length - 1 - z] === next[next.length - 1 - z]) z++;
  const b = base.slice(a, base.length - z), n = next.slice(a, next.length - z), w = n.length + 1;
  // ponytail: an O(b·n) table over the changed middle only; a patch rewrites a few statements. Myers diff if patches grow to thousands of lines.
  const t = new Uint32Array((b.length + 1) * w);
  for (let i = b.length - 1; i >= 0; i--) for (let j = n.length - 1; j >= 0; j--) t[i * w + j] = b[i] === n[j] ? t[(i + 1) * w + j + 1]! + 1 : Math.max(t[(i + 1) * w + j]!, t[i * w + j + 1]!);
  const mid: Line[] = [];
  for (let i = 0, j = 0; i < b.length || j < n.length;) {
    if (i < b.length && j < n.length && b[i] === n[j]) { mid.push({ text: n[j++]!, cls: '' }); i++; }
    else if (i < b.length && (j === n.length || t[(i + 1) * w + j]! >= t[i * w + j + 1]!)) mid.push({ text: b[i++]!, cls: 'del' });
    else mid.push({ text: n[j++]!, cls: 'add' });
  }
  return [...plain(next.slice(0, a)), ...mid, ...plain(next.slice(next.length - z))];
}

const rows = (t: string) => t.replace(/\n$/, '').split('\n');
/** The Code tab for a run: its text, or for a patch on `base` the merged program with the patch's lines marked (deleted ones only while it streams). */
export function codeLines(text: string, base: string | undefined, ended: boolean, errors: CoreError[]): Line[] {
  let lines = base === undefined ? plain(text ? text.split('\n') : []) // nothing yet: no line, and no append for ac-21's count
    : diffLines(rows(base), rows(mergeStatements(base, text)));
  if (ended) lines = lines.filter((l) => l.cls !== 'del');
  const bad = new Set(errors.flatMap((e) => (e.statementId ? [e.statementId] : [])));
  for (const l of lines) if (l.cls !== 'del' && bad.has(lineStatement(l.text) ?? '')) l.cls += ' e';
  const at = ended ? undefined : base === undefined ? lines.at(-1) : lines.findLast((l) => l.cls === 'add');
  if (at) at.cls += ' strm';
  return lines;
}

/** "What Claude sees": the system prompt's signature lines of the custom components and of the components the program uses. */
export function promptFragment(prompt: string, custom: string[], used: Set<string>): string {
  const sec = prompt.split('\n## Component Signatures')[1]?.split('\n## ')[0] ?? '';
  const sigs = new Map(sec.split('\n').flatMap((l) => { const n = /^([A-Z]\w*)\(/.exec(l)?.[1]; return n ? [[n, l] as const] : []; }));
  const std = [...sigs.keys()].filter((n) => !custom.includes(n));
  const inUse = std.filter((n) => used.has(n));
  return ['// custom .riv components, generated from each view model',
    ...(custom.length ? custom.map((n) => sigs.get(n) ?? `// ${n}: not in the prompt`) : ['//   none yet: + .riv Component adds one']),
    `// standard components in this program (${inUse.length} of ${std.length})`, ...inUse.map((n) => sigs.get(n)!),
    `// … ${std.length - inUse.length} more standard components`].join('\n');
}

/** Component names called in a program. */
export const usedIn = (text: string) => new Set([...text.matchAll(/\b([A-Z]\w*)\(/g)].map((m) => m[1]!));
/** A $state field's text as a value: JSON when it parses, else the text itself. */
export const parseValue = (s: string): unknown => { try { return JSON.parse(s); } catch { return s; } };
/** The inspector's width for a pointer at `x`: 320 px up to 760 px or 60 % of the window (prototype). */
export const widthAt = (x: number, vw: number) => Math.round(Math.min(Math.max(320, vw - x), Math.min(760, vw * 0.6)));

type Tab = 'code' | 'state' | 'spec';
export interface InspectorOptions {
  main: HTMLElement; // the grid whose second column is the inspector
  source: HTMLElement; // `<pre data-testid=source>`: one `.L` per line, its text content is the shown program
  errors: HTMLElement;
  extra: Node[]; // the hint, at the end of Spec & .riv
  core(): Core | undefined;
  file(): string;
  kit(): { name: string; bg: string };
  specs(): CustomComponentSpec[];
  /** A finished program was edited in the textarea. */
  onEdit(text: string): void;
}

export function createInspector(o: InspectorOptions) {
  const mk = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, ...kids: (Node | string)[]) => {
    const e = document.createElement(tag);
    e.className = cls;
    e.append(...kids);
    return e;
  };
  const tid = <E extends HTMLElement>(e: E, id: string) => { e.dataset.testid = id; return e; };
  const sec = (title: string, side: HTMLElement, ...body: Node[]) => mk('section', 'sec', mk('div', 'sec-h', mk('b', '', title), side), ...body);
  const { main, source, errors } = o;
  let tab: Tab = 'code';

  // Code
  const file = mk('span', 'file'), stat = tid(mk('span', 'stat2'), 'code-status');
  const ta = tid(mk('textarea', 'code-in'), 'code-input');
  Object.assign(ta, { spellcheck: false, autocomplete: 'off', ariaLabel: 'OpenUI Lang source' });
  ta.setAttribute('autocapitalize', 'off');
  ta.oninput = () => o.onEdit(ta.value);
  const edm = mk('div', 'edm', source, ta), ed = mk('div', 'ed', edm);
  const pCode = mk('div', 'ipanel', mk('div', 'ibar', file, stat), ed, errors,
    mk('div', 'ifoot', mk('span', '', 'Edit any line once the stream ends: the scene updates in place, with no remount.')));
  let shown: Line[] = [];
  let disp = '';
  const row = (l: Line, nl: boolean) => {
    const r = mk('span', `L src-line ${l.cls}`, mk('span', 'tx', ...highlight(l.text).map(([c, t]) => (c ? mk('span', `t-${c}`, t) : t))));
    if (nl) r.append(Object.assign(mk('i', '', '\n'), { hidden: true })); // the source's text stays the program's, line breaks included
    return r;
  };
  const ensureVis = (r: HTMLElement) => { const t = r.offsetTop, b = t + r.offsetHeight; if (t < ed.scrollTop + 8 || b > ed.scrollTop + ed.clientHeight - 24) ed.scrollTop = Math.max(0, t - ed.clientHeight / 2); };
  /** Lines before the first changed text keep their elements (only the class changes): one append per stream chunk. */
  const paint = (lines: Line[]) => {
    let i = 0;
    while (i < lines.length && i < shown.length && lines[i]!.text === shown[i]!.text) i++;
    if (lines.length !== shown.length) i = Math.max(0, Math.min(i, shown.length - 1, lines.length - 1)); // the old or new last line changes its break
    lines.slice(0, i).forEach((l, k) => { const r = source.children[k]; if (r && l.cls !== shown[k]!.cls) r.className = `L src-line ${l.cls}`; });
    while (source.childNodes.length > i) source.lastChild!.remove();
    if (i < lines.length) source.append(...lines.slice(i).map((l, k) => row(l, i + k < lines.length - 1)));
    shown = lines;
  };

  // $state
  const kv = mk('div', 'kv'), logList = tid(mk('div', 'log'), 'state-log'), stCount = mk('span', ''), logN = mk('span', '');
  const clear = tid(mk('button', 'lnk', 'Clear'), 'log-clear');
  const pState = mk('div', 'ipanel', mk('div', 'scr', tid(sec('Reactive variables', stCount, kv), 'state-vars'), sec('Events & actions', mk('span', '', logN, clear), logList)));
  const dot = mk('i', 'tdot');
  const entries: { t: number; ty: string; tx: string }[] = [];
  const renderLog = () => {
    logList.replaceChildren(...(entries.length ? entries.map((e) => mk('div', 'lg', mk('time', '', new Date(e.t).toTimeString().slice(0, 8)), mk('span', 'ty', e.ty), mk('span', 'tx2', e.tx)))
      : [mk('div', 'lg empty', 'Move a slider, press a button or apply a patch: vmChange, @ToAssistant, Mutation, Patch and Undo land here.')]));
    logN.textContent = entries.length ? `${entries.length} events` : '';
  };
  clear.onclick = () => { entries.length = 0; renderLog(); };
  const stateRow = (k: string) => {
    const inp = tid(mk('input', 'vv'), `state-${k.slice(1)}`);
    Object.assign(inp, { spellcheck: false, autocomplete: 'off', ariaLabel: `${k} value` });
    inp.onkeydown = (e) => { if (e.key === 'Enter') inp.blur(); };
    inp.onchange = () => { const v = parseValue(inp.value); o.core()?.restoreState({ [k]: v }); log('$state', `${k} = ${JSON.stringify(v)}`); };
    const r = mk('div', 'kvr', mk('code', 'kk', k), inp, mk('span', 'kt'));
    r.dataset.sk = k;
    return r;
  };
  const renderState = () => {
    const st = o.core()?.state() ?? {}, keys = Object.keys(st);
    if (kv.dataset.k !== keys.join('\u0001')) {
      kv.dataset.k = keys.join('\u0001');
      kv.replaceChildren(...(keys.length ? keys.map(stateRow) : [mk('div', 'kvr none', 'No state declared yet')]));
    }
    for (const r of kv.querySelectorAll<HTMLElement>('[data-sk]')) {
      const k = r.dataset.sk!, inp = r.children[1] as HTMLInputElement, j = JSON.stringify(st[k]) ?? 'undefined';
      if (inp !== document.activeElement && inp.value !== j) inp.value = j;
      r.children[2]!.textContent = typeof st[k];
    }
    stCount.textContent = `${keys.length} vars`;
  };
  const log = (ty: string, tx: string) => {
    entries.unshift({ t: Date.now(), ty, tx });
    entries.length = Math.min(entries.length, 80);
    if (tab === 'state') renderLog(); else dot.classList.add('on');
  };

  // Spec & .riv
  const rivList = tid(mk('div', 'rl'), 'riv-list'), prm = tid(mk('pre', 'prm'), 'prompt-fragment'), chips = tid(mk('div', ''), 'spec-list');
  const q = tid(mk('input', ''), 'spec-filter');
  Object.assign(q, { placeholder: 'Filter components', ariaLabel: 'Filter components' });
  const pSpec = mk('div', 'ipanel', mk('div', 'scr', sec('Connected .riv', mk('span', ''), rivList), sec('What Claude sees', mk('span', '', 'LibrarySpec in the system prompt'), prm),
    sec('LibrarySpec', mk('span', '', `${Object.keys(library.components).length} standard`), mk('div', 'sec-b', mk('label', 'srch', q), chips)), mk('div', 'sec-b extra', ...o.extra)));
  let prompt = { key: '', text: '' };
  let specKey = '';
  const rr = (name: string, note: string, ico: Node, sig?: string) => mk('div', 'rr', mk('span', 'ico', ico), mk('b', '', name), mk('span', 'mute', note), ...(sig ? [mk('code', '', sig)] : []));
  const renderSpec = () => {
    const specs = o.specs(), kit = o.kit(), used = usedIn(disp), names = specs.map((s) => s.name);
    const key = [kit.name, names.join(), [...used].join(), q.value].join('|');
    if (key === specKey) return;
    specKey = key;
    if (prompt.key !== names.join()) prompt = { key: names.join(), text: buildSystemPrompt(createCore({ customComponents: specs }).registerCustomComponents([])) };
    const sq = mk('i', 'sq');
    sq.style.background = kit.bg;
    const sigs = promptFragment(prompt.text, names, used);
    rivList.replaceChildren(rr(`${kit.name}.riv`, 'kit', sq), ...specs.map((s) => rr(`${s.name}.riv`, used.has(s.name) ? 'in scene' : 'registered', mk('i', 'sq'), sigs.split('\n').find((l) => l.startsWith(`${s.name}(`)))));
    prm.replaceChildren(...sigs.split('\n').flatMap((l, i) => [...(i ? ['\n'] : []), l.startsWith('//') ? mk('span', 'c', l) : l]));
    const f = q.value.trim().toLowerCase();
    const group = (name: string, list: string[], riv = false) => {
      const it = list.filter((n) => n.toLowerCase().includes(f));
      return it.length ? [mk('div', 'sg', mk('div', 'sg-h', name, mk('span', '', String(it.length))), mk('div', 'chips', ...it.map((n) => mk('span', used.has(n) ? 'cp u' : 'cp', n, ...(riv ? [mk('small', '', '.riv')] : [])))))] : [];
    };
    const groups = [...group('Custom, from .riv', names, true), ...library.componentGroups.flatMap((g) => group(g.name, g.components))];
    chips.replaceChildren(...(groups.length ? groups : [mk('p', 'mute', 'No components match.')]));
  };
  q.oninput = renderSpec;

  // Tabs, rail, width
  const panels: Record<Tab, HTMLElement> = { code: pCode, state: pState, spec: pSpec };
  const TABS: [Tab, (string | Node)[]][] = [['code', ['Code']], ['state', [mk('span', 'mono', '$state'), dot]], ['spec', ['Spec & .riv']]];
  const tabs = TABS.map(([t, label]) => { const b = tid(mk('button', '', ...label), `tab-${t}`); b.role = 'tab'; b.onclick = () => setTab(t); return b; });
  const setTab = (t: Tab) => {
    tab = t;
    TABS.forEach(([id], i) => { tabs[i]!.ariaSelected = String(id === t); panels[id].hidden = id !== t; });
    if (t === 'state') { dot.classList.remove('on'); renderState(); renderLog(); }
    if (t === 'spec') renderSpec();
  };
  const setCol = (v: boolean) => { main.classList.toggle('col', v); };
  const colBtn = tid(mk('button', 'btn q colb', '›'), 'insp-collapse');
  Object.assign(colBtn, { ariaLabel: 'Collapse panel', title: 'Collapse panel', onclick: () => setCol(true) });
  const railBtn = (id: string, label: string, text: string, t?: Tab) => {
    const b = tid(mk('button', 'btn q', text), id);
    Object.assign(b, { ariaLabel: label, title: label, onclick: () => { if (t) setTab(t); setCol(false); } });
    return b;
  };
  const rail = tid(mk('div', 'rail', railBtn('insp-expand', 'Expand panel', '‹'), mk('span', 'sep'), railBtn('rail-code', 'Code', '</>', 'code'),
    railBtn('rail-state', '$state', '$', 'state'), railBtn('rail-spec', 'Spec & .riv', '{}', 'spec')), 'insp-rail');
  const rsz = tid(mk('div', 'rsz'), 'insp-resize');
  Object.assign(rsz, { role: 'separator', tabIndex: 0, ariaLabel: 'Resize inspector', title: 'Drag to resize, double-click to reset' });
  rsz.setAttribute('aria-orientation', 'vertical');
  const setW = (w: number | null) => (w === null ? main.style.removeProperty('--iw') : main.style.setProperty('--iw', `${w}px`));
  rsz.onpointerdown = (e) => {
    e.preventDefault();
    rsz.setPointerCapture(e.pointerId);
    main.classList.add('drag');
    rsz.onpointermove = (p) => setW(widthAt(p.clientX, innerWidth));
    rsz.onpointerup = rsz.onpointercancel = () => { rsz.onpointermove = null; main.classList.remove('drag'); };
  };
  rsz.ondblclick = () => setW(null);
  rsz.onkeydown = (e) => { const d = { ArrowLeft: 24, ArrowRight: -24 }[e.key]; if (d) { e.preventDefault(); setW(widthAt(innerWidth - el.offsetWidth - d, innerWidth)); } };
  const itabs = mk('div', 'itabs', ...tabs, colBtn);
  itabs.role = 'tablist';
  const el = tid(mk('aside', 'insp', rsz, rail, itabs, pCode, pState, pSpec), 'inspector');
  el.ariaLabel = 'Inspector';
  setTab('code');

  return {
    el,
    log,
    /** The run's text (a patch's when `base` is set), whether it ended and Core's errors: the Code tab and the textarea. */
    code(text: string, base: string | undefined, ended: boolean, errs: CoreError[]) {
      const follow = base !== undefined || ed.scrollHeight - ed.scrollTop - ed.clientHeight < 24; // the reader has not scrolled up
      const lines = codeLines(text, base, ended, errs);
      paint(lines);
      disp = lines.map((l) => l.text).join('\n');
      ta.readOnly = !ended;
      if (document.activeElement !== ta && ta.value !== disp) ta.value = disp;
      file.textContent = o.file();
      stat.textContent = !ended ? 'Streaming…' : errs.length ? `${errs.length} error${errs.length === 1 ? '' : 's'}` : 'Parsed';
      stat.classList.toggle('bad', ended && errs.length > 0);
      const s = source.querySelector<HTMLElement>('.strm');
      if (s && follow) ensureVis(s);
    },
    /** Fold into the rail (true) or open (false); 3-up folds it while it is open. */
    collapse: setCol,
    get collapsed() { return main.classList.contains('col'); },
    /** Core changed: the visible tab follows it. */
    refresh() { if (main.classList.contains('col')) return; if (tab === 'state') renderState(); if (tab === 'spec') renderSpec(); },
  };
}
