// The page under the Rive canvas (ADR-0021 п.4): the kit's `Tokens.bg` and the pattern `Tokens.backdrop` in the colour
// `Tokens.backdropInk`, drawn with Canvas 2D on a layer below the canvas. The shapes follow the kits' showcases
// (kits/kitgen/design/<kit>/showcase/bundle.js), without their pointer effects; impulse waves: pulse.ts.
import type { KitTokens, Rect } from '../../../contracts';
import { argb } from './chart';

type Ctx = CanvasRenderingContext2D;

export const DOT = 22; // dots: pitch and size of the ink micro-dots
const DOT_SIZE = 1.5;
export const GRID = 8; // grid: the millimetre cell, every MAJOR-th line heavier, the rulers RULER wide
const MAJOR = 5;
const RULER = 18;
const RING = 8; // metal: the trace is milled RING px around a module, its corners cut by CHAMFER
const CHAMFER = 4;

/** A view onto the scene: `w`×`h` CSS px from scene y `top` down. */
export interface BackdropView { w: number; h: number; top: number }

/** `grain`: a noise tile for the matte metal (none: no grain). `modules`: scene rects of the cards the traces go around. */
export function drawBackdrop(ctx: Ctx, tokens: KitTokens, view: BackdropView, modules: readonly Rect[] = [], grain?: CanvasPattern | null) {
  const { w, h } = view;
  ctx.clearRect(0, 0, w, h);
  if (tokens.bg === undefined) return; // no colour: the page shows through
  const bg = tokens.bg, ink = tokens.backdropInk ?? 0xff000000;
  ctx.fillStyle = argb(bg);
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  if (tokens.backdrop === 'dots') dots(ctx, bg, ink, view);
  else if (tokens.backdrop === 'grid') grid(ctx, bg, ink, view);
  else if (tokens.backdrop === 'metal') metal(ctx, bg, ink, view, modules, grain);
  ctx.restore();
}

/** `c` moved `t` of the way to `to` (ARGB, alpha kept). */
const mix = (c: number, to: number, t: number) =>
  ((c & 0xff000000) | [16, 8, 0].reduce((o, s) => o | (Math.round(((c >> s) & 255) + (((to >> s) & 255) - ((c >> s) & 255)) * t) << s), 0)) >>> 0;

// Atelier: warm paper, one soft pool of light up left, a shade to the far corner, ink micro-dots.
function dots(ctx: Ctx, bg: number, ink: number, { w, h, top }: BackdropView) {
  const glow = mix(bg, 0xffffffff, 0.6), lx = w * 0.24, ly = h * 0.1, r = Math.min(w, h) * 0.85;
  const pool = ctx.createRadialGradient(lx, ly, 0, lx, ly, r);
  pool.addColorStop(0, argb(glow));
  pool.addColorStop(0.45, argb(glow, 0.55));
  pool.addColorStop(1, argb(glow, 0));
  ctx.fillStyle = pool;
  ctx.fillRect(0, 0, w, h);
  const shade = ctx.createLinearGradient(0, 0, w, h); // 135deg
  shade.addColorStop(0.45, argb(ink, 0));
  shade.addColorStop(1, argb(ink, 0.05));
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = argb(ink, 0.2);
  for (let y = DOT / 2 - (top % DOT); y < h; y += DOT) for (let x = DOT / 2; x < w; x += DOT) ctx.fillRect(x, y, DOT_SIZE, DOT_SIZE);
}

// Blueprint: a millimetre grid in scene coordinates, rulers with ticks and numbers along the top and left edges.
function grid(ctx: Ctx, bg: number, ink: number, { w, h, top }: BackdropView) {
  const lines = (major: boolean) => {
    ctx.fillStyle = argb(ink, major ? 0.11 : 0.05);
    for (let i = 0; i * GRID < w; i++) if (!(i % MAJOR) === major) ctx.fillRect(i * GRID, 0, 1, h);
    for (let j = Math.ceil(top / GRID); j * GRID - top < h; j++) if (!(j % MAJOR) === major) ctx.fillRect(0, j * GRID - top, w, 1);
  };
  lines(false);
  lines(true);
  ruler(ctx, bg, ink, w, 0);
  ctx.save();
  ctx.transform(0, -1, 1, 0, 0, h); // the left ruler is the same strip turned a quarter: its numbers read upward
  ruler(ctx, bg, ink, h, top, true);
  ctx.restore();
  ctx.fillStyle = argb(bg); // the corner where the rulers meet
  ctx.fillRect(0, 0, RULER, RULER);
  ctx.fillStyle = argb(ink, 0.5);
  ctx.fillRect(RULER - 1, 0, 1, RULER);
  ctx.fillRect(0, RULER - 1, RULER, 1);
}

