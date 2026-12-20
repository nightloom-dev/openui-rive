// Slider sag (KIT.md `Slider.bent`): while a Slider is dragged its track bends toward the pointer and springs back on
// release. The kit hides its straight track, ticks and thumb (`bent`) and marks where they stand (`bendFrom`, `bendTo`,
// `bendThumb`, `bendTicks`); the host draws them bent in the kit's look (`KitTokens.slider`): an S-curve through the
// thumb, a fan of ticks taller near it, the thumb, and a bubble with the value turned by the drag's speed.
// On the chart layer with Canvas 2D, like chart.ts: the Rive runtime (webgl2-advanced 2.60) makes no RenderPath or
// RenderPaint from JS. All in artboard px under the instance's transform.
import type { KitTokens, SceneNode } from '../../../contracts';
import { argb } from './chart';

type Ctx = CanvasRenderingContext2D;
export type SliderLook = NonNullable<KitTokens['slider']>;
type Pt = { x: number; y: number };
/** The kit's marks in artboard px: the ends of the track's center line, the thumb's center, the first tick's top. */
export interface Marks { from: Pt; to: Pt; thumb: Pt; ticks: Pt }
/** `sag`: px the track bends at the thumb (+ down); `lift` 0..1 (it may overshoot): the tick fan and the bubble grow
 *  with it; `tilt`: the bubble's turn, radians; `alpha`: of everything (the hand back to the kit). */
export interface Bend { sag: number; lift: number; tilt: number; alpha: number; text: string }

/** px the track bends at most, either way. */
export const SAG_MAX = 14;
/** The kits' ticks: 25 across the thumb's travel, every fourth and the last one longer. */
const TICKS = 25;
const TICK = [5, 7] as const;
const FAN = 9; // px a tick under the thumb grows by
const BUBBLE = { h: 24, pad: 9, radius: 7, tip: 5, gap: 12 } as const; // px
// Fallback UI font since the kit's font lives only inside the .riv (same as chart.ts labels).
const FONT = '500 13px ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';

/** The curve's offset from the straight track at `x`: `sag` at the thumb `tx`, 0 at the ends `x0` and `x1`, flat at
 *  all three; each side is the cubic smoothstep, which is the Bézier with its handles at the thirds. */
export function sagAt(x0: number, x1: number, tx: number, sag: number, x: number) {
  const span = x <= tx ? tx - x0 : x1 - tx;
  if (!(span > 0)) return sag; // the thumb at that end
  const u = Math.min(Math.max(x <= tx ? (x - x0) / span : (x1 - x) / span, 0), 1);
  return sag * u * u * (3 - 2 * u);
}

/** Length of tick `i` of `TICKS` standing `d` px from the thumb, with the fan at `lift`: a gaussian `sigma` px wide. */
export function tickLength(i: number, d: number, sigma: number, lift: number) {
  const base = i % 4 === 0 || i === TICKS - 1 ? TICK[1] : TICK[0];
  return base + FAN * lift * Math.exp(-(d * d) / (2 * sigma * sigma));
}

/**
 * The value a Slider node shows, as its scene prints it: `min + value × (max - min)` rounded to the places of `step`
 * (none: one), as Core rounds the field. A node without `min`/`max` shows the share in percent.
 */
export function sliderText(props: SceneNode['props']) {
  const v = Math.min(Math.max(Number(props.value) || 0, 0), 1);
  const { min, max, step } = props;
  if (typeof min !== 'number' || typeof max !== 'number') return `${Math.round(v * 100)}%`;
  const places = typeof step === 'number' && step > 0 ? Math.min(/\.(\d+)/.exec(String(step))?.[1]?.length ?? 0, 10) : 1;
  return String(Number((min + v * (max - min)).toFixed(places)));
}

/** A rounded rect (corner `r`) centered on (cx, cy), as a new path. */
function box(ctx: Ctx, cx: number, cy: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(cx - w / 2, cy - h / 2, w, h, r);
}

