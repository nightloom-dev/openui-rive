// Studio sandbox: plain HTML shell around the stage. Replays feed OpenUI Lang into the real Core with no API key needed;
// the Rive host (src/modules/web) renders scenes with a kit from loadKit and forwards pointer and text input into Core;
// the 2D debug renderer is a draw-only toggle. The kit switcher and drag-and-drop .riv files swap kits live.
import { mergeStatements } from '@openuidev/lang-core';
import { accentOf } from './accent';
import { parseShare, shareHash } from './share';
import type { Core, HostEvent, Scene } from '../src/contracts';
import { swapNote } from './swap-note';
import { createCore } from '../src/index';
import { COMPONENT_SPECS, loadComponents } from './components';
import { createShelf, dropToast, pick } from './shelf';
import { argb } from '../src/modules/web/host/chart';
import { createHost, drawChart, createPacer, createMeasure, createMirror, loadKit, type CustomRegistry, type Host, type KitIcons, type KitMetrics, type KitSource, type LoadedKit } from '../src/modules/web';
import { createPlayer, replayDuration, SPEEDS } from './player';
import { getRive } from './probe/rive.ts';
import { replays, type Replay } from './replays';
import { drawScene } from '../src/modules/debug';
import { createOverlay } from './overlay';
import { syncState, tee, type Sink } from './threeup';
import { createXray, xbox } from './xray';
import { createInspector } from './inspector';
import report from '../tests/conformance/report.json';
import { benchBadges, summarize, tally, type BenchFacts, type Report } from './report/summary';
import { canWatch, pickAndWatch } from './watch';
import './sandbox.css';

// Themes: kits/<theme>.riv layered over the Blueprint base, fetched on first pick. The page under the canvas is the
// kit's own (Tokens.bg and its backdrop pattern): the host paints it on a layer below the canvas.
const BASE = 'blueprint';
const kitName = (file: string) => file.replace(/^.*\//, '').replace(/\.riv$/, '');
/** The kit's page colour as CSS (the loader gives every kit the base kit's when it has none). */
const pageOf = (k: LoadedKit | undefined) => (k?.kit.tokens.bg === undefined ? '' : argb(k.kit.tokens.bg));
const rivUrls = import.meta.glob<string>('../kits/*.riv', { query: '?url', import: 'default', eager: true });
const metricsOf = import.meta.glob<KitMetrics>('../kits/*.metrics.json', { import: 'default' });
const iconsOf = import.meta.glob<KitIcons>('../kits/*.icons.json', { import: 'default' });

// CSS px, independent of the canvas backing store (which is scaled by devicePixelRatio).
const SCENE_WIDTH = 720;
const SHELL_PADDING = 88; // .canvas 2 × 12 px + .sheet 2 × 32 px (sandbox.css)
const sceneWidth = () => Math.min(SCENE_WIDTH, table.clientWidth - SHELL_PADDING);
const stage = document.querySelector<HTMLCanvasElement>('canvas#stage')!; // 2D debug

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, testid: string, init?: (e: HTMLElementTagNameMap[K]) => void) => {
  const e = document.createElement(tag);
  e.dataset.testid = testid;
  init?.(e);
  return e;
};
const CHEVRON = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
const PLAY = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z"/></svg>';
const select = (testid: string, options: string[], value?: string) =>
  el('select', testid, (s) => {
    for (const o of options) s.append(new Option(o, o));
    if (value) s.value = value;
  });

const riveStage = el('canvas', 'rive-stage', (c) => { c.hidden = true; c.style.position = 'relative'; }); // over the backdrop
// The kit's page rendered on a 2D canvas under the Rive canvas, out to the sheet's edges (backdropMargin lets rulers
// sit along the sheet's edge, outside the scene); prepended first in the body so it stays underneath.
const backdropLayer = el('canvas', 'backdrop-layer', (c) => { Object.assign(c.style, { position: 'absolute', pointerEvents: 'none' }); });
// Charts are drawn on a 2D canvas laid over the Rive canvas (same bounding box).
const chartLayer = el('canvas', 'chart-layer', (c) => { Object.assign(c.style, { position: 'absolute', pointerEvents: 'none' }); });
const rendererSel = select('renderer-select', ['rive', '2d']);
const speedSel = select('speed-select', SPEEDS.map(String), '1');
// Diagnostic (X-Ray): ghosts for unresolved references; off by default, `?ghosts=1` turns it on at load.
const ghostsToggle = el('input', 'ghosts-toggle', (i) => { i.type = 'checkbox'; i.role = 'switch'; i.checked = new URLSearchParams(location.search).get('ghosts') === '1'; });
const jitter = el('input', 'jitter-toggle', (i) => { i.type = 'checkbox'; });
const playBtn = el('button', 'play-button', (b) => { b.className = 'btn pri'; b.ariaLabel = 'Play'; b.innerHTML = PLAY; b.title = 'Play the scenario again from the start'; });
const threeUpBtn = el('button', 'threeup-button', (b) => { b.className = 'btn'; b.textContent = '3-up'; b.ariaPressed = 'false'; });
const copyBtn = el('button', 'copy-link', (b) => { b.className = 'btn'; b.textContent = 'Copy share link'; });
const duration = el('span', 'duration'); // a replay's length in ms, or what a live request waits for
const nodeCount = el('span', 'node-count', (s) => { s.dataset.unit = 'nodes'; });
// Live mode: user prompt and optional BYOK key. The key lives in this input field only, for the life of the page.
const promptInput = el('input', 'prompt-input', (i) => { i.type = 'text'; i.ariaLabel = 'Request'; });
const keyInput = el('input', 'key-input', (i) => { i.type = 'password'; i.placeholder = 'sk-ant-…'; i.ariaLabel = 'API key'; i.autocomplete = 'off'; });
const liveBtn = el('button', 'live-button', (b) => { b.className = 'btn q'; b.textContent = 'Send'; });
const source = el('pre', 'source', (p) => { p.className = 'source'; });
const errors = el('ul', 'errors', (u) => { u.className = 'errors'; });
const toast = el('div', 'toast', (d) => { d.hidden = true; d.className = 'toast'; d.ariaLive = 'polite'; });

// The shell (sandbox.css): the top bar of cells, the stage on a sheet in the kit's colour on the table, the inspector.
const box = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, ...children: (Node | string)[]) => {
  const e = document.createElement(tag);
  e.className = className;
  e.append(...children);
  return e;
};
const field = (name: string, control: HTMLElement) => box('label', 'field', name, control);
const brand = box('h1', 'cell brand', 'OpenUI Rive', box('span', '', 'Studio'));
const ghostsLabel = el('label', 'ghosts-label', (l) => {
  l.className = 'msw';
  l.title = 'Ghosts where a reference is not defined yet (applies to the next run)';
  l.append(ghostsToggle, 'Show unresolved slots (diagnostic)');
});
const jitterLabel = el('label', 'jitter-label', (l) => {
  l.className = 'field';
  l.title = 'Replay in bursts with pauses: pacing evens them out';
  l.append(jitter, 'Jittery network');
});

