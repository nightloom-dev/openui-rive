# Surface

Three levels of depth: `backdrop` with a millimeter grid, rulers, and crosshair across the screen; `card` as a drafted sheet aligned to the grid; and `inset` for recessed cells inside a sheet.

```js
Blueprint.Surface(page, { level: 'backdrop', field: 'viewport' });   // page background; field: true for a block, false for no grid; rulers: false omits rulers
var card = Blueprint.Surface(el, { level: 'card' });                 // glint: false, physics: false, snap: false, fit: false disable individual parts
Blueprint.Surface(cell, { level: 'inset' });

card.hide();                 // before the model reaches the sheet
card.birth({ x, y });        // pen draws the sheet from the closest contour point; returns a Promise
card.streaming(true);        // crawling accent dashes while props arrive
card.patch();                // prop patch: impulse and contour re-inking
```

Without script: `.bp-backdrop`, `.bp-card`, and `.bp-inset` provide the static appearance: two-step grid, sheet contour, and dashed inset rim.

## Screen inputs

- A container element and its content. Sheet padding (`space-6`) and cell padding (`space-4`) are built in.
- Layout: `Surface` does not manage columns; arrange sheets yourself with a `space-4` gap. Keep column widths multiples of `grid` so gaps stay exact.
- Ruler margins: `ruler` plus screen margin on the left and top.
- Stream lifecycle hooks: when the sheet starts streaming, when it finishes, and when a prop is patched.

## Rules

- One `backdrop` per screen, serving as the page background. For full pages use `field: 'viewport'` so the canvas holds still while the grid scrolls with content.
- `card` sits only on `backdrop`. Inside a sheet, the next level is `inset`, never a second sheet.
- `inset` is for recessed regions: result cells, fields, groups. Text inside uses `ink` and `ink-muted`.
- Do not add custom borders, fills, or shadows to a sheet: body, contour, and registration crosses are already assembled. No shadows exist in the system.
- Do not animate sheets manually or offset them with transforms: contours are locked to the document grid.
- `birth()` returns a Promise. Write inner content after it resolves so the contour closes before anything appears inside.
- On a dense grid of dozens of tiles, turn off `glint` and `physics`.

## Four states

- Rest: 1 px `line` contour snapped to grid lines, registration crosses at corners with the contour stopping 8 px short. A calibration line sweeps across the grid every 9 s.
- Cursor: crosses brighten and rotate 15° (nearest to cursor 45°) with a crisp snap. Midpoint dimension lines display the sheet's width and height. A crawling dashed frame runs inside the contour. Sheet bounds highlight on the rulers. On touch screens the same state appears on tap and holds for 0.9 s.
- Data: the sheet where an impulse originated re-inks its contour in both directions from the event point over 0.36–0.7 s (`accent` for data and stream, `wet` for presses). Neighboring sheets reply with a dash run around their contour as the 900 px/s wavefront reaches them.
- Birth: the pen drafts the contour clockwise from the nearest point at 3000 px/s (capped at 0.9 s); crosses snap in one by one rotating from 45°; dimension lines extend; inner blocks reveal left to right with an 80 ms stagger.

## Backdrop

- Grid: 8 px minor (`grid-minor`) and 40 px major (`grid-major`) in document coordinates.
- Top and left rulers: ticks every 8 px, numerals every 80 px, cursor coordinate badge, active sheet span, amber pen marker.
- Full-canvas crosshair follows the cursor with zero latency.
- Dragging on empty backdrop draws a marquee with W and H snapped to 8 px. Releasing collapses it and emits an impulse (power 0.3–0.75 by area). Tapping empty backdrop emits a gentle ring.
- Under Reduce Motion, the grid draws once, sheets stand fully drafted, crosshair is hidden, and rulers with cursor coordinates remain.
