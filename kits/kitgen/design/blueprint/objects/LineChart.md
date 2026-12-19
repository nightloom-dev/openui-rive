# LineChart

A single-metric line chart rendered as a technical plot: axes and ticks draw first, then the pen plots the polyline left to right; each new revision lands over the dotted trace of the previous one.

```js
var chart = Blueprint.LineChart(el, {
  data: [48792, 50988, 53282 /* … */],
  labels: ['Now', '1 mo', '2 mo' /* … */],
  domain: [0, 200000],    // derived from data when omitted
  ticks: 4, xTicks: 5, height: 330,
  prefix: '$', group: ',', point: '.',
  comet: true,            // pen pass every 2.6 s; set false to trigger manually
  label: 'Revenue forecast'
});
chart.set(next);                                    // same length: vertices move, prior line stays as revision
chart.set(clients, null, { domain: [0, 6000], prefix: '' });   // different metric: scale snaps, pen redraws line
chart.fire(1100, function () { chart.set(fresh); });           // pen pass delivers a new value
chart.mark(6);                                      // persistent marker on a point; null clears
chart.replay();                                     // redraw from scratch: axes, then line
```

## Screen inputs

- A container spanning the available width; height comes from the `height` option.
- A numeric array and a matching array of labels used on both the X-axis and the crosshair axis readout.
- `label` naming the metric.
- Heading and tabs above the chart: `Text` and `Blueprint.Tabs`.

## Rules

- One line per chart. Compare two metrics with two side-by-side charts or tabs. Comparison against the prior state is built in via revision lines.
- The line, vertices, hatching, and locator rings are always `accent`. External selection markers, axes, and dimension lines use `ink`.
- The line is a true polyline: vertices sit directly on data points and are marked with crosses. Do not smooth it into splines.
- Fix `domain` when data updates live so axes stay still while vertices move.
- When values stream in, set `comet: false` and trigger pen passes yourself with `chart.fire(ms, done)`, applying the value inside `done` so the pass delivers real data.
- Grid: 3–4 dotted horizontal construction lines. No vertical lines except the crosshair and marker.
- Keep Y-axis labels short: `$50k`, `1.2M`. Exact readings sit along the vertical dimension line.
- Set `revision: false` where a prior curve would add noise; set `pulse: false` for archived ranges.

## Four states

- Rest: ticked axes, polyline with crossed vertices, 45° hatching beneath it, and a dot on the final value. With a marker set: a diamond on the vertex, dashed drop line to the axis, and crawling selection frame around the diamond.
- Cursor: probe snaps to the nearest vertex and launches a locator ring. The crosshair tags both axes with `ink` badges (X label and Y value). A ticked dimension line rises from the X-axis to the vertex alongside the exact value. The portion of the line to the right turns dashed.
- Data: each vertex rides a stiff spring (`plot` 420 / 38) staggered 16 ms after its left neighbor, with zero overshoot. The line turns wet (thicker and brighter) and dries over 0.9 s. The prior line lingers as a dotted revision captured at gesture start, fading over 0.9 s half a second after the final change. Any vertex moving more than 2 px emits a locator ring on landing. `fire()` sweeps a wet segment along the line, emitting two locator rings from the final point and calling `done`.
- Birth: in a single stroke covering the first 30% of duration, the pen draws the Y-axis top-down and the X-axis left-to-right; ticks and labels appear as it passes, followed by horizontal construction lines. Then the pen draws the polyline left-to-right as hatching opens underneath and each vertex emits a locator ring. Total duration: 1 s.

Line overshoot clips to the plot region with 12 px margin. `mark()` snaps between points, emitting a white locator ring. Under Reduce Motion, the chart renders settled immediately with no pen passes or locator rings.
