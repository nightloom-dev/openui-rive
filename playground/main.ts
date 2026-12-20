// Sandbox (SPEC §7.3): plain HTML around the stage. Replays feed OpenUI Lang into the real Core, no key needed;
// the Rive host (src/modules/web) draws the scene with a kit from loadKit and takes pointer and text input into Core;
// the 2D debug renderer is a draw-only toggle. The kit segment and a .riv dropped on the page swap the kit live (U9).
import { accentOf } from './accent';
import { parseShare, shareHash } from './share';
import { KIT_PRIMITIVES, type Core, type HostEvent, type Scene } from '../src/contracts';
import { createCore } from '../src/index';
import { COMPONENT_SPECS, SHELF_SPECS, loadComponents } from './components';
import { createShelf, dropToast, pick } from './shelf';
import { createHost, drawChart, createPacer, createMeasure, createMirror, loadKit, type CustomRegistry, type Host, type KitIcons, type KitMetrics, type KitSource, type LoadedKit } from '../src/modules/web';
import { createPlayer, replayDuration, SPEEDS } from './player';
import { getRive } from './probe/rive.ts';
import { replays } from './replays';
import { drawScene } from '../src/modules/debug';
import { createOverlay } from './overlay';
import { syncState, tee, type Sink } from './threeup';
import { createXray } from './xray';
import report from '../tests/conformance/report.json';
import { benchBadges, summarize, tally, type BenchFacts, type Report } from './report/summary';
import { canWatch, pickAndWatch } from './watch';
import './sandbox.css';

// Themes (SPEC §6.4): kits/<theme>.riv over the Blueprint base, fetched on first pick; their canvas background.
// ponytail: background by a table: loadKit does not read Tokens.bg yet (only chart1…6), so no kit carries it; read it there, then drop the table.
const BG: Record<string, string> = { atelier: '#f3f0e9', editorial: '#ffffff', arcade: '#000000', blueprint: '#0b2f55', hardware: '#0e0f10', hud: '#0a2a33' }; // the backdrop: paper in kits/kitgen/themes.ts, Atelier's backdrop token (its paper is the card)
const BASE = 'blueprint';
const kitName = (file: string) => file.replace(/^.*\//, '').replace(/\.riv$/, '');
const bg = (name: string) => BG[kitName(name)] ?? BG[BASE]!; // a dropped hud.riv sits on hud's
const rivUrls = import.meta.glob<string>('../kits/*.riv', { query: '?url', import: 'default', eager: true });
const metricsOf = import.meta.glob<KitMetrics>('../kits/*.metrics.json', { import: 'default' });
const iconsOf = import.meta.glob<KitIcons>('../kits/*.icons.json', { import: 'default' });

// CSS px, independent of the canvas backing store (which is scaled by devicePixelRatio).
const SCENE_WIDTH = 720;
const SHELL_PADDING = 88; // .canvas 2 × 20 px + .sheet 2 × 24 px (sandbox.css)
const sceneWidth = () => Math.min(SCENE_WIDTH, table.clientWidth - SHELL_PADDING);
const stage = document.querySelector<HTMLCanvasElement>('canvas#stage')!; // 2D debug

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, testid: string, init?: (e: HTMLElementTagNameMap[K]) => void) => {
  const e = document.createElement(tag);
  e.dataset.testid = testid;
  init?.(e);
  return e;
};
const CHEVRON = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
const select = (testid: string, options: string[], value?: string) =>
  el('select', testid, (s) => {
    for (const o of options) s.append(new Option(o, o));
    if (value) s.value = value;
  });