/** Draws the bent Slider in `look` at the kit's marks `m`, in artboard px (the caller sets the instance's transform). */
export function drawBend(ctx: Ctx, look: SliderLook, m: Marks, b: Bend) {
  const cap = look.line > 3 ? look.line / 2 : 0; // a round cap reaches past the path's end by half the line
  const x0 = m.from.x + cap, x1 = m.to.x - cap, y = m.from.y, lift = Math.max(b.lift, 0), shown = Math.min(lift, 1);
  const tx = Math.min(Math.max(m.thumb.x, x0), x1), ty = y + b.sag;
  ctx.save();
  ctx.lineJoin = 'round';

  // The ticks across the thumb's travel (symmetric to the track), under it: a track sagging onto them covers them.
  const t0 = m.ticks.x, t1 = m.from.x + m.to.x - t0, pitch = (t1 - t0) / (TICKS - 1);
  ctx.beginPath();
  for (let i = 0; i < TICKS; i++) {
    const x = t0 + i * pitch;
    ctx.moveTo(x, m.ticks.y);
    ctx.lineTo(x, m.ticks.y + tickLength(i, x - m.thumb.x, 1.6 * pitch, lift));
  }
  ctx.lineWidth = 1;
  ctx.strokeStyle = argb(look.tick, b.alpha);
  ctx.stroke();

  // The track: smoothstep from each end to the thumb (cubics with handles at the thirds), the fill up to the thumb.
  ctx.lineWidth = look.line;
  ctx.lineCap = cap ? 'round' : 'butt';
  ctx.beginPath();
  ctx.moveTo(x0, y);
  ctx.bezierCurveTo(x0 + (tx - x0) / 3, y, tx - (tx - x0) / 3, ty, tx, ty);
  ctx.bezierCurveTo(tx + (x1 - tx) / 3, ty, x1 - (x1 - tx) / 3, y, x1, y);
  ctx.strokeStyle = argb(look.track, b.alpha);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x0, y);
  ctx.bezierCurveTo(x0 + (tx - x0) / 3, y, tx - (tx - x0) / 3, ty, tx, ty);
  ctx.strokeStyle = argb(look.fill, b.alpha);
  ctx.stroke();

  // The thumb: its face (a disc when square) outlined in the tick color, the ring of the focused thumb (a dragged one
  // has Core focus) in the fill color, the needle down from its center to below the fan, its center lit.
  const kx = m.thumb.x, ky = m.thumb.y + b.sag, { knobW: w, knobH: h } = look, r = w === h ? w / 2 : Math.min(3, w / 2);
  box(ctx, kx, ky, w, h, r);
  ctx.fillStyle = argb(look.knob, b.alpha);
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = argb(look.tick, b.alpha / 2);
  ctx.stroke();
  box(ctx, kx, ky, w + 6, h + 6, r + 3);
  ctx.lineWidth = 2;
  ctx.strokeStyle = argb(look.fill, b.alpha);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(kx, ky);
  ctx.lineTo(kx, Math.max(ky, m.ticks.y) + TICK[1] + FAN * lift + 4);
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'butt';
  ctx.strokeStyle = argb(look.ink, b.alpha * shown);
  ctx.stroke();
  if (w === h) box(ctx, kx, ky, w / 3, w / 3, w / 6);
  else box(ctx, kx, ky, 2, Math.max(h - 8, 2), 1);
  ctx.fillStyle = argb(look.fill, b.alpha);
  ctx.fill();

  // The bubble: its tip on the thumb's axis above the ring, grown by `lift` and turned by `tilt` around the tip.
  if (lift > 0.02) {
    ctx.font = FONT;
    const bw = ctx.measureText(b.text).width + 2 * BUBBLE.pad, tip = ky - h / 2 - BUBBLE.gap, yb = tip - BUBBLE.tip;
    ctx.translate(kx, tip);
    ctx.rotate(b.tilt);
    ctx.scale(Math.min(lift, 1.15), Math.min(lift, 1.15));
    ctx.translate(-kx, -tip);
    ctx.beginPath();
    ctx.roundRect(kx - bw / 2, yb - BUBBLE.h, bw, BUBBLE.h, BUBBLE.radius);
    ctx.moveTo(kx - BUBBLE.tip, yb - 0.5);
    ctx.lineTo(kx, tip);
    ctx.lineTo(kx + BUBBLE.tip, yb - 0.5);
    ctx.fillStyle = argb(look.ink, b.alpha * shown);
    ctx.fill();
    ctx.fillStyle = argb(look.knob, b.alpha * shown);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(b.text, kx, yb - BUBBLE.h / 2 + 0.5);
  }
  ctx.restore();
}
