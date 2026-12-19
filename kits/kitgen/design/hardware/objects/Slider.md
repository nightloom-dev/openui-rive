# Slider

A mechanical fader: a weighted cap riding in a milled slot, an LED ladder along the track, and a peak-hold indicator. `knob` mode wraps the same mechanism into a rotary encoder with an LED ring.

```js
var s = Hardware.Slider(el, {
  min: 0, max: 12, step: 0.1, value: 4.5,
  suffix: '%', point: '.',
  label: 'Monthly growth, percent',      // accessible name
  bubble: true,                          // readout on the cap
  flick: true,                           // cap can be flicked with inertia
  onInput: function (v) { chart.set(project(v)); },   // on every step
  onChange: function (v) { save(v); }                 // once the cap settles
});
s.set(6);         // programmatic without onInput: cap glides like a motorized fader
s.set(7, true);   // programmatic with onInput: used for model patches
s.intro();        // calibration sweep from the bottom end on power-on

var k = Hardware.Slider(el, { mode: 'knob', min: 0, max: 150, step: 5, value: 100, label: 'Liveliness, percent' });
```

## Screen inputs

- An empty block spanning the available width, plus range and step. A rotary knob occupies 64 × 64 px.
- `label`: required so keyboard and screen-reader users have an accessible name.
- Visible label above the slider: `Text` in the `label` role. Rest readout: a `Number` beside the label (or beneath a knob) or the cap readout.

## Rules

- Always keep the value visible. If a `Number` sits above the slider, disable the cap readout (`bubble: false`). Knobs have no cap readout; always place a `Number` beside them.
- With the cap readout enabled, leave 46 px of headroom above the slider.
- Choose a meaningful step. With 24 steps or fewer (36 for knobs), each step gets a detent: the cap holds for a third of a step and clicks across. Fine steps glide smoothly.
- The LED ladder, knob ring, and cap light pipe are always `accent`: sliders drive live data.
- Update charts and numbers immediately inside `onInput` without throttling. During coasting after a flick, `onInput` fires on every step and `onChange` fires once at rest.
- Drag knobs right or up; full travel takes 200 px of hand motion. Do not use a knob when precise selection from hundreds of steps is needed — use a fader instead.

## Keyboard

Arrow keys step by `step` (with Shift: one tenth of the range); PageUp and PageDown step by one tenth; Home and End jump to the bounds. The cap glides to the new position automatically.

## Four states

| | |
| --- | --- |
| Rest | Ladder glows up to the cap at 62% brightness; cap light pipe at 30%. Nothing moves. |
| Cursor | Fader wakes up: ladder reaches 100%, light pipe 70%, and the cap readout illuminates in 50 ms. Leaving dims them back over 300 ms. |
| Data | Under hand the cap is rigid with zero lag. Clicking the slot drives the cap to the point on a 760 / 50 spring. Flicks faster than 160 px/s coast under 2000 px/s² dry friction and 4 1/s viscosity (~80 px coast from 900 px/s); end stops are rigid with 0.25 rebound. Ladder LEDs ignite in 12 ms and fade over 160 ms. Peak holds 650 ms then falls at 2600 px/s². Programmatic `set()` glides on a 260 / 27 spring. Each step emits a weak impulse; release emits a strong one (0.4). |
| Birth | Calibration sweep: cap travels from the lower stop to the target value as the LED ladder lights behind it. |

Under Reduce Motion, the cap snaps immediately, flick coasting is disabled, and peaks do not hold.