const riveStage = el('canvas', 'rive-stage', (c) => { c.hidden = true; });
// ADR-0019: Chart is drawn on a 2D canvas laid over the Rive canvas (same box).
const chartLayer = el('canvas', 'chart-layer', (c) => { Object.assign(c.style, { position: 'absolute', pointerEvents: 'none' }); });
document.body.append(chartLayer);
const rendererSel = select('renderer-select', ['rive', '2d']);
const speedSel = select('speed-select', SPEEDS.map(String), '1');
// Diagnostic (X-Ray): ghosts for unresolved references; off by default, `?ghosts=1` turns it on at load.
const ghostsToggle = el('input', 'ghosts-toggle', (i) => { i.type = 'checkbox'; i.checked = new URLSearchParams(location.search).get('ghosts') === '1'; });
const jitter = el('input', 'jitter-toggle', (i) => { i.type = 'checkbox'; });
const playBtn = el('button', 'play-button', (b) => { b.className = 'btn pri'; b.textContent = 'Play'; });
const threeUpBtn = el('button', 'threeup-button', (b) => { b.className = 'btn'; b.textContent = '3-up'; b.ariaPressed = 'false'; });
const copyBtn = el('button', 'copy-link', (b) => { b.className = 'btn'; b.textContent = 'Copy share link'; });
const duration = el('span', 'duration'); // a replay's length in ms, or what a live request waits for
const nodeCount = el('span', 'node-count', (s) => { s.dataset.unit = 'nodes'; });
// Live mode (AC-21): a request and the user's own key. The key lives in this field only, for the life of the page.
const promptInput = el('input', 'prompt-input', (i) => { i.type = 'text'; i.placeholder = 'Describe an interface'; i.ariaLabel = 'Request'; i.size = 48; });
const keyInput = el('input', 'key-input', (i) => { i.type = 'password'; i.placeholder = 'Your Anthropic API key (kept in this tab only)'; i.ariaLabel = 'API key'; i.autocomplete = 'off'; i.size = 36; });
const liveBtn = el('button', 'live-button', (b) => { b.textContent = 'Send'; });
const source = el('pre', 'source', (p) => { p.className = 'source'; });
const errors = el('ul', 'errors', (u) => { u.className = 'errors'; });
const toast = el('div', 'toast', (d) => { d.hidden = true; d.className = 'toast'; });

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
  l.className = 'field';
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
const showModal = (m: HTMLElement) => { m.hidden = false; m.querySelector('button')!.focus(); };
addEventListener('keydown', (e) => { if (e.key === 'Escape') for (const m of modals) m.hidden = true; });

// Facts (UPGRADE_PLAN 4.6.1): the numbers come from the conformance report; the button shows them and opens the report modal.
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

// Kit: a radiogroup of every kits/*.riv with a swatch of the kit's background; a dropped kit joins it.
const kitSeg = el('div', 'theme-select', (d) => { d.className = 'seg'; d.role = 'radiogroup'; d.ariaLabel = 'Rive kit'; });
const kitButton = (name: string) => el('button', `kit-${kitName(name)}`, (b) => {
  const sq = box('i', 'sq');
  sq.style.background = bg(name);
  b.role = 'radio';
  b.dataset.kit = name;
  b.append(sq, kitName(name));
  b.onmousedown = (e) => e.preventDefault(); // a swap keeps the focus (AC-13)
  b.onclick = () => void swapTo(name);
});
// A dropped kit's button keeps its file name (`button.riv`); a drop of `blueprint.riv` marks the built-in blueprint.
const markKit = () => { for (const b of kitSeg.children) b.ariaChecked = String(kitName((b as HTMLElement).dataset.kit!) === kitName(theme)); };
kitSeg.append(...Object.keys(rivUrls).map((f) => kitName(f)).sort((a, b) => Number(b === BASE) - Number(a === BASE) || a.localeCompare(b)).map(kitButton));

