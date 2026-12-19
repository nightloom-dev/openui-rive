# Surface

Three levels of depth: `backdrop` is the milled chassis with routed traces beneath the screen, `card` is a cast metal module holding content, and `inset` is a recessed cell or display glass inside a module.

```js
Hardware.Surface(page, { level: 'backdrop', field: 'viewport' });   // page chassis; field: true for a block, false for no traces
var card = Hardware.Surface(el, { level: 'card', status: 'positive' });   // glint: false, physics: false disable lamp and module reactions
Hardware.Surface(cell, { level: 'inset' });

card.hide();                 // unpopulated bay before the model reaches the module
card.birth({ x, y });        // power-on: relay click, LED self-test from origin, display warm-up
card.streaming(true);        // status LED blinks as an activity indicator
card.patch();                // prop patch: impulse and contour flash
card.status('warning');      // status LED in the module corner
card.sag(0.4);               // manual voltage sag, 0…1
```

Without script: `.hw-backdrop`, `.hw-card`, and `.hw-inset` provide the static appearance.

## Screen inputs

- A container element and its content. Module padding (`space-6`) and cell padding (`space-4`) are built in.
- Layout: `Surface` does not manage grids. Place modules with an exact `space-4` gap: traces run 8 px from each edge so adjacent traces merge into one line.
- Stream lifecycle hooks: when the module starts streaming, when it finishes, and when a prop is patched.
- Optional module status: `status` on init and `card.status()` thereafter. Mirror the same status word in an inner tag.

## Rules

- One `backdrop` per screen, serving as the page background. For a full page use `field: 'viewport'`.
- `card` sits only on `backdrop`. Inside a module, the next level is `inset`, never a second module.
- `inset` is for recessed regions: result cells, fields, label-and-key rows. Text inside uses `ink` and `ink-muted`.
- Do not add custom shadows, borders, or backgrounds to a module: chamfer, brushed face, and two-layer shadow are already assembled.
- Never move modules manually. Modules never tilt or shift; voltage sag and rattle come from the impulse bus.
- The top-left corner (9 px from edges) holds the status LED. Default `space-6` padding keeps content clear of it.
- On a dense grid of dozens of tiles, turn off `glint` and `physics`.

## Four states

| | |
| --- | --- |
| Rest | Status LED breathes every 4.2 s. Nothing else moves. |
| Cursor | Overhead lamp casts a soft sheen across panels within 460 px, a crisp glint on the nearest chamfer within 260 px, and a highlight along the lower lip of milled traces. On touch screens the lamp anchors at the tap point. |
| Data | Originating impulse: contour flashes `accent` and fades over 0.64 s while the LED flares. External impulse above 0.18: power rail sags up to 75% for 150 ms, delayed by distance (1100 px/s). Above 0.6: chassis rattles up to 0.5 px for 160 ms. |
| Birth | Relay clicks with a 0.5 px jolt. Module LEDs flash white in sequence (45 ms each) starting nearest `origin`. Power flickers up over 0.6 s. Inner blocks power on with a 60 ms stagger. |

Under Reduce Motion, traces draw once, modules power on immediately, and LEDs burn steady.