// Modals (the conformance report, Get Code): Escape or a click outside closes them.
const modals: HTMLElement[] = [];
const modal = (testid: string, title: string, ...body: Node[]) => {
  const m = el('div', testid, (d) => { d.className = 'modal'; d.hidden = true; d.role = 'dialog'; d.ariaModal = 'true'; d.ariaLabel = title; });
  const close = el('button', `${testid}-close`, (b) => { b.className = 'btn'; b.textContent = 'Close'; b.onclick = () => { m.hidden = true; }; });
  m.append(box('div', 'mbox', box('div', 'mh', box('h3', '', title), close), ...body));
  m.addEventListener('click', (e) => { if (e.target === m) m.hidden = true; });
  modals.push(m);
  return m;
};
// `focus` off: dropping a file on the window must not steal focus from a text field (a blur ends text editing).
const showModal = (m: HTMLElement, focus = true) => { m.hidden = false; if (focus) m.querySelector('button')!.focus(); };
addEventListener('keydown', (e) => { if (e.key === 'Escape') for (const m of modals) m.hidden = true; });

// Conformance summary: counts come from tests/conformance/report.json; the button opens the report modal.
// FPS and remounts badges appear only when the bench folder has a saved `npm run bench` output (report.json); no static claims.
const bench = Object.values(import.meta.glob<BenchFacts>('./bench/report.json', { eager: true, import: 'default' }))[0];
const sum = summarize(report as Report);
const badge = (testid: string, label: string, t: { pass: number; total: number; clean: boolean } | null) =>
  el('a', testid, (a) => { a.className = 'badge'; a.href = './playground/report/index.html'; a.textContent = tally(label, t); a.dataset.ok = String(!!t?.clean); });
const badges = box('nav', 'badges', badge('badge-l1', 'L1', sum.l1), badge('badge-l2', 'L2', sum.l2),
  ...benchBadges(bench).map((b) => el('a', b.testid, (a) => { a.className = 'badge'; a.href = './playground/bench/index.html'; a.textContent = b.text; a.dataset.ok = String(b.ok); })));
const reportModal = modal('report-modal', 'Tests', box('p', '', 'OpenUI Lang 1.0 conformance, from tests/conformance/report.json.'), badges,
  Object.assign(box('a', 'btn pri', 'Open the full report'), { href: './playground/report/index.html' }));
const testsBtn = el('button', 'tests-button', (b) => {
  b.className = 'cell tests';
  for (const [label, t] of [['L1', sum.l1], ['L2', sum.l2]] as const) b.append(Object.assign(box('span', ''), { textContent: tally(label, t) }));
  b.firstElementChild!.setAttribute('data-ok', String(sum.l1.clean));
  b.lastElementChild!.setAttribute('data-ok', String(!!sum.l2?.clean));
  b.onclick = () => showModal(reportModal);
});

// Get Code: a mount snippet with the active kit, the install line, the share link.
const snippet = el('pre', 'code-snippet', (p) => { p.className = 'snip'; });
const installBtn = el('button', 'copy-install', (b) => {
  b.className = 'btn';
  b.textContent = 'Copy npm i openui-rive';
  b.onclick = () => navigator.clipboard.writeText('npm i openui-rive').then(() => say('Copied', 'ok'), () => say('Copy failed: npm i openui-rive', 'error'));
});
const codeModal = modal('code-modal', 'Get Code', box('p', '', 'Install the package, then mount it on a canvas:'), snippet, box('div', 'mrow', installBtn, copyBtn));
const codeBtn = el('button', 'code-button', (b) => {
  b.className = 'btn';
  b.textContent = 'Get Code';
  b.onclick = () => {
    const name = kitName(theme);
    // the built-in kit (BASE) by name, the others as files: mount() knows only the built-in one
    const kitOpt = name === BASE ? `'${name}'` : `{ riv: '/kits/${name}.riv', metrics: '/kits/${name}.metrics.json' }`;
    snippet.textContent = `import { mount } from 'openui-rive/web';\n\nconst ui = await mount(canvas, { kit: ${kitOpt} });\nawait ui.stream(response.body);`;
    showModal(codeModal);
  };
});

// Scenario: a menu instead of a select; the strong scenes come first (replays.ts order).
let replayName = replays[0]!.name;
const scnLabel = box('b', '', replayName);
const scnBtn = el('button', 'replay-select', (b) => { b.className = 'cell scn'; b.ariaHasPopup = 'menu'; b.ariaExpanded = 'false'; b.append(scnLabel); b.insertAdjacentHTML('beforeend', CHEVRON); });
const scnMenu = el('div', 'replay-menu', (d) => { d.className = 'menu'; d.role = 'menu'; d.hidden = true; });
const scnBox = box('div', 'dd', scnBtn, scnMenu);
const setMenu = (open: boolean) => { scnMenu.hidden = !open; scnBtn.ariaExpanded = String(open); };
scnBtn.onclick = () => setMenu(scnMenu.hidden === true);
addEventListener('pointerdown', (e) => { if (!scnBox.contains(e.target as Node)) setMenu(false); });
addEventListener('keydown', (e) => { if (e.key === 'Escape') setMenu(false); });
const setReplay = (name: string) => {
  replayName = name;
  scnLabel.textContent = scnBtn.dataset.value = name;
  for (const o of scnMenu.children) o.ariaCurrent = String((o as HTMLElement).dataset.name === name);
};
/** A pick in the menu; `setReplay` alone is the program's change. */
const pickReplay = (name: string) => { setReplay(name); setMenu(false); if (name === 'stream-ghosts') ghostsToggle.checked = true; }; // the replay is about ghosts
for (const r of replays) scnMenu.append(el('button', 'replay-option', (b) => { b.role = 'menuitem'; b.dataset.name = r.name; b.textContent = r.name; b.onclick = () => pickReplay(r.name); }));
setReplay(replayName);

// Kit: a radiogroup of every kits/*.riv with a swatch of the kit's page (painted once its tokens are read); a dropped kit joins it.
const kitSeg = el('div', 'theme-select', (d) => { d.className = 'seg'; d.role = 'radiogroup'; d.ariaLabel = 'Rive kit'; });
const kitButton = (name: string) => el('button', `kit-${kitName(name)}`, (b) => {
  const sq = box('i', 'sq');
  b.role = 'radio';
  b.dataset.kit = name;
  b.append(sq, kitName(name));
  b.onmousedown = (e) => e.preventDefault(); // preserve text input focus during a kit swap
  b.onclick = () => void swapTo(name);
});
// A dropped kit's button keeps its file name (`button.riv`); a drop of `blueprint.riv` marks the built-in blueprint.
const markKit = () => { for (const b of kitSeg.children) b.ariaChecked = String(kitName((b as HTMLElement).dataset.kit!) === kitName(theme)); };
kitSeg.append(...Object.keys(rivUrls).map((f) => kitName(f)).sort().map(kitButton)); // Atelier | Blueprint | Hardware