// Telemetry: X-Ray's numbers, shown with X-Ray off too.
const tele = (testid: string, unit?: string) => el('b', testid, (n) => { n.className = 'num'; n.textContent = '—'; if (unit) n.dataset.unit = unit; });
const remountsNum = tele('tele-remounts');
const fpsNum = tele('tele-fps', 'FPS');
const swapNum = tele('tele-swap', 'ms');
const teleOf: Record<string, HTMLElement> = { remounts: remountsNum, fps: fpsNum, swap: swapNum };
const teleCell = box('div', 'cell tele', box('span', 'p', 'Remounts', remountsNum), box('span', 'p', fpsNum), box('span', 'p', 'Hot-Swap', swapNum), box('span', 'p', nodeCount), box('span', 'p', duration));
const settings = el('details', 'settings', (d) => { d.className = 'settings'; });
const toggle = el('summary', 'settings-toggle', (s) => { s.textContent = 'Settings'; });
settings.append(toggle, box('div', 'popover', field('Speed', speedSel), field('2D Debug', rendererSel), jitterLabel, field('Live BYOK key', keyInput)));
const xrayBtn = el('button', 'xray-button', (b) => { b.className = 'btn'; b.textContent = 'X-Ray'; b.title = 'Boxes, keys and primitives over the canvas, remounts, hot-swap time, chunks'; b.ariaPressed = 'false'; });
const watchBtn = el('button', 'watch-button', (b) => { b.className = 'btn'; b.textContent = 'Watch .riv'; b.title = 'Pick a .riv exported from Rive Editor; saving it swaps the kit live'; });
const bar = box('header', 'top', brand, scnBox, box('div', 'cell kits', kitSeg),
  box('div', 'cell view', threeUpBtn, xrayBtn, ...(canWatch() ? [watchBtn] : []), playBtn),
  box('div', 'cell fill'), box('div', 'cell', settings), teleCell, testsBtn, box('div', 'cell cta-c', codeBtn));
const sheet = box('div', 'sheet', stage, riveStage);
const panelsBox = el('div', 'threeup', (d) => { d.className = 'threeup'; d.hidden = true; });
const hint = box('p', 'hint', 'Replays feed recorded OpenUI Lang into the real Core, no key needed. Drop a .riv kit, optionally with ' +
  'its .metrics.json, anywhere on the page to swap the theme live. ', box('kbd', '', '`'), ' shows the debug overlay.');
const liveBar = el('div', 'live-bar', (d) => { d.className = 'live'; d.append(promptInput, liveBtn); });
const link = (text: string, href: string) => Object.assign(box('a', '', text), { href }); // relative: the site may sit in a sub-path
const links = box('nav', 'links', link('Gallery', './playground/gallery/index.html'), link('Conformance report', './playground/report/index.html'));
const xray = createXray(() => host, (id, v) => { if (teleOf[id]) teleOf[id].textContent = id === 'swap' ? v.replace(/ ms$/, '') : v; });
xray.slot.append(ghostsLabel);
xray.bindSource(source);
// The .riv Components shelf: a card shows the view model and the LibrarySpec signature and plays the component's replay.
const componentSpecs = [...COMPONENT_SPECS]; // the replayed demo components, then every dropped .riv: what each new Core and a live request know
const REPLAY_OF: Record<string, string> = { Gauge: 'gauge-forecast', Rating: 'rating-feedback' };
const shelf = createShelf(SHELF_SPECS, (spec) => {
  const name = REPLAY_OF[spec.name];
  if (!name) return say(`${spec.name}: no replay yet; its schema and LibrarySpec line are above`, 'ok');
  setReplay(name);
  play();
}, (files) => void dropComponent(files));
const table = box('div', 'canvas', sheet, panelsBox);
const side = box('aside', 'side', box('div', 'head', box('h2', '', 'Live request'), links), liveBar, shelf.el, xray.panel, box('h2', '', 'Source'), source, errors, hint);
document.body.prepend(bar, box('main', 'main', table, side));
document.body.append(toast);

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
const setAccent = (tokens: Parameters<typeof accentOf>[0], name: string) => {
  const a = accentOf(tokens, bg(name));
  document.documentElement.style.cssText += `--key-h:${a.h.toFixed(1)};--key-c:${a.c.toFixed(3)}`;
};
const ready = (async () => {
  const rt = await getRive();
  kit = await loadKit(rt, await kitFiles(BASE));
  setAccent(kit.kit.tokens, BASE);
  customs = await loadComponents(rt);
  return rt;
})().catch((e: unknown) => {
  console.warn('Rive is unavailable, 2D debug only', e);
  return null;
});

