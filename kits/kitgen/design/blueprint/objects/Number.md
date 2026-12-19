# Number

A number drafted as a dimension: large readouts are plotted in single-stroke glyphs, changed digits are re-inked by the pen, a ticked dimension line spans underneath, and the delta acts as a revision mark.

```js
var n = Blueprint.Number(el, {
  value: 48250.8, decimals: 2, prefix: '$', unit: '',
  group: ',', point: '.',        // defaults: ',' and '.'
  style: 'hero',                 // 'hero' | 'lg' | 'md' | 'sm'
  delta: 2.4,                    // revision mark, percent; null removes it
  emit: true, flash: true        // emit bus impulse and highlight digits under the pen
});
n.set(51200.4, { delta: 6.1 });
n.intro();                       // plot left to right for a freshly generated number
n.format({ prefix: '', suffix: '%' });
```

`plot: false` renders `hero` and `lg` in the font; `plot: true` plots any size with single-stroke glyphs. `dimension: false` omits the dimension line.

## Screen inputs

- An empty `span` and a numeric value. Formatting (separators, currency sign, unit) is configured via options rather than pre-formatted strings.
- A label above the number: a separate `Text` in the `label` role.
- Optional percentage delta; the component renders the sign and triangle automatically.

## Rules

- One `hero` per screen; `lg` in metric tiles; `md` in rows and cells; `sm` on axes.
- `hero` and `lg` use system single-stroke glyphs: digits, `− + . , : / % × $ € ₽`, and `k M B`. Other prefix or suffix characters render in the font; verify they sit comfortably beside plotted figures.
- `prefix` and `suffix` share the digit size (`$`, `%`). `unit` is smaller, uppercase, and muted (`MO`, `USD`).
- The fractional part is muted to `ink-muted`.
- Call `set()` only when data actually changes. No decorative redraws.
- Set `emit: false` on utility readouts (chart dimension readouts, control readouts): only real data speaks on the bus.
- Set `flash: false` when the number updates directly under the pointer: the pen still draws, without accent flash.
- On narrow screens, scale `hero` yourself: `font-size: clamp(32px, 10.4vw, 56px)`. The revision mark wraps underneath when space is tight.
- The number is not text-selectable; screen readers get the formatted value via `aria-label`.

## Four states

- Rest: glyphs in `ink`, underlined across their exact width by a dimension line with extension ticks and 45° end marks.
- Cursor: no hover response of its own. A number is a readout, not a control; its parent sheet responds instead.
- Data: each new digit appears immediately in `pencil` so the reading stays legible at every frame. The pen inks it in `accent` over 90–230 ms according to stroke length, staggered 28 ms per place from the least significant digit. The old digit stays for 0.42 s as a dashed ghost. Inked digits dry to `ink` over 0.7 s. The dimension line flashes wet and snaps to the new width if changed. The revision triangle re-draws. A `data` impulse (power 0.12–0.6) enters the bus; changes over 1% re-ink the parent sheet's contour.
- Birth: `intro()` plots characters left to right at 62 ms per character with the pen on the stroke tip, then extends the dimension line from zero.

Smaller figures (`md`, `sm`) use the typeface: changed characters wipe in left-to-right over 110 ms, wet and accented, drying over 0.7 s. Under Reduce Motion, values update immediately without impulses.