// Telemetry: X-Ray's numbers, shown with X-Ray off too.
const tele = (testid: string, unit?: string) => el('b', testid, (n) => { n.className = 'num'; n.textContent = '—'; if (unit) n.dataset.unit = unit; });
const remountsNum = tele('tele-remounts');
const fpsNum = tele('tele-fps', 'FPS');
const swapNum = tele('tele-swap', 'ms');
const teleOf: Record<string, HTMLElement> = { remounts: remountsNum, fps: fpsNum, swap: swapNum };
const teleCell = box('div', 'cell tele', box('span', 'p', 'Remounts', remountsNum), box('span', 'p', fpsNum), box('span', 'p', 'Hot-Swap', swapNum), box('span', 'p', nodeCount), box('span', 'p', duration));
const settings = el('details', 'settings', (d) => { d.className = 'settings'; });
const toggle = el('summary', 'settings-toggle', (s) => { s.textContent = 'Dev'; });
const xrayBtn = el('button', 'xray-button', (b) => { b.className = 'btn'; b.textContent = 'X-Ray'; b.title = 'Boxes, keys and primitives over the canvas, remounts, hot-swap time, chunks'; b.ariaPressed = 'false'; });
const watchBtn = el('button', 'watch-button', (b) => { b.className = 'btn'; b.textContent = 'Watch local .riv'; b.title = 'Pick a .riv exported from Rive Editor; saving it swaps the kit live'; });
const errBtn = el('button', 'errors-run', (b) => { b.className = 'btn'; b.textContent = 'Run'; });
const errOut = el('pre', 'errors-out', (p) => { p.className = 'snip'; p.hidden = true; });
errBtn.onclick = () => { errOut.hidden = false; errOut.textContent = core?.errors().map((e) => `${e.code}: ${e.message}`).join('\n') || 'no errors'; };
settings.append(toggle, box('div', 'popover', ...(canWatch() ? [watchBtn] : []), field('Speed', speedSel), jitterLabel, field('2D Debug', rendererSel),
  field('Renderer', box('span', 'mute', 'Rive WebGL2 · Yoga 3')), field('errors()', errBtn), errOut));
// The key lives in this field only, for the life of the page: Anthropic only (live.ts). A Pages build with the shared-key
// proxy (deploy.yml: VITE_LLM_PROXY) sends live requests without a key there, a few an hour per visitor.
const PROXY: string | undefined = import.meta.env.VITE_LLM_PROXY || undefined;
const keyPop = el('details', 'key-pop', (d) => { d.className = 'settings keypop'; });
keyPop.append(el('summary', 'key-toggle', (s) => { s.textContent = 'Key'; s.title = 'Bring your own Anthropic key: kept in this tab only, sent only to the provider'; }),
  box('div', 'popover', box('span', 'mute', PROXY
    ? 'Optional. Without a key, live requests use the shared key (a few per hour). Your own Anthropic key is kept in memory for this tab only.'
    : 'Anthropic key for live requests, kept in memory for this tab only.'), keyInput));
const bar = box('header', 'top', brand, scnBox, box('div', 'cell kits', kitSeg),
  box('div', 'cell view', threeUpBtn, xrayBtn), box('div', 'cell fill'), teleCell, testsBtn, box('div', 'cell cta-c', codeBtn));
const sheet = box('div', 'sheet art', stage, riveStage, chartLayer); // keep the chart layer beside the Rive canvas inside the sheet
// Stage panes: artboards on the workbench, each under its label line (single artboard, or three in 3-up).
const stageTag = box('div', 'ptag');
const single = box('div', 'ab', stageTag, sheet);
const panes = box('div', 'panes', single);
/** An artboard's label line: in 3-up the active kit's mark, then the kit file and the scene's size; repainted only on a change. */
const paintTag = (t: HTMLElement, name: string, s: Scene | undefined, on: boolean) => {
  const k = `${name}|${s?.width}|${s?.height}|${on}`;
  if (t.dataset.k === k) return;
  t.dataset.k = k;
  t.replaceChildren(...(on ? [Object.assign(box('i', 'act'), { role: 'img', ariaLabel: 'Active kit' })] : []), box('b', '', `${kitName(name)}.riv`),
    ...(s ? [box('span', '', `${s.width} × ${Math.round(s.height)}`)] : []));
};
const hint = box('p', 'hint', 'Replays feed recorded OpenUI Lang into the real Core, no key needed. Drop a .riv kit, optionally with ' +
  'its .metrics.json, anywhere on the page to swap the theme live. ', box('kbd', '', '`'), ' shows the debug overlay.');
const link = (text: string, href: string) => Object.assign(box('a', '', text), { href }); // relative: the site may sit in a sub-path
const links = box('nav', 'links', link('Gallery', './playground/gallery/index.html'), link('Conformance report', './playground/report/index.html'));
const xray = createXray(() => host, (id, v) => { if (teleOf[id]) teleOf[id].textContent = id === 'swap' ? v.replace(/ ms$/, '') : v; });
xray.slot.append(ghostsLabel);
// The .riv Components shelf: a card shows the view model and the LibrarySpec signature and plays the component's replay.
const componentSpecs = [...COMPONENT_SPECS]; // the replayed demo components, then every dropped .riv: what each new Core and a live request know
const REPLAY_OF: Record<string, string> = { Gauge: 'gauge-forecast', Rating: 'rating-feedback', StatusMascot: 'status-mascot' };
const shelf = createShelf(COMPONENT_SPECS, (spec) => {
  const name = REPLAY_OF[spec.name];
  if (!name) return say(`${spec.name}: no replay yet; its schema and LibrarySpec line are on the shelf`, 'ok'); // a dropped .riv
  setReplay(name);
  play();
}, (files) => void dropComponent(files));
shelf.el.hidden = true;
const table = box('div', 'canvas', panes, xray.panel); // X-Ray's bar under the artboards; the grid on the table with X-Ray on (.xon)
// The inspector (inspector.ts): Code (the run's lines; an edit resets the Core on screen), $state and its log, Spec & .riv.
const mainEl = box('main', 'main');
let runName = replayName; // the Code tab's file name
const insp = createInspector({ main: mainEl, source, errors, extra: [hint], core: () => core, file: () => `${runName}.oui`,
  kit: () => ({ name: kitName(theme), bg: pageOf(kit) }), specs: () => componentSpecs, onEdit: (t) => edit(t) });
insp.el.append(links); // shown under every tab: links to the gallery and conformance report
xray.bindSource(source, source.parentElement!);

