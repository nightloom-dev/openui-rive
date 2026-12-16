// Host page for e2e AC-9: the web host (src/modules/web) draws contract scenes; window.hostPage drives it.
import type { Rect } from '../../src/contracts';
import { scenes, streamFrames } from '../../src/contracts/fixtures';
import { createHost } from '../../src/modules/web';
import { countColor, snapshot, type RGB } from '../probe/pixels.ts';
import { getRive } from '../probe/rive.ts';
import buttonUrl from '../probe/gen/button.riv?url';

const canvas = document.querySelector<HTMLCanvasElement>('#stage')!;

async function main() {
  const rive = await getRive();
  const kit = new URLSearchParams(location.search).get('kit') ?? buttonUrl;
  const file = await rive.load(new Uint8Array(await (await fetch(kit)).arrayBuffer()));
  const host = createHost(canvas, { rive, file });
  // Draw `frames` frames of 1/60 s now and read pixels in the same task (the WebGL buffer is not preserved).
  // Per rect (device px): painted = opaque pixels, plus the count of each colour asked for.
  const shot = (rects: Rect[], colors: RGB[] = [], frames = 60) => {
    for (let k = 0; k < frames; k++) host.frame(1 / 60);
    const img = snapshot(canvas);
    return rects.map((r) => ({ painted: countColor(img, r, [0, 0, 0], 255), colors: colors.map((c) => countColor(img, r, c)) }));
  };
  return { host, canvas, scenes, streamFrames, shot };
}

declare global {
  interface Window { hostPage: ReturnType<typeof main> }
}
window.hostPage = main();