let core: Core | undefined;
let host: Host | undefined;
xray.set(false);
let scene: Scene | undefined;
let unsub = () => {};
const onChunk = (text: string) => {
  xray.chunk();
  const follow = source.scrollHeight - source.scrollTop - source.clientHeight < 24; // the reader has not scrolled up
  source.textContent += text;
  if (follow) source.scrollTop = source.scrollHeight;
};
const onEnd = () => {
  source.dataset.ended = '1';
  errors.replaceChildren(...core!.errors().map((e) => Object.assign(document.createElement('li'), { textContent: `${e.code}: ${e.message}` })));
};
const player = createPlayer(onChunk, onEnd, { pacing: true });

// Input into Core from the DOM mirror and the Rive host; `core` changes with every replay, so it is read at call time.
const input = { dispatch: (e: HostEvent) => core?.dispatch(e), focusedKey: () => core?.focusedKey() ?? null };
// DOM mirror (AC-18): sits over whichever canvas is shown, clipped to it (nodes scrolled out add no page height).
const mirrorBox = el('div', 'mirror-box', (d) => { Object.assign(d.style, { position: 'absolute', overflow: 'clip', pointerEvents: 'none' }); });
document.body.append(mirrorBox, xray.layer);
const mirror = createMirror(mirrorBox, input);

const followScroll = () => {
  const shown = host ? riveStage : stage;
  const { width, height } = shown.style;
  // Every frame: the layout can move the stage (the bar wraps, the window is resized).
  Object.assign(mirrorBox.style, { left: `${shown.offsetLeft}px`, top: `${shown.offsetTop}px`, width, height });
  xray.place({ left: `${shown.offsetLeft}px`, top: `${shown.offsetTop}px`, width, height });
  mirror.setScroll(host?.stats().scrollY ?? 0);
  chartLayer.hidden = !host;
  Object.assign(chartLayer.style, { left: `${riveStage.offsetLeft}px`, top: `${riveStage.offsetTop}px` });
  requestAnimationFrame(followScroll);
};
followScroll();

const overlay = createOverlay();
// The 2D debug view: drawScene on a canvas sized to the scene, over the theme's background.
function draw2d(s: Scene) {
  const dpr = window.devicePixelRatio || 1;
  stage.width = s.width * dpr;
  stage.height = s.height * dpr;
  Object.assign(stage.style, { width: `${s.width}px`, height: `${s.height}px`, background: bg(theme) });
  sheet.style.background = bg(theme);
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
  if (host) host.setScene(scene);
  else draw2d(scene);
  xray.scene(scene);
};

addEventListener('resize', () => draw()); // a narrow window: the scene is laid out again at its width

