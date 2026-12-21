// Impulses (ADR-0021 п.5): every event is an impulse with a place, a power and a kind (kits/kitgen/design/<kit>/README.md,
// «Одна физика» / «Закон»). The host sends one on a press, a value change and a stream chunk; the backdrop draws its wave
// as the kit's showcase does (kits/kitgen/design/<kit>/showcase/bundle.js: the field's rings, the grid's re-inking front,
// the surge along the traces), and a Surface whose artboard has the trigger `pulse` gets it when the wave reaches it.
import type { KitTokens, Rect } from '../../../contracts';
import { DOT, GRID, dotRow, tracePath, type BackdropView } from './backdrop';
import { argb } from './chart';

export type ImpulseKind = 'ui' | 'data' | 'stream';
/** Scene px, `power` 0..1. `pulse`: the Surface it is born in answers too; `quiet`: only the backdrop answers. */
export interface Impulse { x: number; y: number; power: number; kind: ImpulseKind; pulse?: boolean; quiet?: boolean }
/** An impulse on the backdrop since host clock `t` (s). */
export interface Wave extends Impulse { t: number }

/** Surfaces answer from this power on: a weaker impulse (a slider step) only runs over the backdrop. */
export const CARD_POWER = 0.18;
/** px/s an impulse travels to the other cards: Blueprint's re-inking front 900, Atelier's and Hardware's wave 1100. */
export const cardSpeed = (t: KitTokens) => (t.backdrop === 'grid' ? 900 : 1100);

/** Seconds until an impulse reaches `r`: from its point to the nearest point of `r`, at `speed` px/s; 0 inside it. */
export function reachIn(i: Pick<Impulse, 'x' | 'y'>, r: Rect, speed: number) {
  const dx = Math.max(r.x - i.x, 0, i.x - r.x - r.w), dy = Math.max(r.y - i.y, 0, i.y - r.y - r.h);
  return Math.hypot(dx, dy) / speed;
}

// Per pattern: the wave's radius at its start (px) and speed (px/s), and how long it lives (s).
const RING = { dots: [36, 560], grid: [14, 900], metal: [20, 1100] } as const;
const reach = (p: number) => 110 + 1000 * p; // grid: the front goes this far
/** Seconds a wave stays on `pattern`; 0: the pattern draws none. */
export function waveLife(pattern: KitTokens['backdrop'], power: number) {
  return pattern === 'dots' ? 1.7 : pattern === 'metal' ? 1.5 : pattern === 'grid' ? (reach(power) - 14) / 900 : 0;
}

/** The waves alive at host clock `now` over what drawBackdrop painted; `modules`: the cards the metal's traces go around. */
export function drawWaves(ctx: CanvasRenderingContext2D, tokens: KitTokens, view: BackdropView, waves: readonly Wave[], now: number, modules: readonly Rect[] = []) {
  const pattern = tokens.backdrop;
  if (tokens.bg === undefined || !pattern) return;
  const ink = tokens.backdropInk ?? 0xff000000, accent = tokens.chart?.[0] ?? ink; // chart1 is the accent in all three kits (KIT.md)
  ctx.save();
  for (const w of waves) {
    const age = now - w.t;
    if (age < 0 || age >= waveLife(pattern, w.power)) continue;
    const r = RING[pattern][0] + RING[pattern][1] * age, color = w.kind === 'ui' ? ink : accent;
    const c = { ...w, x: w.x - (view.left ?? 0), y: w.y - view.top }; // in the view
    if (pattern === 'dots') dotRing(ctx, c, r, w.power * (1 - age / 1.7) ** 2, color, view);
    else if (pattern === 'grid') front(ctx, c, r, w.power * (1 - r / reach(w.power)) ** 1.5, color, view);
    else surge(ctx, c, r, Math.min(Math.max(w.power * 1.5, 0.12), 1) * (1 - age / 1.5) ** 1.6, color, view, modules);
  }
  ctx.restore();
}