/** A ruler strip `len` long from the origin, its scale starting at `from`; `flip` counts from the far end (left ruler). */
function ruler(ctx: Ctx, bg: number, ink: number, len: number, from: number, flip = false) {
  const at = (p: number) => (flip ? len - p : p);
  ctx.fillStyle = argb(bg, 0.94);
  ctx.fillRect(0, 0, len, RULER);
  ctx.font = '500 9px ui-monospace, monospace';
  ctx.textBaseline = 'alphabetic';
  for (let i = Math.ceil((from + RULER) / GRID), v; (v = i * GRID - from) < len; i++) {
    const major = !(i % MAJOR), tick = major ? 7 : 3;
    ctx.fillStyle = argb(ink, major ? 0.62 : 0.3);
    ctx.fillRect(at(v), RULER - tick, 1, tick);
    if (i % (MAJOR * 2)) continue;
    ctx.fillStyle = argb(ink, 0.78);
    ctx.fillText(String(i * GRID), at(v) + 3, RULER - 7);
  }
  ctx.fillStyle = argb(ink, 0.5);
  ctx.fillRect(0, RULER - 1, len, 1);
}

// Hardware: a chassis lit from above, matte grain, a trace milled around every module.
function metal(ctx: Ctx, bg: number, ink: number, { w, h, top }: BackdropView, modules: readonly Rect[], grain?: CanvasPattern | null) {
  const body = ctx.createLinearGradient(0, 0, 0, h);
  body.addColorStop(0, argb(mix(bg, ink, 0.025)));
  body.addColorStop(0.4, argb(bg));
  body.addColorStop(1, argb(mix(bg, 0xff000000, 0.3)));
  ctx.fillStyle = body;
  ctx.fillRect(0, 0, w, h);
  ctx.save(); // the lamp: an ellipse 120% x 70% of the view, centred above its top left
  ctx.translate(w * 0.22, -h * 0.1);
  ctx.scale(1.2 * w, 0.7 * h);
  const lamp = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  lamp.addColorStop(0, argb(ink, 0.05));
  lamp.addColorStop(0.7, argb(ink, 0));
  ctx.fillStyle = lamp;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
  if (grain) {
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = grain;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 1;
  }
  if (!modules.length) return;
  ctx.lineJoin = ctx.lineCap = 'round';
  tracePath(ctx, modules, top, 0); // the groove and its lower lip
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.stroke();
  tracePath(ctx, modules, top, 1.5);
  ctx.lineWidth = 1;
  ctx.strokeStyle = argb(ink, 0.05);
  ctx.stroke();
}

/** A new path of the metal's traces: RING px around every module, corners cut by CHAMFER, scrolled by `top`, moved by `dy`. */
export function tracePath(ctx: Ctx, modules: readonly Rect[], top: number, dy: number) {
  ctx.beginPath();
  for (const m of modules) {
    const x = m.x - RING, y = m.y - RING - top + dy, x1 = x + m.w + 2 * RING, y1 = y + m.h + 2 * RING, r = CHAMFER;
    ctx.moveTo(x + r, y); ctx.lineTo(x1 - r, y); ctx.lineTo(x1, y + r); ctx.lineTo(x1, y1 - r);
    ctx.lineTo(x1 - r, y1); ctx.lineTo(x + r, y1); ctx.lineTo(x, y1 - r); ctx.lineTo(x, y + r); ctx.closePath();
  }
}

/** Matte grain: a `size`² tile of light specks (alpha ≤ 0.09), the same on every run. `make` gives a blank canvas. */
export function grainTile(make: (w: number, h: number) => HTMLCanvasElement | OffscreenCanvas | null, size = 128) {
  const tile = make(size, size), ctx = tile?.getContext('2d') as CanvasRenderingContext2D | null | undefined;
  if (!tile || !ctx) return null;
  const img = ctx.createImageData(size, size);
  let s = 0x9e3779b9; // xorshift: fixed seed, no Math.random in a picture
  for (let i = 0; i < img.data.length; i += 4) {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    img.data.fill(255, i, i + 3);
    img.data[i + 3] = (s >>> 0) % 24;
  }
  ctx.putImageData(img, 0, 0);
  return tile;
}
