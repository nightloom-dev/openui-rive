# Dashboard

Full-screen reference example: `Slider` drives `LineChart` and `Number` live. This is a reference page, not a bundle component.

## What it demonstrates

- Single-gesture coupling: `Slider`'s `onInput` recalculates the model, then updates `chart.set(data)`, `hero.set(value, { delta })`, and result readouts. While dragged, the scope traces immediately with phosphor afterglow.
- The chart's Y-axis `domain` is fixed so the graticule holds still.
- `Number` readouts sit above the faders, so cap readouts are disabled (`bubble: false`).
- One `primary` key with `sheen`, one hero display with fixed digit count (`digits: 6`), one `display` heading.
- Results live in `inset` cells inside a module rather than nested modules.
- Unified status in two places: the "Pace nominal" tag and the module's status LED switch together from green to amber to red.
- "Reset" sets faders programmatically so the caps glide automatically like motorized faders.
- Sound is enabled via a toggle switch: `sound.prime()` inside the gesture, `sound.enable()` inside `onChange`.

Sample data: 1,284 customers at $38/month, 12-month forecast.
