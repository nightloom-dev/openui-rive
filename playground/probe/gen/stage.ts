// Draws one artboard with its state machine on a canvas the way a host does (Fit.layout, centered) and reads the
// frame back. Shared by the probe pages (main.ts for button.riv, kit.ts for the generated kits).
import type RiveCanvas from '@rive-app/webgl2-advanced';
import type { Artboard, StateMachineInstance } from '@rive-app/webgl2-advanced';

type Rive = Awaited<ReturnType<typeof RiveCanvas>>;
/** painted: non-transparent pixels; box: their bounding box in canvas pixels (0 × 0 if none); hash: FNV-1a of the
 * RGB of every pixel; px: the RGBA data. */
export type Frame = { painted: number; box: Box; hash: number; px: Uint8ClampedArray };
export type Box = { x: number; y: number; w: number; h: number };

export function stage(rive: Rive, canvas: HTMLCanvasElement, artboard: Artboard, sm: StateMachineInstance) {
  const renderer = rive.makeRenderer(canvas);
  const copy = document.createElement('canvas');
  copy.width = canvas.width;
  copy.height = canvas.height;
  const ctx = copy.getContext('2d', { willReadFrequently: true })!;

  function draw(dt: number) {
    sm.advance(dt);
    artboard.advance(dt);
    renderer.clear();
    renderer.save();
    renderer.align(rive.Fit.layout, rive.Alignment.center,
      { minX: 0, minY: 0, maxX: canvas.width, maxY: canvas.height }, artboard.bounds);
    artboard.draw(renderer);
    renderer.restore();
    renderer.flush();
    rive.resolveAnimationFrame();
  }
  // Draws `frames` frames of 1/60 s and reads the last one back in the same task (WebGL drops the buffer after
  // compositing).
  function step(frames: number): Frame {
    draw(0);
    for (let i = 0; i < frames; i++) draw(1 / 60);
    ctx.clearRect(0, 0, copy.width, copy.height);
    ctx.drawImage(canvas, 0, 0);
    const px = ctx.getImageData(0, 0, copy.width, copy.height).data;
    let painted = 0;
    let hash = 2166136261;
    let [x0, y0, x1, y1] = [Infinity, Infinity, -1, -1];
    for (let i = 0; i < px.length; i += 4) {
      if (px[i + 3]! > 0) {
        painted++;
        const x = (i / 4) % copy.width;
        const y = Math.floor(i / 4 / copy.width);
        [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
      }
      hash = Math.imul(hash ^ (px[i]! | (px[i + 1]! << 8) | (px[i + 2]! << 16)), 16777619) >>> 0;
    }
    const box = painted ? { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 } : { x: 0, y: 0, w: 0, h: 0 };
    return { painted, box, hash, px };
  }
  return { step };
}
