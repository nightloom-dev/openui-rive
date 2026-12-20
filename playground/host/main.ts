// Host page for e2e AC-9, AC-11, AC-19: the web host (src/modules/web) draws contract scenes; window.hostPage drives it.
import type { Rect } from '../../src/contracts';
import { scenes, streamFrames } from '../../src/contracts/fixtures';
import { createCore } from '../../src/index';
import { createHost, loadKit, type KitMetrics } from '../../src/modules/web';
import { replays } from '../replays';
import { countColor, snapshot, type RGB } from '../probe/pixels.ts';
import { getRive } from '../probe/rive.ts';
import buttonUrl from '../probe/gen/button.riv?url';
import buttonMetrics from '../probe/gen/button.metrics.json';

const kitMetrics = import.meta.glob<KitMetrics>('../../kits/*.metrics.json', { import: 'default', eager: true });
const canvas = document.querySelector<HTMLCanvasElement>('#stage')!;

async function main() {
  const rive = await getRive();
  // ?kit=<url of .riv> (default the kitgen Button), ?height=<viewport CSS px> (default the scene height)
  const q = new URLSearchParams(location.search);
  // Metrics feed Kit.measure, which no scene on this page uses, and an Input's caretX: a ?kit=/kits/<name>.riv gets
  // its own kits/<name>.metrics.json (its Input style sets the caret); any other ?kit gets the Button kit's.
  const url = q.get('kit');
  const riv = new Uint8Array(await (await fetch(url ?? buttonUrl)).arrayBuffer());
  const own = url && kitMetrics[`../../kits/${/([^/]+)\.riv(\?.*)?$/.exec(url)?.[1]}.metrics.json`];
  const kit = await loadKit(rive, { riv, metrics: own || (buttonMetrics as KitMetrics) });
  const host = createHost(canvas, { rive, kit, height: Number(q.get('height')) || undefined });
  // Draw `frames` frames of 1/60 s now and read pixels in the same task (the WebGL buffer is not preserved).
  // Per rect (device px): painted = opaque pixels, plus the count of each colour asked for.
  const shot = (rects: Rect[], colors: RGB[] = [], frames = 60) => {
    for (let k = 0; k < frames; k++) host.frame(1 / 60);
    const img = snapshot(canvas);
    return rects.map((r) => ({ painted: countColor(img, r, [0, 0, 0], 255), colors: colors.map((c) => countColor(img, r, c)) }));
  };
  return { host, canvas, scenes, streamFrames, shot, createCore, replays };
}

declare global {
  interface Window { hostPage: ReturnType<typeof main> }
}
window.hostPage = main();
