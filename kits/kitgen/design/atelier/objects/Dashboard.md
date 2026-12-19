# Dashboard

Full-screen reference example: `Slider` drives `LineChart` and `Number` live. This is a reference page, not a bundle component.

## What it demonstrates

- Single-gesture coupling: `Slider`'s `onInput` recalculates the model, then updates `chart.set(data)`, `hero.set(value, { delta })`, and the result numbers.
- The chart's Y-axis `domain` is fixed so the grid holds still and only the line moves.
- `Number` readouts sit above the sliders, so slider bubbles are disabled (`bubble: false`).
- One `primary` button with silk sheen, one hero number, one `display` heading.
- Results live in `inset` cells inside a card rather than nested cards.

Sample data: 1,284 customers at $38/month, 12-month forecast.
