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

/** Value range (always holding 0, the baseline) and the maps of categories and values onto `rect`. */
function scales(chart: ChartPayload, rect: Rect) {
  const n = chart.labels.length;
  const { series } = chart;
  const stacked = chart.kind === 'bar' && chart.variant === 'stacked';
  const horizontal = chart.kind === 'bar' && !!chart.horizontal;
  const at = (s: number, i: number) => chart.series[s]!.values[i] ?? null;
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
  return { n, series, stacked, horizontal, at, cat, val };
}

/** Draws `chart` in `rect` (units of the context). `colors`: series `i` takes `colors[i mod n]`. */
export function drawChart(ctx: Ctx, chart: ChartPayload, rect: Rect, colors: readonly number[] = CHART_COLORS): void {
  if (!chart.labels.length || !chart.series.length || !colors.length) return;
  const { n, series, stacked, horizontal, at, cat, val } = scales(chart, rect);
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

/** Morph (ADR-0019 §5) between two charts of one key: same shape, no gaps, vertical bars or curves. */
export function canMorph(a: ChartPayload, b: ChartPayload): boolean {
  const ok = (c: ChartPayload) => !c.horizontal && c.series.every((s) => s.values.every((v) => v !== null));
  return ok(a) && ok(b) && a.labels.length === b.labels.length && a.series.length === b.series.length && a.labels.length > 0;
}

/** One point (series × category) as bar, line vertex and fill: `top` is the bar top and the vertex, `w` the bar width. */
type Dot = { x: number; top: number; bottom: number; w: number };

function dots(chart: ChartPayload, rect: Rect): Dot[][] {
  const { n, series, stacked, at, cat, val } = scales(chart, rect);
  const bar = chart.kind === 'bar';
  const per = stacked ? 1 : series.length;
  const slot = (1 - GROUP_FILL) / 2;
  return series.map((_, s) =>
    Array.from({ length: n }, (_, i) => {
      const v = at(s, i)!;
      if (!bar) return { x: cat(i + 0.5), top: val(v), bottom: val(v), w: 0 };
      let from = 0;
      if (stacked) for (let t = 0; t < s; t++) { const u = at(t, i)!; if (u >= 0 === v >= 0) from += u; }
      const c0 = i + slot + (stacked ? 0 : (s * GROUP_FILL) / per);
      const c1 = c0 + GROUP_FILL / per;
      return { x: cat((c0 + c1) / 2), top: val(from + v), bottom: val(from), w: cat(c1) - cat(c0) };
    }),
  );
}

/**
 * Draws the frame `t` (0 = `from`, 1 = `to`, a spring may overshoot) of a morph; `canMorph(from, to)` holds.
 * Each point goes from the bar top to the curve vertex; the bar body narrows to nothing for `line` and `area` and fades
 * into the fill of `area`; the line fades in over bars. The curve shape is that of the target (the source if the target is a bar).
 */
export function drawChartMorph(ctx: Ctx, from: ChartPayload, to: ChartPayload, t: number, rect: Rect, colors: readonly number[] = CHART_COLORS): void {
  if (!colors.length) return;
  const a = dots(from, rect), b = dots(to, rect);
  const mix = (x: number, y: number) => x + (y - x) * t;
  const unit = (x: number) => Math.min(1, Math.max(0, x));
  const alpha = (k: ChartPayload['kind'], what: 'bar' | 'fill' | 'line') => (what === 'bar' ? +(k === 'bar') : what === 'fill' ? +(k === 'area') * AREA_ALPHA : +(k !== 'bar'));
  const lerp = (what: 'bar' | 'fill' | 'line') => unit(mix(alpha(from.kind, what), alpha(to.kind, what)));
  const shapeOf = (c: ChartPayload) => (c.variant === 'linear' || c.variant === 'step' ? c.variant : 'natural');
  const shape = to.kind === 'bar' ? shapeOf(from) : shapeOf(to);
  const base = mix(scales(from, rect).val(0), scales(to, rect).val(0));
  ctx.save();
  a.forEach((row, s) => {
    const pts = row.map((d, i) => {
      const e = b[s]![i]!;
      return { x: mix(d.x, e.x), top: mix(d.top, e.top), bottom: mix(d.bottom, e.bottom), w: mix(d.w, e.w) };
    });
    const c = colors[s % colors.length]!;
    if (lerp('bar') > 0) {
      ctx.fillStyle = argb(c, lerp('bar'));
      ctx.beginPath();
      for (const p of pts) if (p.w > 0) ctx.rect(p.x - p.w / 2, Math.min(p.top, p.bottom), p.w, Math.abs(p.bottom - p.top));
      ctx.fill();
    }
    const line: [number, number][] = pts.map((p) => [p.x, p.top]);
    if (lerp('fill') > 0) {
      ctx.fillStyle = argb(c, lerp('fill'));
      ctx.beginPath();
      trace(ctx, line, shape);
      ctx.lineTo(line.at(-1)![0], base);
      ctx.lineTo(line[0]![0], base);
      ctx.closePath();
      ctx.fill();
    }
    if (lerp('line') > 0) {
      ctx.strokeStyle = argb(c, lerp('line'));
      ctx.lineWidth = LINE_WIDTH;
      ctx.lineJoin = ctx.lineCap = 'round';
      ctx.beginPath();
      trace(ctx, line, shape);
      ctx.stroke();
    }
  });
  ctx.restore();
}
