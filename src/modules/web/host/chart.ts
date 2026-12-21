// `Chart` (ADR-0013, ADR-0019): bars, lines and areas drawn with Canvas 2D into the rect of the node. Axes, labels and the
// legend are ordinary nodes; this draws only the plot. The host layer and the debug renderer both call `drawChart`.
import type { ChartPayload, KitTokens, Rect } from '../../../contracts';

type Ctx = CanvasRenderingContext2D;

/** Series colours when the kit has no `chart1…chart6`: mid-tone, luminance 0.10…0.30, so 3:1 on white and on black. */
export const CHART_COLORS: readonly number[] = [0xff2f6fed, 0xffd9480f, 0xff2b8a3e, 0xff9c36b5, 0xffb07400, 0xff0b7285];

const AREA_ALPHA = 0.28;
const LINE_WIDTH = 2;
// Kit style (ADR-0021 п.4). ponytail: one neutral grid ink and fixed sizes for every kit; kit tokens for them if a kit needs its own.
const LINE_FILL = 0.16; // the kit's fill under a `line`: lighter than the body of an `area`
const HATCH_BOOST = 1.5; // a 1 px hatch line every HATCH_STEP px covers a sixth of the fill: stronger alpha than a flat fill
const HATCH_STEP = 6;
const GRID_INK = 'rgba(128,128,128,0.45)'; // mid grey: reads on light and dark cards
const GRID_LINES = 4; // at a quarter, half, three quarters and the top of the value range
const DASH: Record<NonNullable<KitTokens['chartGrid']>, number[]> = { dashed: [2, 4], dotted: [1, 5] };
const DOT_R = 3.5; // the mark on the last value of a series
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

/** The kit's look of the plot (ADR-0021 п.4): fill under the lines, grid; a kit with either also marks the last value of
 * each line. Absent fields: the plain look of ADR-0019. */
export type ChartStyle = Pick<KitTokens, 'chartArea' | 'chartGrid'>;

/** Fill from a run down (or up) to the baseline `base` at `alpha`: flat, a gradient from the far end of the run to nothing,
 * or a 45° hatch anchored to `rect`. */
function fillUnder(ctx: Ctx, run: readonly (readonly [number, number])[], shape: 'natural' | 'linear' | 'step', base: number, c: number, alpha: number, rect: Rect, area?: ChartStyle['chartArea']) {
  ctx.beginPath();
  trace(ctx, run, shape);
  ctx.lineTo(run.at(-1)![0], base);
  ctx.lineTo(run[0]![0], base);
  ctx.closePath();
  if (area === 'hatch') {
    const ys = [base, ...run.map((p) => p[1])], top = Math.min(...ys), bottom = Math.max(...ys);
    const x0 = run[0]![0], x1 = run.at(-1)![0], step = HATCH_STEP * Math.SQRT2, o = rect.x + rect.y;
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = argb(c, Math.min(1, alpha * HATCH_BOOST));
    ctx.lineWidth = 1;
    ctx.beginPath();
    // lines x + y = k, rising to the right, k on a grid from the rect's corner: the hatch moves with the chart
    for (let k = o + Math.floor((x0 + top - o) / step) * step; k <= x1 + bottom; k += step) {
      ctx.moveTo(k - bottom, bottom);
      ctx.lineTo(k - top, top);
    }
    ctx.stroke();
    ctx.restore();
    return;
  }
  if (area === 'gradient') {
    const far = run.reduce((f, p) => (Math.abs(p[1] - base) > Math.abs(f - base) ? p[1] : f), base);
    const g = ctx.createLinearGradient(0, far, 0, base);
    g.addColorStop(0, argb(c, alpha));
    g.addColorStop(1, argb(c, 0));
    ctx.fillStyle = g;
  } else ctx.fillStyle = argb(c, alpha);
  ctx.fill();
}

/** The kit's grid: GRID_LINES lines across the value axis, evenly in `rect` (the baseline edge has the axis). */
function grid(ctx: Ctx, rect: Rect, horizontal: boolean, kind?: ChartStyle['chartGrid']) {
  if (!kind) return;
  ctx.save();
  ctx.strokeStyle = GRID_INK;
  ctx.lineWidth = 1;
  ctx.lineCap = 'butt';
  ctx.setLineDash(DASH[kind]);
  ctx.beginPath();
  for (let k = 1; k <= GRID_LINES; k++) {
    if (horizontal) {
      const x = rect.x + (rect.w * k) / GRID_LINES;
      ctx.moveTo(x, rect.y);
      ctx.lineTo(x, rect.y + rect.h);
    } else {
      const y = rect.y + rect.h - (rect.h * k) / GRID_LINES;
      ctx.moveTo(rect.x, y);
      ctx.lineTo(rect.x + rect.w, y);
    }
  }
  ctx.stroke();
  ctx.restore();
}