// Every call waits for Rive, so calls finish in order and the last one matches the select.
async function setRenderer() {
  const rt = await ready;
  host?.destroy();
  host = undefined;
  if (rt && kit && rendererSel.value === 'rive') {
    // The canvas is at most the window below the bar: a taller scene scrolls inside it (wheel, touch), not the page.
    const height = () => Math.max(200, innerHeight - riveStage.offsetTop);
    try { host = createHost(riveStage, { rive: rt, kit, custom: customs, core: input, height, mirrorScope: mirrorBox, chartLayer }); } catch (e) { // no WebGL2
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
  unsub();
  core = createCore({ ghosts: ghostsToggle.checked, customComponents: componentSpecs });
  const c = core;
  void ready.then(() => kit && c.setKit(kit.kit)); // text measure of the kit; before the first chunk once Rive is up
  // A new stream: keys of the old one leave (play `exit`), none is reused for a node of the new one.
  if (scene) { host?.setScene({ ...scene, nodes: [] }); mirror.setScene({ ...scene, nodes: [] }); }
  c.onHostAction((a) => console.info('host action', a));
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
  source.textContent = '';
  delete source.dataset.ended;
  errors.replaceChildren();
  if (panels.length) wirePanels();
  return c;
}

// 3-up (UPGRADE_PLAN 4.6.3): three canvases, each with its own Core, kit and layout (its font, Tokens.space), on one
// stream and one $state. The main Core stays in the sync group, so leaving 3-up keeps $state, and the stream goes on.
const PANEL_KITS = ['atelier', 'blueprint', 'hud'];
const PANEL_WIDTH = 440;
interface Panel { name: string; canvas: HTMLCanvasElement; box: HTMLElement; kit: LoadedKit; core: Core; host: Host; off: () => void }
let panels: Panel[] = [];
let base: string | undefined; // the run's patch base, if it is a patch replay (catch-up for panels opened mid-run)
let unsync = () => {};
const sink = (c: Core): Sink => tee([c, ...panels.map((p) => p.core)]);
const drawPanel = (p: Panel) => { if (panels.includes(p)) p.host.setScene(p.core.layout(PANEL_WIDTH)); }; // a queued frame can outlive closeThreeUp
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
    if (base !== undefined) { p.core.reset(base); p.core.applyPatch(source.textContent!, ended); } else { p.core.push(source.textContent!); if (ended) p.core.end(); }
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
      let box: HTMLElement | undefined;
      try {
      box = el('div', `threeup-${name}`, (d) => { d.className = 'panel'; d.style.background = bg(name); });
      const canvas = el('canvas', `threeup-canvas-${name}`);
      box.append(box.ownerDocument.createTextNode(name), canvas);
      panelsBox.append(box);
      const host = createHost(canvas, { rive: rt, kit: k, custom: customs, core: { dispatch: (e) => p.core.dispatch(e), focusedKey: () => p.core.focusedKey() }, height: () => Math.max(200, innerHeight - canvas.offsetTop - 16), mirrorScope: box });
      const p: Panel = { name, canvas, box, kit: k, core: createCore(), host, off: () => {} }; // wirePanels gives it its run
      panels.push(p);
      } catch (e) { box?.remove(); k.dispose(); throw e; }
    }
  } catch (e) { closeThreeUp(); return say(`3-up: ${e instanceof Error ? e.message : String(e)}`, 'error'); }
  wirePanels();
  panels.forEach(drawPanel);
  sheet.hidden = true;
  panelsBox.hidden = false;
}
function closeThreeUp() {
  unsync();
  for (const p of panels) { p.off(); p.host.destroy(); p.kit.dispose(); p.box.remove(); }
  panels = [];
  panelsBox.hidden = true;
  sheet.hidden = false;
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
  const speed = Number(speedSel.value);
  const c = start();
  duration.textContent = String(replayDuration(r, speed));
  duration.dataset.unit = 'ms';
  player.play(lazySink(c), r, speed, jitter.checked); // panels may open or close mid-run: read them per call
}

// Copy link: scenario, kit and `$state` in the hash. A dropped kit is not in the link (its file is not reachable).
const shared = parseShare(location.hash);
copyBtn.onclick = () => {
  const url = new URL(location.href);
  url.hash = shareHash({ scenario: replayName, kit: theme, state: core?.state() ?? {} });
  navigator.clipboard.writeText(url.href).then(() => say('Link copied', 'ok'), () => say(`Copy failed: ${url.href}`, 'error'));
};

