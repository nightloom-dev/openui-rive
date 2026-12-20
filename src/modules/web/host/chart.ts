// `Chart` (ADR-0013, ADR-0019): bars, lines and areas drawn with Canvas 2D into the rect of the node. Axes, labels and the
// legend are ordinary nodes; this draws only the plot. The host layer and the debug renderer both call `drawChart`.
import type { ChartPayload, Rect } from '../../../contracts';

type Ctx = CanvasRenderingContext2D;

/** Series colours when the kit has no `chart1…chart6`: mid-tone, luminance 0.10…0.30, so 3:1 on white and on black. */
export const CHART_COLORS: readonly number[] = [0xff2f6fed, 0xffd9480f, 0xff2b8a3e, 0xff9c36b5, 0xffb07400, 0xff0b7285];

const AREA_ALPHA = 0.28;
const LINE_WIDTH = 2;
const GROUP_FILL = 0.7; // share of a category slot the bars of its group take

export const argb = (c: number, alpha = 1) => `rgba(${(c >> 16) & 255},${(c >> 8) & 255},${c & 255},${(((c >>> 24) & 255) / 255) * alpha})`;

/** Monotone cubic (Fritsch–Carlson) tangents: the curve never leaves the range of its data. */
function tangents(p: readonly (readonly [number, number])[]): number[] {
  const n = p.length;
  const d = p.slice(1).map((q, i) => (q[1] - p[i]![1]) / (q[0] - p[i]![0]));
  const m = p.map((_, i) => (i === 0 ? d[0]! : i === n - 1 ? d[n - 2]! : d[i - 1]! * d[i]! <= 0 ? 0 : (d[i - 1]! + d[i]!) / 2));
  d.forEach((s, i) => {
    if (s === 0) { m[i] = m[i + 1] = 0; return; }
    const a = m[i]! / s, b = m[i + 1]! / s, h = Math.hypot(a, b);
    if (h > 3) { m[i] = (3 * a * s) / h; m[i + 1] = (3 * b * s) / h; }
  });
  return m;
}

/** Path through `pts` (one run without gaps). */
function trace(ctx: Ctx, pts: readonly (readonly [number, number])[], shape: 'natural' | 'linear' | 'step') {
  ctx.moveTo(...pts[0]!);
  if (shape === 'natural' && pts.length > 2) {
    const m = tangents(pts);
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1]!, [x1, y1] = pts[i]!, dx = (x1 - x0) / 3;
      ctx.bezierCurveTo(x0 + dx, y0 + m[i - 1]! * dx, x1 - dx, y1 - m[i]! * dx, x1, y1);
    }
  } else {
    for (let i = 1; i < pts.length; i++) {
      if (shape === 'step') ctx.lineTo(pts[i]![0], pts[i - 1]![1]);
      ctx.lineTo(...pts[i]!);
    }
  }
}

/** Draws `chart` in `rect` (units of the context). `colors`: series `i` takes `colors[i mod n]`. */
export function drawChart(ctx: Ctx, chart: ChartPayload, rect: Rect, colors: readonly number[] = CHART_COLORS): void {
  const n = chart.labels.length;
  const { series } = chart;
  if (!n || !series.length || !colors.length) return;
  const stacked = chart.kind === 'bar' && chart.variant === 'stacked';
  const horizontal = chart.kind === 'bar' && !!chart.horizontal;
  const at = (s: number, i: number) => chart.series[s]!.values[i] ?? null;
  // Value range, always holding 0 (the baseline).
  let lo = 0, hi = 0;
  for (let i = 0; i < n; i++) {
    let pos = 0, neg = 0;
    series.forEach((_, s) => {
      const v = at(s, i);
      if (v === null) return;
      if (stacked) { if (v >= 0) pos += v; else neg += v; } else { pos = Math.max(pos, v); neg = Math.min(neg, v); }
    });
    hi = Math.max(hi, pos);
    lo = Math.min(lo, neg);
  }
  if (hi === lo) hi = lo + 1;
  // Category axis `c` in [0, n] and value axis `v` map onto the rect; a horizontal bar chart swaps x and y.
  const cat = (c: number) => (horizontal ? rect.y + (c / n) * rect.h : rect.x + (c / n) * rect.w);
  const val = (v: number) => (horizontal ? rect.x + ((v - lo) / (hi - lo)) * rect.w : rect.y + rect.h - ((v - lo) / (hi - lo)) * rect.h);
  const box = (c0: number, c1: number, v0: number, v1: number): [number, number, number, number] => {
    const a = cat(c0), b = cat(c1), p = val(v0), q = val(v1);
    return horizontal ? [Math.min(p, q), a, Math.abs(q - p), b - a] : [a, Math.min(p, q), b - a, Math.abs(q - p)];
  };
  const colour = (s: number) => colors[s % colors.length]!;

  ctx.save();
  if (chart.kind === 'bar') {
    const slot = (1 - GROUP_FILL) / 2;
    const per = stacked ? 1 : series.length;
    series.forEach((_, s) => {
      ctx.fillStyle = argb(colour(s));
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const v = at(s, i);
        if (v === null) continue;
        const c0 = i + slot + (stacked ? 0 : (s * GROUP_FILL) / per);
        const c1 = c0 + GROUP_FILL / per;
        let from = 0;
        if (stacked) for (let t = 0; t < s; t++) { const u = at(t, i); if (u !== null && u >= 0 === v >= 0) from += u; }
        ctx.rect(...box(c0, c1, from, from + v));
      }
      ctx.fill();
    });
  } else {
    const shape = chart.variant === 'linear' || chart.variant === 'step' ? chart.variant : 'natural';
    const base = val(0);
    series.forEach((_, s) => {
      // A null value splits the series into runs.
      const runs: [number, number][][] = [[]];
      for (let i = 0; i < n; i++) {
        const v = at(s, i);
        if (v === null) runs.push([]);
        else runs.at(-1)!.push([cat(i + 0.5), val(v)]);
      }
      for (const run of runs) {
        if (!run.length) continue;
        if (chart.kind === 'area') {
          ctx.fillStyle = argb(colour(s), AREA_ALPHA);
          ctx.beginPath();
          trace(ctx, run, shape);
          ctx.lineTo(run.at(-1)![0], base);
          ctx.lineTo(run[0]![0], base);
          ctx.closePath();
          ctx.fill();
        }
        ctx.strokeStyle = argb(colour(s));
        ctx.lineWidth = LINE_WIDTH;
        ctx.lineJoin = ctx.lineCap = 'round';
        ctx.beginPath();
        trace(ctx, run, shape);
        ctx.stroke();
      }
    });
  }
  ctx.restore();
}
