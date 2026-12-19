# Slider

A taut-string slider: the track bends toward the pointer and rings after release, the thumb squashes with velocity, and the value swings above it in a pendulum bubble.

```js
var s = Atelier.Slider(el, {
  min: 0, max: 12, step: 0.1, value: 4.5,
  suffix: '%', point: '.',
  label: 'Monthly growth, percent',      // accessible name
  bubble: true,                          // value bubble above the thumb
  flick: true,                           // thumb can be flicked with inertia
  onInput: function (v) { chart.set(project(v)); },   // on every step
  onChange: function (v) { save(v); }                 // when released
});
s.set(6);         // programmatic, without onInput
s.set(7, true);   // programmatic with onInput: used for model patches
s.intro();        // entrance from the left edge for a freshly generated slider
```

## Screen inputs

- An empty container spanning the available width, plus range and step.
- `label`: required so keyboard and screen-reader users have an accessible name.
- Visible label above the slider: `Text` in the `label` role. Rest value: a `Number` to the right of the label or the bubble.

## Rules

- Always keep the value visible. If a `Number` sits above the slider on the right, disable the bubble (`bubble: false`) so they never collide.
- When using the bubble, leave 46 px of headroom above the slider.
- Leave 14 px of vertical clearance above and below the track so the string has room to bend.
- Choose a meaningful step: with 24 steps or fewer, each step gets a tick, the thumb snaps into detents, and the string twangs on each detent.
- Fill is always `accent`: the slider drives live data.
- Update charts and numbers immediately inside `onInput` without throttling so the coupling feels like a single gesture.

## Keyboard

Arrow keys step by `step` (with Shift: one tenth of the range); PageUp and PageDown step by one tenth; Home and End jump to the bounds.

## Motion

- String: pulls up to 6 px toward the cursor before press, bends up to 13 px while dragged, and rings for ~1 s after release (640 / 6.5).
- Thumb: stretches up to 20% along the direction of travel, grows to 1.08× when grabbed. A quick flick carries 0.14 s of velocity before settling onto a detent.
- Bubble: chases the thumb on a 120 / 14 spring and swings like a pendulum up to 24°, crossing vertical a few times.
- Ticks: rise in a wave within 28 px of the thumb and oscillate after it passes.
- Impulses: weak on each step (field only), strong on release (contour light on the card, nudge to neighbors).
- Under Reduce Motion, thumb and bubble snap immediately and the string stays straight.
