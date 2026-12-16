// Sandbox (SPEC §7.3): plain HTML around the stage. Replays feed OpenUI Lang into the real Core, no key needed;
// the Rive host (src/modules/web) draws the scene with a kit from loadKit, the 2D debug renderer is a toggle.
import type { Core, Scene } from '../src/contracts';
import { createCore } from '../src/index';
import { createHost, createMirror, loadKit, type Host, type KitMetrics, type LoadedKit } from '../src/modules/web';
import { createPlayer, replayDuration, SPEEDS } from './player';
import { getRive } from './probe/rive.ts';
import { replays } from './replays';
import { createCanvasRenderer, hit, themes } from './render2d';
import { createOverlay } from './overlay';
// The sandbox kit. Once K1 is on main: '../kits/editorial-wip.riv?url' and '../kits/editorial-wip.metrics.json'.
import kitUrl from './probe/gen/button.riv?url';
import kitMetrics from './probe/gen/button.metrics.json';

// CSS px, independent of the canvas backing store (which is scaled by devicePixelRatio).
const SCENE_WIDTH = 720;
const stage = document.querySelector<HTMLCanvasElement>('canvas#stage')!; // 2D debug
const renderer = createCanvasRenderer(stage);

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, testid: string, init?: (e: HTMLElementTagNameMap[K]) => void) => {
  const e = document.createElement(tag);
  e.dataset.testid = testid;
  init?.(e);
  return e;
};
const select = (testid: string, options: string[], value?: string) =>
  el('select', testid, (s) => {
    for (const o of options) s.append(new Option(o, o));
    if (value) s.value = value;
  });

const riveStage = el('canvas', 'rive-stage', (c) => { c.hidden = true; });
const rendererSel = select('renderer-select', ['rive', '2d']);
const replaySel = select('replay-select', replays.map((r) => r.name));
const speedSel = select('speed-select', SPEEDS.map(String), '1');
const themeSel = select('theme-select', themes.map((t) => t.name));
const strict = el('input', 'strict-toggle', (i) => { i.type = 'checkbox'; });
const playBtn = el('button', 'play-button', (b) => { b.textContent = 'Play'; });
const duration = el('span', 'duration');
const nodeCount = el('span', 'node-count');
const source = el('pre', 'source');
const errors = el('ul', 'errors');

const bar = document.createElement('div');
bar.append(rendererSel, replaySel, speedSel, themeSel, el('label', 'strict-label', (l) => l.append(strict, ' strict')), playBtn, duration, nodeCount);
const side = document.createElement('div');
side.append(source, errors);
stage.after(riveStage);
document.body.prepend(bar);
document.body.append(side);

// Rive and the kit load once; without them (no WebGL2, no wasm) the sandbox stays on the 2D renderer.
const rive = (async () => {
  const rt = await getRive();
  const riv = new Uint8Array(await (await fetch(kitUrl)).arrayBuffer());
  return { rt, kit: await loadKit(rt, { riv, metrics: kitMetrics as KitMetrics }) };
})().catch((e: unknown) => {
  console.warn('Rive is unavailable, 2D debug only', e);
  return null;
});

let core: Core | undefined;
let host: Host | undefined;
let scene: Scene | undefined;
let unsub = () => {};
const player = createPlayer(
  (text) => { source.textContent += text; },
  () => {
    source.dataset.ended = '1';
    errors.replaceChildren(...core!.errors().map((e) => Object.assign(document.createElement('li'), { textContent: `${e.code}: ${e.message}` })));
  },
);

// DOM mirror (AC-18): sits over whichever canvas is shown; `core` changes with every replay, so it is read at call time.
const mirrorBox = el('div', 'mirror-box', (d) => { d.style.position = 'absolute'; });
document.body.append(mirrorBox);
const mirror = createMirror(mirrorBox, { dispatch: (e) => core?.dispatch(e), focusedKey: () => core?.focusedKey() ?? null });