// Dock under the canvas: row 1 prompts Claude (Patch | New UI), steps ready patches, and toggles the component shelf;
// row 2 plays, shows the stream as a tape, holds Dev.
type Mode = 'patch' | 'new';
let mode: Mode = 'patch';
const modeLabel = box('span', '', 'Patch');
const modeBtn = el('button', 'mode-button', (b) => { b.className = 'mode'; b.ariaHasPopup = 'menu'; b.ariaExpanded = 'false'; b.append(modeLabel); b.insertAdjacentHTML('beforeend', CHEVRON); });
const modeMenu = el('div', 'mode-menu', (d) => { d.className = 'menu mpop'; d.role = 'menu'; d.hidden = true; });
const setMode = (m: Mode) => {
  mode = m;
  modeLabel.textContent = m === 'patch' ? 'Patch' : 'New UI';
  promptInput.placeholder = m === 'patch' ? 'Ask Claude to patch this UI…' : 'Describe an interface…';
  for (const o of modeMenu.children) o.ariaChecked = String((o as HTMLElement).dataset.mode === m);
};
for (const [m, name, hint2] of [['patch', 'Patch', 'Edit this scene in place with your key; ready patches need none'], ['new', 'New UI', 'Generate a new screen with your key']] as const) {
  modeMenu.append(el('button', `mode-option-${m}`, (b) => { b.role = 'menuitemradio'; b.dataset.mode = m; b.append(box('b', '', name), box('small', '', hint2)); b.onclick = () => { setMode(m); modeMenu.hidden = true; modeBtn.ariaExpanded = 'false'; }; }));
}
modeBtn.onclick = () => { modeMenu.hidden = !modeMenu.hidden; modeBtn.ariaExpanded = String(!modeMenu.hidden); };
addEventListener('pointerdown', (e) => { if (!modeBtn.parentElement!.contains(e.target as Node)) { modeMenu.hidden = true; modeBtn.ariaExpanded = 'false'; } });
setMode('patch');
const patchBtn = el('button', 'patch-button', (b) => { b.className = 'btn pri'; });
const undoBtn = el('button', 'undo-button', (b) => { b.className = 'btn q'; b.textContent = 'Undo'; b.title = 'Back to the program before the last patch'; b.hidden = true; });
const addCount = box('em', '', String(COMPONENT_SPECS.length));
const addBtn = el('button', 'add-component', (b) => { b.className = 'btn'; b.ariaExpanded = 'false'; b.append('+ .riv Component ', addCount); b.onclick = () => { shelf.el.hidden = !shelf.el.hidden; b.ariaExpanded = String(!shelf.el.hidden); }; });
const tape = el('div', 'tape', (d) => { d.className = 'tape'; d.role = 'slider'; d.tabIndex = 0; d.ariaLabel = 'Stream position'; d.ariaValueMin = '0'; });
const chunkCount = el('span', 'chunk-count', (d) => { d.className = 'num'; d.textContent = '0 / 0 chunks'; });
const dock = box('div', 'dock', shelf.el,
  box('div', 'dk1', box('div', 'cell askw', modeBtn, promptInput, keyPop, liveBtn, modeMenu), box('div', 'cell', patchBtn), box('div', 'cell', undoBtn), box('div', 'cell', addBtn)),
  box('div', 'dk2', box('div', 'cell c-play', playBtn), box('div', 'cell c-tape', tape), box('div', 'cell c-cnt', chunkCount), box('div', 'cell c-dev', settings)));
mainEl.append(box('section', 'stage', table, dock), insp.el);
document.body.prepend(backdropLayer, bar, mainEl);
document.body.append(toast, ...modals);

// Rive and the base kit load once; without them (no WebGL2, no wasm) the sandbox stays on the 2D renderer.
const bytes = async (url: string) => new Uint8Array(await (await fetch(url)).arrayBuffer());
/** Kit files by theme name (a dropped kit by its file name), fetched once; a failed fetch is tried again next time. */
const sources = new Map<string, Promise<KitSource>>();
const kitFiles = (name: string) => {
  let s = sources.get(name);
  if (!s) {
    sources.set(name, (s = (async () => ({ riv: await bytes(rivUrls[`../kits/${name}.riv`]!), metrics: await metricsOf[`../kits/${name}.metrics.json`]!(), icons: await iconsOf[`../kits/${name}.icons.json`]?.() }))()));
    s.catch(() => sources.delete(name));
  }
  return s;
};
let kit: LoadedKit | undefined; // the kit the host draws with
let customs: CustomRegistry | undefined; // the demo .riv components (Gauge, Rating) for `Custom` nodes
let theme = BASE; // its name
markKit();
/** The shell's accent follows the kit: its hue and chroma, the shell's own lightness (sandbox.css). */
const setAccent = (tokens: Parameters<typeof accentOf>[0]) => {
  const a = accentOf(tokens, '#000000'); // the loader gives every kit a bg (the base kit's at least): the canvas colour is unused
  document.documentElement.style.cssText += `--key-h:${a.h.toFixed(1)};--key-c:${a.c.toFixed(3)}`;
};
const ready = (async () => {
  const rt = await getRive();
  kit = await loadKit(rt, await kitFiles(BASE));
  setAccent(kit.kit.tokens);
  swatch(BASE, kit);
  customs = await loadComponents(rt);
  return rt;
})().catch((e: unknown) => {
  console.warn('Rive is unavailable, 2D debug only', e);
  return null;
});
/** The swatch of a kit's button: its page colour. */
function swatch(name: string, k: LoadedKit) {
  const b = [...kitSeg.children].find((b) => (b as HTMLElement).dataset.kit === name);
  const sq = b?.querySelector<HTMLElement>('.sq');
  if (sq) sq.style.background = pageOf(k);
}
// The other built-in kits are read once for their swatches, one after another, after the base kit.
void ready.then(async (rt) => {
  for (const name of rt ? Object.keys(rivUrls).map(kitName).filter((n) => n !== BASE) : []) {
    const k = await loadKit(rt!, await kitFiles(BASE), await kitFiles(name)).catch(() => undefined);
    if (k) { swatch(name, k); k.dispose(); }
  }
});

let core: Core | undefined;
let panels: Panel[] = []; // 3-up's artboards
let host: Host | undefined;
xray.set(false);
let scene: Scene | undefined;
let unsub = () => {};
// The tape under the canvas: a cell per chunk; `total` is known for a replay, not for a live answer (cells then grow).
let delivered = 0;
let total = 0;
const paintTape = (rebuild = false) => {
  const n = Math.max(total, delivered);
  if (rebuild || tape.childElementCount !== n) tape.replaceChildren(...Array.from({ length: n }, (_, i) => Object.assign(document.createElement('i'), i < delivered ? { className: 'on' } : {})));
  else if (delivered) tape.children[delivered - 1]!.className = 'on';
  chunkCount.textContent = total ? `${delivered} / ${total} chunks` : `${delivered} chunks`;
  tape.ariaValueMax = String(n);
  tape.ariaValueNow = String(delivered);
  tape.ariaValueText = chunkCount.textContent;
};
const resetTape = (t: number) => { delivered = 0; total = t; paintTape(true); };
// The program on screen as text: set when a stream ends (after a patch, its base merged with it as Core merges it), none
// while one runs. A ready patch needs it as its base; a live patch sends it.
let program: string | undefined;
// Bumped by every run that takes the screen over (a new stream, a ready patch, Undo, an edit, a seek): a live answer
// writes only while its run is the latest.
let liveRun = 0;
// The run on the tape, seekable once all its chunks are known (a replay or ready patch at once, a live answer when it
// ended); none after Undo or an edit (the screen is no longer a point of it). `paused`: a replay stopped by a seek.
let scrub: { chunks: string[]; replay?: Replay; whole: boolean } | undefined;
let paused = false;
const setPaused = (on: boolean) => {
  paused = on;
  playBtn.title = on ? 'Go on from this chunk' : 'Play the scenario again from the start';
};
const undo: string[] = [];
const PATCH_LABEL: Record<string, string> = { 'show-as-line': 'Show as line', 'q4-revenue-weekly': 'Weekly view' };
const readyPatch = () => replays.find((r) => r.base !== undefined && r.base === program);
const refreshDock = () => {
  const r = readyPatch();
  patchBtn.textContent = r ? `Patch: ${PATCH_LABEL[r.name] ?? r.name}` : undo.length ? 'Patched ✓' : 'No ready patch';
  patchBtn.disabled = !r;
  undoBtn.hidden = !undo.length;
};
let streamText = ''; // the run's text as it came: a program, or a patch on `base`
const showCode = () => { const ended = source.dataset.ended === '1'; insp.code(streamText, base, ended, ended ? core?.errors() ?? [] : []); };
/** A new text for the Code tab: empty for a new run, or a whole program (Undo). */
const setText = (text: string) => { streamText = text; delete source.dataset.ended; showCode(); };
const onChunk = (text: string) => {
  delivered++;
  paintTape();
  xray.chunk();
  streamText += text;
  showCode();
};
const onEnd = () => {
  source.dataset.ended = '1';
  program = base === undefined ? streamText : mergeStatements(base, streamText);
  refreshDock();
  errors.replaceChildren(...core!.errors().map((e) => Object.assign(document.createElement('li'), { textContent: `${e.code}: ${e.message}` })));
  showCode();
};
// Live edit in the Code tab: updates the active Core (and 3-up peers) while preserving node keys and $state values.
// Note: resets on each keystroke; add debouncing if large programs cause typing lag.
const edit = (text: string) => {
  if (!core || source.dataset.ended !== '1') return;
  liveRun++;
  scrub = undefined;
  const st = core.state();
  base = undefined;
  streamText = text;
  lazySink(core).reset(text);
  core.restoreState(st);
  onEnd();
};
const player = createPlayer(onChunk, onEnd, { pacing: true });

