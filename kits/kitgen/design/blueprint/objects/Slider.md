# Slider

A caliper slider: a fixed jaw at zero, a moving jaw at the value, an amber measured span between them, and an angled callout leader displaying the reading.

```js
var s = Blueprint.Slider(el, {
  min: 0, max: 12, step: 0.1, value: 4.5,
  suffix: '%', point: '.',
  label: 'Monthly growth, percent',      // accessible name
  bubble: true,                          // value on a callout above the jaw
  flick: true,                           // jaw can be flicked with friction slide
  onInput: function (v) { chart.set(project(v)); },   // on every step
  onChange: function (v) { save(v); }                 // when released or settled after a flick
});
s.set(6);         // programmatic, without onInput
s.set(7, true);   // programmatic with onInput: used for model patches
s.intro();        // pen draws the ruler, jaw travels out from zero
```

## Screen inputs

- An empty container spanning the available width, plus range and step. Block height is 44 px: beam, ticks, and scale numbers below.
- `label`: required so keyboard and screen-reader users have an accessible name.
- Visible label above the slider: `Text` in the `label` role. Rest readout: the callout or a `Number` to the right of the label.

## Rules

- Always keep the value visible. If a `Number` sits above the slider on the right, disable the callout (`bubble: false`) to avoid duplication.
- With the callout enabled, leave 48 px of headroom above the slider: the shelf sits 26 px above the beam.
- Choose a meaningful step: with 24 steps or fewer, each step gets a tick and the jaw snaps crisply between them. Fine steps render 25 ticks.
- Every fourth tick is major and numbered. Pick `ticks` so major ticks land on round values.
- The span from zero to the jaw is always `accent`: the slider controls live data.
- Update charts and numbers immediately inside `onInput` without throttling so the coupling feels like a single gesture.

## Keyboard

Arrow keys step by `step` (with Shift: one tenth of the range); PageUp and PageDown step by one tenth; Home and End jump to the bounds. While focused, a crawling dashed frame surrounds the jaw.

## Four states

- Rest: `line-strong` beam, ticks and scale numbers, fixed and moving jaws, amber span between them, and callout with angled leader and shelf.
- Cursor: a dashed ghost jaw sits on the nearest tick and snaps from step to step; the callout brightens.
- Data: the jaw rides a stiff spring (`snap` 900 / 56) into the new tick and locks in: its outline flashes wet and nudges the callout. Every tick the jaw passes flicks 5 px outward and settles over 0.17 s. The callout trails on a soft spring (`leader` 240 / 17), stretching the angled stem; near the right edge the shelf flips sides. The readout on the shelf flashes `accent`. On fine steps while held, the jaw tracks the cursor rigidly. When flicked, it glides under 3200 px/s² dry friction until snapping onto a tick. Impulses: weak per step (grid only), strong on release.
- Birth: `intro()` draws the beam left-to-right in 0.32 s, raising ticks and numbers as the pen passes; the moving jaw then glides out from the fixed jaw clicking past ticks; the callout draws last.

Under Reduce Motion, jaw and callout snap immediately without flicking or tick kicks.