const overlay = createOverlay();
const draw = () => {
  if (!core) return;
  scene = core.layout(SCENE_WIDTH);
  overlay.scene(scene);
  const shown = host ? riveStage : stage;
  Object.assign(mirrorBox.style, { left: `${shown.offsetLeft}px`, top: `${shown.offsetTop}px` });
  mirror.setScene(scene);
  nodeCount.textContent = String(scene.nodes.length);
  if (host) host.setScene(scene);
  else renderer.render(scene, themes.find((t) => t.name === themeSel.value) ?? themes[0]!);
};

// Every call waits for Rive, so calls finish in order and the last one matches the select.
async function setRenderer() {
  const r = await rive;
  host?.destroy();
  host = undefined;
  if (r && rendererSel.value === 'rive') {
    try { host = createHost(riveStage, { rive: r.rt, kit: r.kit }); } catch (e) { // no WebGL2
      console.warn('Rive host failed, 2D debug only', e);
      rendererSel.value = '2d';
    }
  }
  riveStage.hidden = !host;
  stage.hidden = !!host;
  draw();
}

function play() {
  unsub();
  const r = replays.find((x) => x.name === replaySel.value)!;
  const speed = Number(speedSel.value);
  core = createCore({ ghosts: !strict.checked });
  const c = core;
  void rive.then((k) => k && c.setKit(k.kit.kit)); // text measure of the kit; before the first chunk once Rive is up
  // A new stream: keys of the old one leave (play `exit`), none is reused for a node of the new one.
  if (scene) { host?.setScene({ ...scene, nodes: [] }); mirror.setScene({ ...scene, nodes: [] }); }
  c.onHostAction((a) => console.info('host action', a));
  // Core's onChange is synchronous: coalesce into one layout per frame.
  let queued = false;
  overlay.reset();
  unsub = c.onChange(() => {
    overlay.chunk();
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; draw(); });
  });
  source.textContent = '';
  delete source.dataset.ended;
  errors.replaceChildren();
  duration.textContent = String(replayDuration(r, speed));
  player.play(c, r, speed);
}

// Text input: a DOM <input> over the node's rect; every edit goes to Core, Enter or blur closes it.
function editInput(n: Scene['nodes'][number], canvas: DOMRect) {
  document.querySelector('[data-testid="input-overlay"]')?.remove();
  const i = el('input', 'input-overlay', (i) => {
    i.value = String(n.props.value ?? n.props.text ?? '');
    Object.assign(i.style, { position: 'fixed', left: `${canvas.left + n.rect.x}px`, top: `${canvas.top + n.rect.y}px`, width: `${n.rect.w}px`, height: `${n.rect.h}px`, boxSizing: 'border-box' });
  });
  i.oninput = () => core?.dispatch({ type: 'input', key: n.key, value: i.value, caret: i.selectionStart ?? i.value.length });
  i.onkeydown = (e) => { if (e.key === 'Enter') i.blur(); };
  i.onblur = () => i.remove();
  document.body.append(i);
  i.focus();
}

// Clicks go to Core by a hit test on the scene; both canvases draw it at CSS px 1:1 (the host does not scroll here).
stage.onclick = riveStage.onclick = (e) => {
  const b = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect();
  const n = scene && hit(scene, e.clientX - b.left, e.clientY - b.top);
  if (!n || !core) return;
  core.dispatch({ type: 'focus', key: n.key });
  if (n.role === 'button' || n.role === 'tab' || n.role === 'select') core.dispatch({ type: 'click', key: n.key });
  else if (n.role === 'input') editInput(n, b);
};
playBtn.onclick = play;
themeSel.onchange = draw;
rendererSel.onchange = () => void setRenderer();
play();
// e2e (AC-11 sandbox): resolves once the first renderer is set up.
window.sandbox = setRenderer().then(async () => ({ host: () => host, core: () => core, kit: (await rive)?.kit }));

declare global {
  interface Window { sandbox: Promise<{ host(): Host | undefined; core(): Core | undefined; kit: LoadedKit | undefined }> }
}