// Input into Core from the DOM mirror and the Rive host; `core` changes with every replay, so it is read at call time.
const input = {
  dispatch: (e: HostEvent) => {
    if (e.type === 'vmChange') insp.log('vmChange', `${e.key}.${e.prop} = ${JSON.stringify(e.value)}`);
    core?.dispatch(e);
  },
  focusedKey: () => core?.focusedKey() ?? null,
};
// DOM accessibility mirror: overlays whichever canvas is visible, clipped to its box so scrolled nodes add no page height.
const mirrorBox = el('div', 'mirror-box', (d) => { Object.assign(d.style, { position: 'absolute', overflow: 'clip', pointerEvents: 'none' }); });
document.body.append(mirrorBox, xray.layer);
const mirror = createMirror(mirrorBox, input);

const sheetStyle = getComputedStyle(sheet), sheetPad = { top: 0, right: 0, bottom: 0, left: 0 }; // read every frame
const followScroll = () => {
  const shown = host ? riveStage : stage;
  const { width, height } = shown.style;
  // Every frame: the layout can move the stage (the bar wraps, the window is resized, the table scrolls). The overlays
  // are absolute with no positioned ancestor: page coordinates of the stage's box.
  const box = shown.getBoundingClientRect(), x = box.left + scrollX, y = box.top + scrollY;
  Object.assign(mirrorBox.style, { left: `${x}px`, top: `${y}px`, width, height });
  xray.place({ left: `${x}px`, top: `${y}px`, width, height });
  xray.layer.style.display = panels.length ? 'none' : ''; // 3-up: each artboard has its own boxes
  for (const p of panels) p.xin.style.transform = `translateY(${-p.host.stats().scrollY}px)`;
  mirror.setScroll(host?.stats().scrollY ?? 0);
  sheetPad.top = parseFloat(sheetStyle.paddingTop);
  sheetPad.right = parseFloat(sheetStyle.paddingRight);
  sheetPad.bottom = parseFloat(sheetStyle.paddingBottom);
  sheetPad.left = parseFloat(sheetStyle.paddingLeft);
  for (const l of [chartLayer, backdropLayer]) {
    l.hidden = !host || panels.length > 0;
    const m = l === backdropLayer ? sheetPad : undefined;
    Object.assign(l.style, { left: `${x - (m?.left ?? 0)}px`, top: `${y - (m?.top ?? 0)}px` });
  }
  requestAnimationFrame(followScroll);
};
followScroll();

const overlay = createOverlay();
// The 2D debug view: drawScene on a canvas sized to the scene, over the theme's background.
function draw2d(s: Scene) {
  const dpr = window.devicePixelRatio || 1;
  stage.width = s.width * dpr;
  stage.height = s.height * dpr;
  Object.assign(stage.style, { width: `${s.width}px`, height: `${s.height}px`, background: pageOf(kit) });
  sheet.style.background = pageOf(kit);
  const ctx = stage.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawScene(ctx, s, drawChart);
}
const draw = () => {
  if (!core) return;
  scene = core.layout(sceneWidth());
  overlay.scene(scene);
  mirror.setScene(scene);
  nodeCount.textContent = String(scene.nodes.length);
  paintTag(stageTag, theme, scene, false);
  if (host) host.setScene(scene);
  else draw2d(scene);
  xray.scene(scene);
  for (const n of scene.nodes) { // a Button's @Run(Mutation) status, for the $state log
    const m = n.props.mutationStatus;
    if (m !== undefined && mutations.get(n.key) !== m) { if (mutations.has(n.key) || m !== 'idle') insp.log('Mutation', `${n.key}: ${String(m)}`); mutations.set(n.key, m); }
  }
  insp.refresh();
};
const mutations = new Map<string, unknown>();

// A narrow window or a resized inspector: the scene is laid out again at the table's width.
let tableWidth = 0;
new ResizeObserver(() => { if (table.clientWidth !== tableWidth) { tableWidth = table.clientWidth; draw(); panels.forEach(drawPanel); } }).observe(table);

/** What lies under an artboard down to the window's bottom: the table's 12 px, X-Ray's bar (28 px a line, 0 hidden), the 1 px seam and the dock (sandbox.css). */
const below = () => 13 + xray.panel.offsetHeight + dock.offsetHeight;

// Every call waits for Rive, so calls finish in order and the last one matches the select.
async function setRenderer() {
  const rt = await ready;
  host?.destroy();
  host = undefined;
  if (rt && kit && rendererSel.value === 'rive') {
    // The canvas is at most the window below the bar: a taller scene scrolls inside it (wheel, touch), not the page.
    const height = () => Math.max(200, innerHeight - riveStage.offsetTop - below());
    try { host = createHost(riveStage, { rive: rt, kit, custom: customs, core: input, height, mirrorScope: mirrorBox, chartLayer, backdropLayer, backdropMargin: () => sheetPad }); } catch (e) { // no WebGL2
      console.warn('Rive host failed, 2D debug only', e);
      rendererSel.value = '2d';
    }
  }
  xray.rebase();
  riveStage.hidden = !host;
  stage.hidden = !!host;
  draw();
}

