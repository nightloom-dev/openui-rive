# Number

A mechanical readout: each digit sits on its own drum, changing digits glow in accent until they settle, and the delta chip flashes and nods its arrow.

```js
var n = Atelier.Number(el, {
  value: 48250.8, decimals: 2, prefix: '$', unit: '',
  group: ',', point: '.',        // defaults: ',' and '.'
  style: 'hero',                 // 'hero' | 'lg' | 'md' | 'sm'
  delta: 2.4,                    // delta chip percentage; null removes it
  emit: true, flash: true        // emit bus impulse and highlight changing digits
});
n.set(51200.4, { delta: 6.1 });
n.intro();                       // roll up from zero for a freshly generated number
n.format({ prefix: '', suffix: '%' });
```

## Screen inputs

- An empty `span` and a numeric value. Formatting (separators, currency sign, unit) is configured via options rather than pre-formatted strings.
- A label above the number: a separate `Text` in the `label` style.
- Optional percentage delta. The component renders the sign and arrow automatically.

## Rules

- One `hero` per screen; `lg` in metric tiles; `md` in rows and tooltips; `sm` on axes.
- `prefix` and `suffix` share the digit size (`$`, `%`). `unit` is smaller and muted (`mo`, `USD`).
- The fractional part is muted. At `md` and `sm` sizes it uses `ink-muted` to preserve legibility.
- Call `set()` only when data actually changes. No decorative spinning.
- Set `emit: false` on utility readouts (bubbles, tooltips, control readouts): only real data speaks on the bus.
- Set `flash: false` on dark backgrounds or when the number changes directly under the pointer.
- On narrow screens, scale `hero` yourself: `font-size: clamp(32px, 10.4vw, 56px)`. The delta chip wraps underneath when space is tight.
- The number is not text-selectable; the formatted value is exposed to screen readers via `aria-label`.

## Motion

- Drums: spring 240 / 15; each higher place is 10% softer and starts 28 ms later. Digits travel the shortest path, blur slightly at speed, and stretch no more than 12%.
- Changing digits turn `accent` and cool back to ink over 0.7 s after landing.
- The whole number kicks 1–4% based on change magnitude and emits a `data` impulse; changes above 1% run light around the card contour.
- Delta chip: background flashes and cools over 1.2 s, pops 14%, and the arrow nods 4 px in its direction.
- Under Reduce Motion, values update immediately without impulses.
