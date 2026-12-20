// Gallery page (AC-22): spec/gallery.oui through the real Core, drawn by the Rive host (kits/editorial.riv);
// no WebGL2 or Rive (or ?renderer=2d): the 2D debug renderer. The DOM mirror takes clicks and keys into Core.
import type { Core, Scene } from '../../src/contracts';
import { createCore } from '../../src/index';
import { drawScene } from '../../src/modules/debug';
import { createHost, drawChart, createMirror, loadKit, type Host, type KitMetrics } from '../../src/modules/web';
import library from '../../spec/openui-library.json';
import src from '../../spec/gallery.oui?raw';
import rivUrl from '../../kits/editorial.riv?url';
import metrics from '../../kits/editorial.metrics.json';
import { getRive } from '../probe/rive.ts';
import { coverage, statusLine } from './coverage';

const $ = <T extends HTMLElement>(id: string) => document.querySelector<T>(`#${id}`)!;
const stage = $<HTMLCanvasElement>('stage'); // 2D
const riveStage = $<HTMLCanvasElement>('rive');
const status = $('status');
const width = () => Math.min(1280, document.documentElement.clientWidth - 16); // CSS px, without the scrollbar; follows the window

async function main() {
  const core: Core = createCore();
  const { used, missing, total } = coverage(src, Object.keys(library.components));
  const mirrorBox = document.createElement('div');
  Object.assign(mirrorBox.style, { position: 'absolute', overflow: 'clip', pointerEvents: 'none' });
  document.body.append(mirrorBox);
  const mirror = createMirror(mirrorBox, core);

  // Rive and the kit once; no WebGL2 or wasm (or ?renderer=2d) leaves the 2D renderer.
  let host: Host | undefined;
  if (new URLSearchParams(location.search).get('renderer') !== '2d') {
    try {
      const rive = await getRive();
      const riv = new Uint8Array(await (await fetch(rivUrl)).arrayBuffer());
      const kit = await loadKit(rive, { riv, metrics: metrics as KitMetrics });
      core.setKit(kit.kit);
      try {
        host = createHost(riveStage, { rive, kit, core, mirrorScope: mirrorBox, height: () => Math.max(200, innerHeight - riveStage.offsetTop) });
      } catch (e) {
        kit.dispose(); // no WebGL2: nothing uses the kit
        throw e;
      }
    } catch (e) {
      console.warn('Rive host unavailable, 2D debug only', e);
    }
  }
  const shown = host ? riveStage : stage;
  riveStage.hidden = !host;
  stage.hidden = !!host;
  document.body.dataset.renderer = host ? 'rive' : '2d';

  const draw2d = (sc: Scene) => { // canvas backing store in device px, drawn in CSS px
    const dpr = window.devicePixelRatio || 1;
    stage.width = sc.width * dpr;
    stage.height = sc.height * dpr;
    stage.style.width = `${sc.width}px`;
    stage.style.height = `${sc.height}px`;
    const ctx = stage.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawScene(ctx, sc, drawChart);
  };
  let scene: Scene = { width: width(), height: 0, nodes: [] };
  const draw = () => {
    scene = core.layout(width());
    status.textContent = statusLine(used.length, total, core.errors().length);
    Object.assign(mirrorBox.style, { left: `${shown.offsetLeft}px`, top: `${shown.offsetTop}px` });
    mirror.setScene(scene);
    if (host) host.setScene(scene);
    else draw2d(scene);
    if (!host && scene.nodes.length) document.body.dataset.ready = '1'; // 2D: drawn just above
  };
  const follow = () => { // the mirror sits over the canvas and moves with the host scroll
    const { width: w, height: h } = shown.style;
    Object.assign(mirrorBox.style, { width: w, height: h });
    mirror.setScroll(host?.stats().scrollY ?? 0);
    requestAnimationFrame(follow);
  };
  let queued = false; // Core's onChange is synchronous: one layout per frame
  const later = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; draw(); }); } };
  core.onChange(later);
  addEventListener('resize', later);
  core.push(src);
  core.end();
  draw();
  follow();
  if (host) { // the host draws on its own rAF: ready once it has drawn instances
    const h = host;
    const wait = () => (h.stats().drawn > 0 ? void (document.body.dataset.ready = '1') : void requestAnimationFrame(wait));
    wait();
  }
  if (!scene.nodes.length) throw new Error('empty scene');
  return { core, scene: () => scene, host, used, missing };
}

declare global {
  interface Window { galleryPage: ReturnType<typeof main> }
}
window.galleryPage = main().catch((e: unknown) => { status.textContent = `failed: ${String(e)}`; throw e; });
