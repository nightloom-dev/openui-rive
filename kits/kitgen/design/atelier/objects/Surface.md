# Surface

Three levels of depth: `backdrop` with a reactive dot field spanning the screen, `card` of heavy paper for content, and `inset` for recessed cells inside a card.

```js
Atelier.Surface(page, { level: 'backdrop', field: 'viewport' });   // page background; field: true for a block, false for none
var card = Atelier.Surface(el, { level: 'card' });                 // glint: false, physics: false disable highlight and physics
Atelier.Surface(cell, { level: 'inset' });

card.hide();                 // before the model reaches the card
card.birth({ x, y });        // born from the core's current position
card.streaming(true);        // light runs around the contour while props arrive
card.patch();                // prop patch: impulse and contour light
```

Without script: `.at-backdrop`, `.at-card`, and `.at-inset` provide the static appearance.

## Screen inputs

- A container element and its content. Card padding (`space-6`) and cell padding (`space-4`) are built in.
- Layout: `Surface` does not manage grids; arrange cards yourself with a `space-4` gap.
- Stream lifecycle hooks: when the card starts streaming, when it finishes, and when a prop is patched.

## Rules

- One `backdrop` per screen, serving as the page background. For a full page use `field: 'viewport'` so the field stays fixed while dots scroll with content.
- `card` sits only on `backdrop`. Inside a card, the next level is `inset`, never a second card.
- `inset` is for recessed regions: grooves, result cells, input fields. Text inside uses `ink` and `ink-muted`.
- Do not add custom shadows, borders, or backgrounds to a card: the body, hairline border, top highlight, and two-layer shadow are already assembled.
- Do not animate cards manually: nudges, tilt, and contour light come from the impulse bus.
- On a dense grid of dozens of tiles, turn off `glint` and `physics`.

## Motion

- Field: 22 px dot grid. Dots part up to 11 px and darken around the cursor; every bus impulse travels as a ring at 560 px/s, tinted blue for data and stream events. Tapping empty backdrop also launches a ring. At rest the field breathes by 0.9 px.
- Card: rocks up to 2.6° on a brisk cursor sweep and recovers; shifts 2–8 px away from an external impulse, delayed by distance; inner content trails on a separate spring.
- Impulse origin: light runs around the card contour over 0.9 s while a brief `accent` halo appears.
- Birth: the card grows from the origin point from 60% to 100% with slight overshoot as inner content rises in sequence.
- Ambient shadow tracks the orbiting light (15 s period). Cursor border glint fades in over 360 ms; on touch screens it anchors at the tap point.
- Under Reduce Motion, the field draws once and cards stay still.
