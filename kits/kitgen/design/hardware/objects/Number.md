# Number

A seven-segment display: digits stay stationary while segment luminance changes. Segments decay more slowly than they ignite, and freshly changed digits overheat brighter.

```js
var n = Hardware.Number(el, {
  value: 48250.8, decimals: 2, prefix: '$', unit: '',
  group: ',', point: '.',        // defaults: ',' and '.'
  style: 'hero',                 // 'hero' | 'lg' | 'md' | 'sm': digit height
  digits: 5,                     // at least five integer cells so the display never resizes
  delta: 2.4,                    // delta tag, percent; null removes it
  emit: true, flash: true        // emit bus impulse and overheat changing digits
});
n.set(51200.4, { delta: 6.1 });
n.intro();                       // lamp test and count-up for a freshly powered display
n.format({ prefix: '', suffix: '%' });
```

## Screen inputs

- An empty `span` and a numeric value. Formatting (separators, currency sign, unit) is configured via options rather than pre-formatted strings.
- A label above the display: a separate `Text` in the `label` role.
- Optional percentage delta; the component renders the LED, arrow, and sign automatically.
- `digits` whenever the digit count can fluctuate: leading empty cells show unlit segments.

## Rules

- One `hero` per screen; `lg` in metric tiles; `md` in rows and beside knobs; `sm` on fader caps.
- `hero` and `lg` have their own dark-glass display `bezel`. Inside `inset`, glass is already present, so `md` and `sm` sit flush without an extra bezel.
- Custom geometry: seven beveled bars on a 60 × 100 cell slanted 5°. Never substitute another font for the digits.
- `prefix` and `suffix` glow on the glass alongside the digits (`$`, `%`). `unit` is small silkscreen (`mo`, `USD`).
- A whitespace `group` separator leaves a cell gap; any other character draws a lit separator mark. A `,` `point` draws a comma.
- Call `set()` only when data actually changes. No decorative counting.
- Set `emit: false` on utility readouts (fader cap readout, control labels): only real data speaks on the bus.
- On narrow screens, scale `hero` yourself: `font-size: clamp(30px, 9.6vw, 56px)`. The delta tag wraps underneath when space is tight.
- The display is not text-selectable; screen readers receive the formatted value via `aria-label`.

## Four states

| | |
| --- | --- |
| Rest | Lit segments shimmer by 4.5% every 2.3 s like AC mains ripple. Unlit segments remain visible on the dark glass at 5.5%. |
| Cursor | Display glass catches lamp glint within a 150 px radius. |
| Data | Each segment lights in 18 ms and decays over 200 ms, so the previous digit briefly glows through the new one. Changed digits overheat in `accent` with a 3× halo, cooling over 350 ms. Places update from least significant with a 22 ms stagger. Updates emit a `data` impulse; changes over 1% flash the module contour. The delta LED flares. |
| Birth | Lamp test: all cells display `8` for 170 ms. The counter then ramps to the target value over 0.56 s in 33 ms steps and locks in with an overheat flash. |

Under Reduce Motion, values update immediately without impulses.