// Atelier: the micro-dots in a band around the ring light up and give way outward (a gaussian 110 px each side).
function dotRing(ctx: CanvasRenderingContext2D, { x, y, kind }: Wave, r: number, a: number, color: number, { w, h, top }: BackdropView) {
  const R = r + 110, y0 = dotRow(top);
  for (let j = Math.max(0, Math.ceil((y - R - y0) / DOT)), by; (by = y0 + j * DOT) < Math.min(h, y + R); j++) {
    for (let i = Math.max(0, Math.ceil((x - R - DOT / 2) / DOT)), bx; (bx = DOT / 2 + i * DOT) < Math.min(w, x + R); i++) {
      const ux = bx - x, uy = by - y, d = Math.hypot(ux, uy) || 1, band = d - r;
      const s = Math.abs(band) < 110 ? Math.exp((-band * band) / 4200) * a : 0;
      const g = Math.min(1, s * (kind === 'ui' ? 0.9 : 1.2));
      if (g < 0.04) continue;
      const size = 1.5 + 1.7 * g, X = bx + (ux / d) * s * 10, Y = by + (uy / d) * s * 10;
      ctx.fillStyle = argb(color, kind === 'ui' ? 0.5 * g : 0.15 + 0.75 * g);
      ctx.fillRect(X - size / 2, Y - size / 2, size, size);
    }
  }
}

// Blueprint: the grid lines inside the ring are inked again: wet at the front (10 px), drying behind it (46 px), and the
// front itself as a hairline circle.
function front(ctx: CanvasRenderingContext2D, { x, y }: Wave, r: number, a: number, color: number, view: BackdropView) {
  ctx.fillStyle = argb(color, Math.min(0.8, a * 1.3));
  ctx.beginPath();
  ring(ctx, x, y, r, r - 10, view);
  ctx.fill();
  ctx.fillStyle = argb(color, Math.min(0.4, a * 0.42));
  ctx.beginPath();
  ring(ctx, x, y, r - 10, r - 56, view);
  ctx.fill();
  ctx.strokeStyle = argb(color, Math.min(0.5, a * 0.7));
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 2 * Math.PI);
  ctx.stroke();
}

/** Into the current path: the 1 px grid lines (scene coordinates, as drawBackdrop's) between radii r0 and r1. */
function ring(ctx: CanvasRenderingContext2D, cx: number, cy: number, r1: number, r0: number, { w, h, top, left = 0 }: BackdropView) {
  r0 = Math.max(0, r0);
  const span = (d: number) => [Math.sqrt(Math.max(0, r1 * r1 - d * d)), Math.abs(d) < r0 ? Math.sqrt(r0 * r0 - d * d) : 0] as const;
  for (let j = Math.ceil((cy - r1 + top) / GRID), y; (y = j * GRID - top) <= Math.min(h, cy + r1); j++) {
    if (y < -1) continue;
    const [a, b] = span(y - cy);
    if (b) { ctx.rect(cx - a, y, a - b, 1); ctx.rect(cx + b, y, a - b, 1); } else ctx.rect(cx - a, y, 2 * a, 1);
  }
  for (let i = Math.ceil((cx - r1 + left) / GRID), x; (x = i * GRID - left) <= Math.min(w, cx + r1); i++) {
    if (x < -1) continue;
    const [a, b] = span(x - cx);
    if (b) { ctx.rect(x, cy - a, 1, a - b); ctx.rect(x, cy + b, 1, a - b); } else ctx.rect(x, cy - a, 1, 2 * a);
  }
}

// Hardware: a surge runs down the traces around the modules, a bright band 90 px behind the front.
function surge(ctx: CanvasRenderingContext2D, { x, y }: Wave, r: number, a: number, color: number, view: BackdropView, modules: readonly Rect[]) {
  if (!modules.length) return;
  const r0 = Math.max(0, r - 90), r1 = r + 16, g = ctx.createRadialGradient(x, y, r0, x, y, r1);
  g.addColorStop(0, argb(color, 0));
  g.addColorStop(((r - r0) / (r1 - r0)) * 0.96, argb(color, a));
  g.addColorStop(1, argb(color, 0));
  tracePath(ctx, modules, view, 0);
  ctx.strokeStyle = g;
  ctx.lineWidth = 5;
  ctx.globalAlpha = 0.22;
  ctx.stroke();
  ctx.lineWidth = 1.5;
  ctx.globalAlpha = 1;
  ctx.stroke();
}