/** A new run: a fresh Core wired to the page; the previous run's nodes leave, its source and errors are cleared. */
function start(): Core {
  liveRun++;
  scrub = undefined;
  setPaused(false);
  unsub();
  core = createCore({ ghosts: ghostsToggle.checked, customComponents: componentSpecs });
  const c = core;
  void ready.then(() => kit && c.setKit(kit.kit)); // text measure of the kit; before the first chunk once Rive is up
  // A new stream: keys of the old one leave (play `exit`), none is reused for a node of the new one.
  if (scene) { host?.setScene({ ...scene, nodes: [] }); mirror.setScene({ ...scene, nodes: [] }); }
  c.onHostAction((a) => { console.info('host action', a); insp.log(`@${a.action}`, a.args.map((x) => JSON.stringify(x)).join(', ')); });
  // Core's onChange is synchronous: coalesce into one layout per frame.
  let queued = false;
  overlay.reset();
  xray.reset();
  unsub = c.onChange(() => {
    overlay.chunk();
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; draw(); });
  });
  errors.replaceChildren();
  mutations.clear();
  setText('');
  program = undefined;
  undo.length = 0;
  resetTape(0);
  refreshDock();
  if (panels.length) wirePanels();
  return c;
}

// 3-up comparison: three canvases, each with its own Core, kit and layout (its font, Tokens.space), driven by one
// stream and one $state. The main Core stays in the sync group, so leaving 3-up keeps $state, and the stream goes on.
const PANEL_KITS = ['atelier', 'blueprint', 'hardware'];
const PANEL_PAD = 16; // .three .art padding (sandbox.css)
/** Three artboards share the table (.canvas 2 × 12 px, two 12 px gaps); below 300 px each the table scrolls sideways. */
const panelWidth = () => Math.max(300, Math.min(440, Math.floor((table.clientWidth - 48) / 3 - 2 * PANEL_PAD)));
interface Panel { name: string; canvas: HTMLCanvasElement; box: HTMLElement; tag: HTMLElement; xr: HTMLElement; xin: HTMLElement; scene?: Scene; kit: LoadedKit; core: Core; host: Host; off: () => void }
/** The active kit's artboard: accent ring and active indicator mark in its label. */
const markPanel = (p: Panel) => { const on = kitName(theme) === p.name; p.box.classList.toggle('on', on); paintTag(p.tag, p.name, p.scene, on); };
let base: string | undefined; // the run's patch base, if it is a patch replay (catch-up for panels opened mid-run)
let unsync = () => {};
const sink = (c: Core): Sink => tee([c, ...panels.map((p) => p.core)]);
const drawPanel = (p: Panel) => {
  if (!panels.includes(p)) return; // a queued frame can outlive closeThreeUp
  p.scene = p.core.layout(panelWidth());
  p.host.setScene(p.scene);
  markPanel(p);
  // Note: 3-up X-Ray boxes are display-only; two-way code hover highlighting stays on the single artboard.
  p.xr.hidden = !xray.on;
  if (xray.on) p.xin.replaceChildren(...p.scene.nodes.map((n) => xbox(n, false)));
};
/** Fresh Cores for the open panels, on the stream so far and the main Core's $state, all in one sync group. */
function wirePanels() {
  unsync();
  const ended = source.dataset.ended === '1';
  for (const p of panels) {
    p.off();
    p.core = createCore({ ghosts: ghostsToggle.checked, customComponents: componentSpecs });
    p.core.setKit(p.kit.kit);
    let queued = false;
    p.off = p.core.onChange(() => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; drawPanel(p); }); } });
    if (base !== undefined) { p.core.reset(base); p.core.applyPatch(streamText, ended); } else { p.core.push(streamText); if (ended) p.core.end(); }
    p.core.restoreState(core!.state());
  }
  unsync = syncState([core!, ...panels.map((p) => p.core)]);
}
let opening = false; // a second click while kits load must not open six panels
async function openThreeUp() {
  if (opening) return;
  opening = true;
  try { await openPanels(); } finally { opening = false; }
}
async function openPanels() {
  const rt = await ready;
  if (!rt || !core || panels.length) return say('3-up needs Rive (WebGL2)', 'error');
  try {
    const b = await kitFiles(BASE);
    for (const name of PANEL_KITS) {
      const k = await loadKit(rt, b, name === BASE ? undefined : await kitFiles(name));
      let ab: HTMLElement | undefined;
      try {
      // .ab: the label line (a click makes its kit the active one) over the artboard; the canvas, its Chart layer and X-Ray boxes share one box
      const tag = el('button', `threeup-tag-${name}`, (b) => { b.className = 'ptag'; b.title = `Make ${name} the active kit`; b.onclick = () => void swapTo(name); });
      const canvas = el('canvas', `threeup-canvas-${name}`);
      const charts = box('canvas', 'chart');
      const xin = box('div', 'xray-inner');
      const xr = box('div', 'xr', xin);
      const art = box('div', 'art', box('div', 'cv', canvas, charts, xr));
      art.style.background = pageOf(k);
      ab = el('div', `threeup-${name}`, (d) => { d.className = 'ab'; d.dataset.kit = name; d.append(tag, art); });
      panes.append(ab);
      const top = () => canvas.getBoundingClientRect().top + scrollY; // the .cv box is its offsetParent
      const host = createHost(canvas, { rive: rt, kit: k, custom: customs, core: { dispatch: (e) => p.core.dispatch(e), focusedKey: () => p.core.focusedKey() }, height: () => Math.max(200, innerHeight - top() - below() - PANEL_PAD), mirrorScope: ab, chartLayer: charts });
      const p: Panel = { name, canvas, box: ab, tag, xr, xin, kit: k, core: createCore(), host, off: () => {} }; // wirePanels gives it its run
      panels.push(p);
      } catch (e) { ab?.remove(); k.dispose(); throw e; }
    }
  } catch (e) { closeThreeUp(); return say(`3-up: ${e instanceof Error ? e.message : String(e)}`, 'error'); }
  single.hidden = true;
  table.classList.add('three');
  if (!insp.collapsed) { insp.collapse(true); autoCol = true; } // the three artboards take the inspector's room
  wirePanels();
  panels.forEach(drawPanel);
}
let autoCol = false; // 3-up folded the inspector: leaving it opens the inspector again
function closeThreeUp() {
  unsync();
  for (const p of panels) { p.off(); p.host.destroy(); p.kit.dispose(); p.box.remove(); }
  panels = [];
  single.hidden = false;
  table.classList.remove('three');
  if (autoCol) insp.collapse(false);
  autoCol = false;
}
threeUpBtn.onclick = async () => {
  if (panels.length) closeThreeUp(); else await openThreeUp();
  threeUpBtn.ariaPressed = String(panels.length > 0);
  draw();
};

const lazySink = (c: Core): Sink => ({
  push: (t) => sink(c).push(t),
  end: () => sink(c).end(),
  reset: (t) => sink(c).reset(t),
  applyPatch: (t, last) => sink(c).applyPatch(t, last),
});

function play() {
  const r = replays.find((x) => x.name === replayName)!;
  base = r.base;
  runName = r.name;
  const speed = Number(speedSel.value);
  const c = start();
  scrub = { chunks: r.chunks.map((x) => x.text), replay: r, whole: true };
  duration.textContent = String(replayDuration(r, speed));
  duration.dataset.unit = 'ms';
  resetTape(r.chunks.length);
  player.play(lazySink(c), r, speed, jitter.checked); // panels may open or close mid-run: read them per call
}