// Live: the provider's text deltas go into Core as replay chunks do. A run started meanwhile (Play, another Send)
// takes over: this stream is dropped. The first chunk can take seconds, so the bar says what the page waits for.
// ponytail: a superseded request is dropped at its next chunk, not aborted; an abort signal in LlmProvider.stream
// would stop it at once.
async function live() {
  const key = keyInput.value.trim();
  const prompt = promptInput.value.trim();
  if (!key || !prompt) return say('Live: enter a request and your API key', 'error');
  player.stop();
  base = undefined;
  const c = start();
  delete duration.dataset.unit;
  duration.textContent = 'waiting for the model…';
  let chunks = 0;
  const pacer = createPacer((t) => { if (core === c) { sink(c).push(t); onChunk(t); } }); // network chunks are the jittery ones
  try {
    const { liveStream } = await import('./live');
    if (core !== c) return; // taken over while the module loaded: no request goes out
    for await (const chunk of liveStream(key, prompt, c.registerCustomComponents(componentSpecs))) {
      if (core !== c) return;
      if (!chunks++) duration.textContent = 'live';
      pacer.write(chunk);
    }
    if (core === c && !chunks) say('Live: the model returned nothing', 'error');
  } catch (e) {
    if (core === c) say(`Live: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300), 'error');
  }
  if (core !== c) return pacer.clear(); // перехватили: недоставленное выбросить
  duration.textContent = '';
  pacer.flush(); // ответ оборвался с ошибкой — дошедшее остаётся на странице (AC-21)
  sink(c).end();
  onEnd();
}

let toastTimer = 0;
function say(text: string, kind: 'ok' | 'error') {
  Object.assign(toast, { textContent: text, hidden: false });
  toast.dataset.kind = kind;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { toast.hidden = true; }, 6000);
}

// Hot-swap (SPEC §6.3): load the kit over the base, re-create every instance from it, new layout from its measure,
// then free the old one. Swaps run one after another; a failed one leaves the current kit and says why.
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
      setAccent(next.kit.tokens, name);
      riveStage.style.background = sheet.style.background = bg(name);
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
    const names = next!.artboards[active ? 'active' : 'base'];
    const missing = KIT_PRIMITIVES.filter((p) => !names.has(p));
    const unknown = [...names].filter((n) => !(KIT_PRIMITIVES as readonly string[]).includes(n));
    say([`${name}: ${KIT_PRIMITIVES.length - missing.length}/${KIT_PRIMITIVES.length} KIT.md artboards`,
      missing.length ? `from ${BASE}: ${missing.join(', ')}` : '', unknown.length ? `skipped: ${unknown.join(', ')}` : '',
      `swap ${ms.toFixed(0)} ms`].filter(Boolean).join(' · '), 'ok');
  } catch (e) {
    say(`${name}: not loaded (${e instanceof Error ? e.message : String(e)}); ${theme} stays`, 'error');
  }
  markKit();
}

// Drag-and-drop on the whole window: a .riv kit, optionally with its .metrics.json (else the base kit measures text).
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => {
  e.preventDefault();
  const files = [...(e.dataTransfer?.files ?? [])];
  const riv = files.find((f) => f.name.endsWith('.riv'));
  const json = files.find((f) => f.name.endsWith('.metrics.json'));
  if (!riv) return say(`${files.map((f) => f.name).join(', ') || 'nothing'}: drop a .riv kit (and its .metrics.json)`, 'error');
  void swapTo(riv.name, (async () => {
    const src: KitSource = { riv: new Uint8Array(await riv.arrayBuffer()) };
    if (!json) return src;
    src.metrics = JSON.parse(await json.text()) as KitMetrics;
    const { w, h } = createMeasure(src.metrics)('body', 'Hg', 100); // Core measures with it on every layout
    if (!Number.isFinite(w + h)) throw new Error(`${json.name} does not measure text`);
    return src;
  })());
});

// Watch .riv (AC-32): every save of the picked file swaps the kit; core and host keep $state, text and scroll.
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

playBtn.onclick = play;
liveBtn.onclick = () => void live();
promptInput.onkeydown = keyInput.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) void live(); };
xrayBtn.onclick = () => { xray.set(!xray.on); xrayBtn.ariaPressed = String(xray.on); };
rendererSel.onchange = () => void setRenderer();
// A shared link: scenario and kit from the hash, values go into the new Core before the first chunk (Core.restoreState).
if (shared.scenario && replays.some((r) => r.name === shared.scenario)) setReplay(shared.scenario);
const startKit = new URLSearchParams(location.search).get('kit') ?? shared.kit; // `?kit=<name>` (kit-compare) or the shared link's
if (startKit && Object.hasOwn(BG, startKit) && startKit !== BASE) void swapTo(startKit);
play();
core?.restoreState(shared.state);
// e2e (AC-11 sandbox): resolves once the first renderer is set up; `kit` is the current one, `swapped` the last swap.
window.sandbox = setRenderer().then(() => ({ host: () => host, core: () => core, panels: () => panels.map((p) => ({ name: p.name, host: p.host, core: p.core })), get kit() { return kit; }, swapped: () => swaps }));

declare global {
  interface Window { sandbox: Promise<{ host(): Host | undefined; core(): Core | undefined; panels(): { name: string; host: Host; core: Core }[]; kit: LoadedKit | undefined; swapped(): Promise<void> }> }
}
