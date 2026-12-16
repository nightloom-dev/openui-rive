import type { Rect } from './stage.ts';

// WebGL canvas pixels of the top-left w x h region via readPixels, in the same task as the draw (the drawing
// buffer is not preserved). drawImage of the whole canvas takes seconds on SwiftShader, readPixels of a region does not.
export function snapshot(canvas: HTMLCanvasElement, w = canvas.width, h = canvas.height): ImageData {
  const gl = canvas.getContext('webgl2')!;
  const raw = new Uint8Array(w * h * 4);
  gl.readPixels(0, canvas.height - h, w, h, gl.RGBA, gl.UNSIGNED_BYTE, raw);
  const img = new ImageData(w, h);
  for (let y = 0; y < h; y++) img.data.set(raw.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
  return img;
}

export type RGB = [number, number, number];

export function countColor(img: ImageData, r: Rect, rgb: RGB, tol = 12): number {
  let n = 0;
  for (let y = Math.max(0, r.y); y < Math.min(img.height, r.y + r.h); y++) {
    for (let x = Math.max(0, r.x); x < Math.min(img.width, r.x + r.w); x++) {
      const o = (y * img.width + x) * 4;
      if (
        img.data[o + 3]! > 200 &&
        Math.abs(img.data[o]! - rgb[0]) <= tol &&
        Math.abs(img.data[o + 1]! - rgb[1]) <= tol &&
        Math.abs(img.data[o + 2]! - rgb[2]) <= tol
      )
        n++;
    }
  }
  return n;
}

export const alphaAt = (img: ImageData, x: number, y: number): number => img.data[(y * img.width + x) * 4 + 3]!;

// Number of pixels that differ between two snapshots inside r.
export function diffCount(a: ImageData, b: ImageData, r: Rect): number {
  let n = 0;
  for (let y = r.y; y < r.y + r.h; y++) {
    for (let x = r.x; x < r.x + r.w; x++) {
      const o = (y * a.width + x) * 4;
      if (a.data[o] !== b.data[o] || a.data[o + 1] !== b.data[o + 1] || a.data[o + 2] !== b.data[o + 2]) n++;
    }
  }
  return n;
}

// First contiguous run of rows of r that hold at least one pixel of the colour: the rendered height of the first
// solid shape (S3 bar, S4 button around a wrapped text).
export function colorRun(img: ImageData, r: Rect, rgb: RGB, tol = 12): { start: number; rows: number } {
  let start = -1;
  let rows = 0;
  for (let y = r.y; y < r.y + r.h; y++) {
    const hit = countColor(img, { x: r.x, y, w: r.w, h: 1 }, rgb, tol) > 0;
    if (hit && start < 0) start = y;
    if (hit) rows++;
    else if (start >= 0) break;
  }
  return { start, rows };
}