// Seek (the tape): the run at chunk `k` in the same Core, reset to the text so far (a patch: its base, then the patch so
// far), so nodes keep their keys and nothing remounts. A replay pauses there; Play goes on from it.
function seek(k: number) {
  if (!core || !scrub?.whole) return;
  const n = scrub.chunks.length;
  k = Math.max(0, Math.min(n, k));
  player.stop();
  liveRun++;
  const text = scrub.chunks.slice(0, k).join('');
  const to = sink(core);
  if (base === undefined) to.reset(text);
  else {
    to.reset(base);
    if (k) to.applyPatch(text, k === n);
  }
  streamText = text;
  delivered = k;
  paintTape(true);
  setPaused(scrub.replay !== undefined && k < n);
  if (k === n) return onEnd();
  program = undefined;
  delete source.dataset.ended;
  errors.replaceChildren();
  refreshDock();
  showCode();
}
const resume = () => {
  setPaused(false);
  liveRun++;
  player.play({ ...lazySink(core!), reset: () => {} }, scrub!.replay!, Number(speedSel.value), jitter.checked, delivered);
};
/** The chunk under the pointer: a cell means «delivered up to and including it»; left of the first cell is chunk 0. */
const chunkAt = (x: number) => {
  const r = tape.getBoundingClientRect(), pad = parseFloat(getComputedStyle(tape).paddingLeft);
  return Math.max(0, Math.min(tape.childElementCount, Math.floor(((x - r.left - pad) / (r.width - 2 * pad)) * tape.childElementCount) + 1));
};
tape.onpointerdown = (e) => {
  if (!scrub?.whole) return;
  tape.setPointerCapture(e.pointerId);
  seek(chunkAt(e.clientX));
};
tape.onpointermove = (e) => { if (tape.hasPointerCapture(e.pointerId) && chunkAt(e.clientX) !== delivered) seek(chunkAt(e.clientX)); };
tape.onkeydown = (e) => {
  const to = { ArrowLeft: delivered - 1, ArrowDown: delivered - 1, ArrowRight: delivered + 1, ArrowUp: delivered + 1, Home: 0, End: tape.childElementCount }[e.key];
  if (to === undefined || !scrub?.whole) return;
  e.preventDefault();
  seek(to);
};

// Ready patch: the recorded patch goes into the Core on screen (no new Core, no remount); Undo resets it to the program before.
function patch() {
  const r = readyPatch();
  if (!r || !core || program === undefined) return;
  liveRun++;
  scrub = { chunks: r.chunks.map((x) => x.text), replay: r, whole: true };
  setPaused(false);
  undo.push(program);
  program = undefined;
  base = r.base;
  runName = r.name;
  errors.replaceChildren();
  setText('');
  insp.log('Patch', PATCH_LABEL[r.name] ?? r.name);
  resetTape(r.chunks.length);
  refreshDock();
  const speed = Number(speedSel.value);
  duration.textContent = String(replayDuration(r, speed));
  duration.dataset.unit = 'ms';
  const to = lazySink(core);
  player.play({ ...to, reset: () => {} }, r, speed, jitter.checked); // Core already holds the base
}
undoBtn.onclick = () => {
  const prev = undo.pop();
  if (prev === undefined || !core) return;
  liveRun++;
  scrub = undefined;
  setPaused(false);
  player.stop();
  base = undefined;
  lazySink(core).reset(prev);
  setText(prev);
  onEnd();
  insp.log('Undo', 'back to the program before the patch');
};
patchBtn.onclick = patch;

// Copy link: scenario, kit and `$state` in the hash. A dropped kit is not in the link (its file is not reachable).
const shared = parseShare(location.hash);
copyBtn.onclick = () => {
  const url = new URL(location.href);
  url.hash = shareHash({ scenario: replayName, kit: theme, state: core?.state() ?? {} });
  navigator.clipboard.writeText(url.href).then(() => say('Link copied', 'ok'), () => say(`Copy failed: ${url.href}`, 'error'));
};