const marked = (style: ChartStyle) => !!(style.chartArea || style.chartGrid);

/** The mark on the last value of a series. */
function dot(ctx: Ctx, [x, y]: readonly [number, number], c: number, alpha = 1) {
  ctx.fillStyle = argb(c, alpha);
  ctx.beginPath();
  ctx.arc(x, y, DOT_R, 0, 2 * Math.PI);
  ctx.fill();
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

/** Draws `chart` in `rect` (units of the context). `colors`: series `i` takes `colors[i mod n]`; `style`: the kit's look. */
export function drawChart(ctx: Ctx, chart: ChartPayload, rect: Rect, colors: readonly number[] = CHART_COLORS, style: ChartStyle = {}): void {
  if (!chart.labels.length || !chart.series.length || !colors.length) return;
  const { n, series, stacked, horizontal, at, cat, val } = scales(chart, rect);
  const box = (c0: number, c1: number, v0: number, v1: number): [number, number, number, number] => {
    const a = cat(c0), b = cat(c1), p = val(v0), q = val(v1);
    return horizontal ? [Math.min(p, q), a, Math.abs(q - p), b - a] : [a, Math.min(p, q), b - a, Math.abs(q - p)];
  };
  const colour = (s: number) => colors[s % colors.length]!;

  ctx.save();
  grid(ctx, rect, horizontal, style.chartGrid);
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
    const fill = chart.kind === 'area' ? AREA_ALPHA : style.chartArea ? LINE_FILL : 0;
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
        if (fill) fillUnder(ctx, run, shape, base, colour(s), fill, rect, style.chartArea);
        ctx.strokeStyle = argb(colour(s));
        ctx.lineWidth = LINE_WIDTH;
        ctx.lineJoin = ctx.lineCap = 'round';
        ctx.beginPath();
        trace(ctx, run, shape);
        ctx.stroke();
      }
      const last = runs.findLast((r) => r.length)?.at(-1);
      if (last && marked(style)) dot(ctx, last, colour(s));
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
 * Draws the frame `t` (0 = `from`, 1 = `to`, a spring may overshoot) of a morph; without `canMorph(from, to)` (a
 * horizontal bar, a gap, another shape) it draws `to` as is. Each point goes from the bar top to the curve vertex; the
 * bar body narrows to nothing for `line` and `area` and fades into the fill of `area`; the line fades in over bars. The
 * curve shape is that of the target (the source if the target is a bar).
 */
export function drawChartMorph(ctx: Ctx, from: ChartPayload, to: ChartPayload, t: number, rect: Rect, colors: readonly number[] = CHART_COLORS, style: ChartStyle = {}): void {
  if (!canMorph(from, to)) return drawChart(ctx, to, rect, colors, style);
  if (!colors.length) return;
  const a = dots(from, rect), b = dots(to, rect);
  const mix = (x: number, y: number) => x + (y - x) * t;
  const unit = (x: number) => Math.min(1, Math.max(0, x));
  const fill = (k: ChartPayload['kind']) => (k === 'area' ? AREA_ALPHA : k === 'line' && style.chartArea ? LINE_FILL : 0);
  const alpha = (k: ChartPayload['kind'], what: 'bar' | 'fill' | 'line') => (what === 'bar' ? +(k === 'bar') : what === 'fill' ? fill(k) : +(k !== 'bar'));
  const lerp = (what: 'bar' | 'fill' | 'line') => unit(mix(alpha(from.kind, what), alpha(to.kind, what)));
  const shapeOf = (c: ChartPayload) => (c.variant === 'linear' || c.variant === 'step' ? c.variant : 'natural');
  const shape = to.kind === 'bar' ? shapeOf(from) : shapeOf(to);
  const base = mix(scales(from, rect).val(0), scales(to, rect).val(0));
  ctx.save();
  grid(ctx, rect, false, style.chartGrid); // canMorph: vertical bars or curves only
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
    if (lerp('fill') > 0) fillUnder(ctx, line, shape, base, c, lerp('fill'), rect, style.chartArea);
    if (lerp('line') > 0) {
      ctx.strokeStyle = argb(c, lerp('line'));
      ctx.lineWidth = LINE_WIDTH;
      ctx.lineJoin = ctx.lineCap = 'round';
      ctx.beginPath();
      trace(ctx, line, shape);
      ctx.stroke();
      if (marked(style)) dot(ctx, line.at(-1)!, c, lerp('line'));
    }
  });
  ctx.restore();
}
