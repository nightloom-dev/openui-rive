# LineChart

A single-metric instrument display in two modes: `scope` renders an oscilloscope with a phosphor beam, while `bars` renders an LED bar-graph analyzer with peak hold.

```js
var chart = Hardware.LineChart(el, {
  data: [48792, 50988, 53282 /* … */],
  labels: ['Now', '1 mo', '2 mo' /* … */],
  domain: [0, 200000],    // derived from data when omitted
  ticks: 4, xTicks: 5, height: 330,
  prefix: '$', group: ',', point: '.',
  mode: 'scope',          // 'scope' | 'bars'
  comet: true,            // pulse every 2.6 s; set false to trigger manually
  label: 'Revenue forecast'
});
chart.set(next);                                    // same length: beam sweeps the new curve
chart.set(clients, null, { domain: [0, 6000], prefix: '' });   // switch metric and axis together
chart.fire(1100, function () { chart.set(fresh); });           // pulse delivers a new value
chart.mark(6);                                      // persistent cursor on a point; null clears
chart.setMode('bars');                              // screen warms up again in the new mode
chart.replay();                                     // power on again
```

## Screen inputs

- A container spanning the available width; height comes from the `height` option. The component draws the glass, graticule, and axis labels itself.
- A numeric array and a matching array of labels used on both the X-axis and the cursor flag.
- `label` naming the metric.
- Heading and tabs above the display: `Text` and `Hardware.Tabs`. Mode switcher: a toggle lever.

## Rules

- One metric per screen. Compare two metrics with two side-by-side screens or tabs.
- The beam, LED bars, and pulse are always `accent`. Cursors and readout flags use `ink`.
- Fix `domain` when data updates live so the graticule holds still.
- When values stream in, set `comet: false` and trigger pulses yourself with `chart.fire(ms, done)`, applying the value inside `done`.
- Use `scope` for curve shape and trend; use `bars` for discrete levels (values quantize to rows, default 16 via `rows`, while the cursor shows the exact value).
- Grid: 3–4 horizontal lines. Keep Y-axis labels short: `$50k`, `1.2M`.
- For archived periods with no live updates, set `pulse: false`.
- The screen is a canvas: text inside is non-selectable, and screen readers get the description via `aria-label`.

## Four states

| | |
| --- | --- |
| Rest | An LED breathes at the final point of the trace. With `comet` enabled, a faint white pulse runs along the curve every 2.6 s. In `bars` mode, rest is still. |
| Cursor | A vertical cursor snaps to the nearest point with zero lag, marks the trace, and carries a top flag showing label and exact value. `mark()` adds a second persistent cursor with an axis triangle. Display glass catches overhead lamp glint. |
| Data | Scope: a single update sweeps the beam left-to-right over 0.5 s while the previous curve decays like phosphor (420 ms). Updates faster than 140 ms draw immediately, leaving up to seven decaying phosphor trails. Curve overshoot clips 12 px outside the plot box. `fire()` sweeps a pulse along the curve over 1.1 s and flashes the final point. Bars: rise rapidly (90 rows/s) and decay slowly (16 rows/s); peaks hold for 650 ms with faint shimmer before falling at 24 rows/s²; columns update left-to-right. |
| Birth | Screen flickers through a 0.6 s warm-up, the beam sweeps the curve in 0.9 s, then the final-point LED lights. Bars climb from zero in sequence. |

Under Reduce Motion, the screen renders settled immediately with no pulses or afterglow.