// Live generation: text deltas from the provider feed into Core just like replay chunks. New UI streams a fresh
// program into a new Core; Patch sends the current program with the prompt and applies changed statements to the same
// Core (Undo restores the previous version). Starting another run supersedes this stream. Since the first token can
// take seconds, the bar shows status while waiting, and a patch leaves the existing scene intact until it arrives.
// Note: superseded requests are dropped on their next chunk rather than aborted via an AbortSignal in LlmProvider.stream.
async function live() {
  const key = keyInput.value.trim();
  const prompt = promptInput.value.trim();
  if (!prompt || (!key && !PROXY)) return say(PROXY ? 'Live: enter a request' : 'Live: enter a request and your API key', 'error');
  const on = mode === 'patch' ? program : undefined; // the program the answer patches
  if (mode === 'patch' && on === undefined) return say('Patch: wait until the scene on screen has streamed to its end', 'error');
  player.stop();
  if (on === undefined) { base = undefined; runName = 'live'; }
  const c = on === undefined ? start() : core!;
  const run = ++liveRun;
  const taped = { chunks: [] as string[], whole: false };
  if (on === undefined) scrub = taped;
  delete duration.dataset.unit;
  duration.textContent = 'waiting for the model…';
  let chunks = 0;
  const pacer = createPacer((t) => { // network chunks are the jittery ones
    if (liveRun !== run) return;
    if (on === undefined) sink(c).push(t); else sink(c).applyPatch(t, false);
    taped.chunks.push(t);
    onChunk(t);
  });
  try {
    const { liveStream } = await import('./live');
    if (liveRun !== run) return; // taken over while the module loaded: no request goes out
    for await (const chunk of liveStream(key ? { key } : { proxy: PROXY! }, prompt, c.registerCustomComponents(componentSpecs), on)) {
      if (liveRun !== run) return;
      if (!chunks++) {
        duration.textContent = 'live';
        if (on !== undefined) { // the patch takes the screen at its first chunk
          scrub = taped;
          setPaused(false);
          undo.push(on);
          program = undefined;
          base = on;
          runName = 'live';
          errors.replaceChildren();
          setText('');
          insp.log('Patch', prompt);
          resetTape(0);
          refreshDock();
        }
      }
      pacer.write(chunk);
    }
    if (liveRun === run && !chunks) say('Live: the model returned nothing', 'error');
  } catch (e) {
    if (liveRun === run) say(`Live: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300), 'error');
  }
  if (liveRun !== run) return pacer.clear(); // superseded: drop undelivered chunks
  duration.textContent = '';
  if (on !== undefined && !chunks) return; // nothing came: the screen and the dock stay as they were
  pacer.flush(); // stream aborted with an error: keep what already arrived on screen
  if (on === undefined) sink(c).end(); else sink(c).applyPatch('', true);
  taped.whole = true;
  onEnd();
}

let toastTimer = 0;
function say(text: string, kind: 'ok' | 'error') {
  Object.assign(toast, { textContent: text, hidden: false });
  toast.dataset.kind = kind;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { toast.hidden = true; }, 6000);
}

// Hot-swap: load the kit over the base, recreate every instance from it, re-layout using its font metrics,
// then dispose the old one. Swaps run sequentially; a failed swap keeps the active kit and reports the error.
let swaps = Promise.resolve();
const swapTo = (name: string, dropped?: Promise<KitSource>) => (swaps = swaps.then(() => swap(name, dropped)));
async function swap(name: string, dropped?: Promise<KitSource>) {
  const rt = await ready;
  if (!rt || !kit) { theme = name; markKit(); return draw(); } // no Rive: the 2D renderer's light or dark
  try {
    const base = await kitFiles(BASE);
    const active = name === BASE ? undefined : await (dropped ?? kitFiles(name));
    let next: LoadedKit | undefined;
    const { ms } = await overlay.swap(async () => {
      next = await loadKit(rt, base, active);
      const old = kit!;
      kit = next;
      theme = name;
      setAccent(next.kit.tokens);
      sheet.style.background = pageOf(next);
      xray.swapping();
      host?.setKit(next); // after this no instance refers to the old kit's files
      core?.setKit(next.kit); // new measure and tokens: a new layout, the rects spring to it
      draw();
      old.dispose();
    });
    xray.swapped(ms);
    if (dropped) {
      sources.set(name, dropped);
      if (!kitSeg.querySelector(`[data-testid="kit-${kitName(name)}"]`)) kitSeg.append(kitButton(name));
    }
    swatch(name, next!);
    say(swapNote(name, BASE, next!.artboards[active ? 'active' : 'base'], ms), 'ok');
  } catch (e) {
    say(`${name}: not loaded (${e instanceof Error ? e.message : String(e)}); ${theme} stays`, 'error');
  }
  markKit();
  panels.forEach(markPanel);
}

// Drag-and-drop on the whole window: a .riv asks what it is: a kit (optionally with its .metrics.json, else the base kit
// measures text) or an OpenUI component. A choice takes the pending drop once; with none pending it does nothing.
let dropped: File[] = [];
const dropKit = (files: File[]) => {
  const riv = pick(files, '.riv')!;
  const json = pick(files, '.metrics.json');
  void swapTo(riv.name, (async () => {
    const src: KitSource = { riv: new Uint8Array(await riv.arrayBuffer()) };
    if (!json) return src;
    src.metrics = JSON.parse(await json.text()) as KitMetrics;
    const { w, h } = createMeasure(src.metrics)('body', 'Hg', 100); // Core measures with it on every layout
    if (!Number.isFinite(w + h)) throw new Error(`${json.name} does not measure text`);
    return src;
  })());
};
const dropChoice = (testid: string, title: string, note: string, run: (files: File[]) => void) =>
  el('button', testid, (b) => { b.className = 'btn dopt'; b.append(box('b', '', title), box('span', 'mute', note)); b.onclick = () => { dropModal.hidden = true; const files = dropped; dropped = []; if (files.length) run(files); }; });
const dropModal = modal('drop-modal', 'A .riv file', box('div', 'mrow',
  dropChoice('drop-as-kit', 'Apply as Kit / Override', 'Swap the design kit live; missing artboards come from the base kit', dropKit),
  dropChoice('drop-as-component', 'Add as OpenUI Component', 'Its view model becomes a component Claude can use', (f) => void dropComponent(f))));
document.body.append(dropModal); // made after the other modals were appended (line with `...modals`)
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => {
  e.preventDefault();
  const files = [...(e.dataTransfer?.files ?? [])];
  if (!pick(files, '.riv')) return say(`${files.map((f) => f.name).join(', ') || 'nothing'}: drop a .riv kit (and its .metrics.json)`, 'error');
  dropped = files;
  showModal(dropModal, false);
});

// Watch .riv: every save of the picked local file swaps the kit live while Core and the host keep $state, text and scroll.
let stopWatch = () => {};
watchBtn.onclick = () => void pickAndWatch((riv, name) => void swapTo(name, Promise.resolve({ riv }))).then(({ name, stop }) => {
  stopWatch();
  stopWatch = stop;
  watchBtn.textContent = `Watching ${name}`;
  say(`watching ${name}; using base metrics (drop its .metrics.json for a custom font)`, 'ok');
}, () => {}); // a cancelled picker is not an error

// A .riv dropped on the shelf's zone is a component, not a kit: its view model becomes a spec for Core and the host.
// Its .metrics.json is not read: Custom keeps its aspectRatio, text is measured by the kit.
async function dropComponent(files: File[]) {
  const riv = pick(files, '.riv');
  if (!riv) return say(`${files.map((f) => f.name).join(', ') || 'nothing'}: drop a .riv component`, 'error');
  const rt = await ready;
  if (!rt || !customs) return say(`${riv.name}: Rive is unavailable`, 'error');
  try {
    const specs = customs.add(await rt.load(new Uint8Array(await riv.arrayBuffer())));
    for (const s of specs) {
      const i = componentSpecs.findIndex((c) => c.name === s.name);
      if (i < 0) componentSpecs.push(s); else componentSpecs[i] = s;
      shelf.add(s);
    }
    addCount.textContent = String(shelf.el.querySelectorAll('.card').length);
    core?.registerCustomComponents(specs); // the run on screen knows them too
    say(dropToast(specs, !!pick(files, '.metrics.json')), 'ok');
  } catch (e) {
    say(`${riv.name}: not a component (${e instanceof Error ? e.message : String(e)})`, 'error');
  }
}

// `npm run dev` (vite.config.ts kitReload): a saved kits/<name>.riv swaps that kit; its metrics stay. Absent in the build.
import.meta.hot?.on('openui:kit', ({ name }: { name: string }) => {
  const url = rivUrls[`../kits/${name}.riv`];
  if (!url) return;
  const old = kitFiles(name); // for its metrics
  sources.set(name, (async () => ({ riv: await bytes(`${url}${url.includes('?') ? '&' : '?'}t=${Date.now()}`), metrics: (await old).metrics }))()); // swap() reads the fresh bytes, also for the base kit
  void swapTo(name);
});

playBtn.onclick = () => (paused ? resume() : play());
liveBtn.onclick = () => void live();
promptInput.onkeydown = keyInput.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) void live(); };
xrayBtn.onclick = () => { xray.set(!xray.on); xrayBtn.ariaPressed = String(xray.on); table.classList.toggle('xon', xray.on); panels.forEach(drawPanel); };
rendererSel.onchange = () => void setRenderer();
// A shared link: scenario and kit from the hash, values go into the new Core before the first chunk (Core.restoreState).
if (shared.scenario && replays.some((r) => r.name === shared.scenario)) setReplay(shared.scenario);
const startKit = new URLSearchParams(location.search).get('kit') ?? shared.kit; // `?kit=<name>` (kit-compare) or the shared link's
if (startKit && rivUrls[`../kits/${startKit}.riv`] && startKit !== BASE) void swapTo(startKit);
play();
core?.restoreState(shared.state);
// E2E hook: resolves once the first renderer is set up; `kit` is the active kit and `swapped` awaits the last swap.
window.sandbox = setRenderer().then(() => ({ host: () => host, core: () => core, panels: () => panels.map((p) => ({ name: p.name, host: p.host, core: p.core, width: p.scene?.width ?? panelWidth() })), get kit() { return kit; }, swapped: () => swaps }));

declare global {
  interface Window { sandbox: Promise<{ host(): Host | undefined; core(): Core | undefined; panels(): { name: string; host: Host; core: Core; width: number }[]; kit: LoadedKit | undefined; swapped(): Promise<void> }> }
}
