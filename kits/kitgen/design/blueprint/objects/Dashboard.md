# Dashboard

Full-screen reference example: `Slider` drives `LineChart` and `Number` live. This is a reference page, not a bundle component.

## What it demonstrates

- Single-gesture coupling: `Slider`'s `onInput` recalculates the model, then updates `chart.set(data)`, `hero.set(value, { delta })`, and the result numbers.
- The chart's Y-axis `domain` is fixed so axes stay put, only vertices move, and the prior curve remains as a dotted revision while dragging the jaw.
- `Number` readouts sit above the sliders, so callouts are disabled (`bubble: false`).
- One `primary` button traced by the pen every 7 s, one hero number with its dimension line, one `display` heading.
- Results sit in `inset` cells inside a sheet rather than nested sheets.
- Screen margins reserve space for the rulers: `ruler` plus `space-8`.

Sample data: 1,284 customers at $38/month, 12-month forecast.
