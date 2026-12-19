# LineChart

A single-metric line chart that behaves like a ribbon: it whips when new data arrives, carries a pulse to the last point, and tilts its crosshair with cursor velocity.

```js
var chart = Atelier.LineChart(el, {
  data: [48792, 50988, 53282 /* … */],
  labels: ['Now', '1 mo', '2 mo' /* … */],
  domain: [0, 200000],    // derived from data when omitted
  ticks: 4, xTicks: 5, height: 330,
  prefix: '$', group: ',', point: '.',
  comet: true,            // pulse every 2.6 s; set false to trigger manually
  label: 'Revenue forecast'
});
chart.set(next);                                    // same length: ribbon whips into place
chart.set(clients, null, { domain: [0, 6000], prefix: '' });   // switch metric and axis together
chart.fire(1100, function () { chart.set(fresh); });           // pulse delivers a new value
chart.mark(6);                                      // persistent marker on a point; null clears
chart.replay();                                     // draw from scratch
```

## Screen inputs

- A container spanning the available width; height comes from the `height` option.
- A numeric array and a matching array of labels used on both the X-axis and tooltip.
- `label` naming the metric.
- Heading and tabs above the chart: `Text` and `Atelier.Tabs`.

## Rules

- One line per chart. Compare two metrics with two side-by-side charts or tabs.
- The line, area fill, and pulse are always `accent`. An external selection marker is ink.
- Set `domain` explicitly when data updates live so the grid stays fixed while only the ribbon moves.
- When values arrive from a stream, set `comet: false` and trigger pulses yourself with `chart.fire(ms, done)`, applying the value inside `done`. That way the pulse carries real data rather than decoration.
- Grid: 3–4 horizontal lines. No vertical lines except the crosshair and marker.
- Keep Y-axis labels compact: `$50k`, `1.2M`. Exact figures belong in the tooltip.
- For archived ranges with no live updates, set `pulse: false`.

## Motion

- Birth: the line reveals left-to-right in 900 ms, followed by the final point.
- New data: each point runs its own spring (120 / 8) staggered 16 ms behind its neighbor, sending a wave left-to-right so the tail overshoots more than the start.
- Pulse: a bright segment runs down the line over 1.1 s; upon reaching the last point, a ring expands from it and the point kicks.
- Crosshair snaps to the nearest point and lags up to 18 px opposite cursor motion; the tooltip tilts with it. The line to the right dims to 30% and the readout rolls like an odometer.
- `mark()` moves between points with bounce.
- Under Reduce Motion, the chart renders immediately with no pulses.
