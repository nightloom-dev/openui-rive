// Sandbox (SPEC §7.3): plain HTML around the stage canvas. Replays feed OpenUI Lang into the real Core, no key needed.
import type { Core } from '../src/contracts';
import { createCore } from '../src/index';
import { createPlayer, replayDuration, SPEEDS } from './player';
import { replays } from './replays';
import { createCanvasRenderer, themes } from './render2d';

// CSS px, independent of the canvas backing store (which is scaled by devicePixelRatio).
const SCENE_WIDTH = 720;
const stage = document.querySelector<HTMLCanvasElement>('canvas#stage')!;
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
bar.append(replaySel, speedSel, themeSel, el('label', 'strict-label', (l) => l.append(strict, ' strict')), playBtn, duration, nodeCount);
const side = document.createElement('div');
side.append(source, errors);
document.body.prepend(bar);
document.body.append(side);

let core: Core | undefined;
let unsub = () => {};
const player = createPlayer(
  (text) => { source.textContent += text; },
  () => {
    source.dataset.ended = '1';
    errors.replaceChildren(...core!.errors().map((e) => Object.assign(document.createElement('li'), { textContent: `${e.code}: ${e.message}` })));
  },
);

const draw = () => {
  if (!core) return;
  const scene = core.layout(SCENE_WIDTH);
  nodeCount.textContent = String(scene.nodes.length);
  renderer.render(scene, themes.find((t) => t.name === themeSel.value) ?? themes[0]!);
};

function play() {
  unsub();
  const r = replays.find((x) => x.name === replaySel.value)!;
  const speed = Number(speedSel.value);
  core = createCore({ ghosts: !strict.checked });
  const c = core;
  c.onHostAction((a) => console.info('host action', a));
  // Core's onChange is synchronous: coalesce into one layout per frame.
  let queued = false;
  const stopChange = c.onChange(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; draw(); });
  });
  unsub = stopChange;
  stage.onclick = (e) => {
    const b = stage.getBoundingClientRect();
    const hit = renderer.hit(e.clientX - b.left, e.clientY - b.top);
    if (!hit) return;
    c.dispatch({ type: 'focus', key: hit.key });
    if (hit.role === 'button' || hit.role === 'tab' || hit.role === 'select') c.dispatch({ type: 'click', key: hit.key });
    else if (hit.role === 'input') {
      const value = window.prompt('Value', String(hit.props.text ?? ''));
      if (value !== null) c.dispatch({ type: 'input', key: hit.key, value, caret: value.length });
    }
  };
  source.textContent = '';
  delete source.dataset.ended;
  errors.replaceChildren();
  duration.textContent = String(replayDuration(r, speed));
  player.play(core, r, speed);
}

playBtn.onclick = play;
themeSel.onchange = draw;
play();
