Blueprint Live: a design system for model-assembled dashboards and data visualization. Prussian blue, milky-white ink, and a single amber accent. The screen behaves like a living technical drawing on a plotter bed: everything on it is a line drawn by a pen.

Six objects: `Surface`, `Text`, `Number`, `Button`, `Slider`, `LineChart`. Tabs are a mode of `Button`; icons, rulers, crosshair, and the plotter pen are shared scene details. If a screen needs a seventh object, try composing it from these six first.

## One law

- Nothing fades in out of thin air. Lines are drawn by a pen, sizes are measured, and positions snap to the grid.
- One material: ink and wire. Motion is fast and crisp with almost no overshoot, ending in a crisp snap.
- A snap acts as a detent: instead of creeping asymptotically to its target, the spring locks into place once within capture range (0.3–0.6 px). On that frame the line turns momentarily wet.
- Fresh ink is wet: thicker by `stroke-wet` and brighter (`wet` or `accent`) for 0.24 s behind the pen, then drying over 0.9 s.
- Every event is an impulse with a position, power, and kind. Objects emit impulses on their own. Emit a custom impulse with `Blueprint.bus.emit({ x, y, power, kind, pulse })`.
- An impulse is a re-inking wavefront. A ring sweeps across the grid at 900 px/s, briefly brightening grid lines inside it. The sheet where the impulse originated re-inks its contour starting from the event point. Other sheets reply with a run of dashes around their contour as the front reaches them. Sheets never rock or shift.
- Kinds: `ui` (press), `data` (value changed), `stream` (model writing). `data` and `stream` draw in `accent`; `ui` draws in `wet`.
- Weak impulses (a slider step, a small tick, a pen step) travel only across the grid. Sheets respond starting at power 0.18.
- `Blueprint.setEnergy(0…1.6)`: a single multiplier on all amplitudes. 0 is a still technical drawing with no rings, dash runs, or crawling frames; 1 is the intended level.

## Materials

| Object | Material | Behavior | Spring: stiffness / damping |
| --- | --- | --- | --- |
| Backdrop | millimeter grid | 8 px minor grid and 40 px major grid in document coordinates; calibration sweep crosses the canvas every 9 s (down then across) at 7% opacity; impulse ring travels at 900 px/s out to 110 + 1000 × power px | none |
| Surface | sheet on grid | contour snaps to grid lines and holds still; corner registration crosses rotate 15°, nearest to cursor 45°; dimension lines extend from side midpoints | `wire` 520 / 42 |
| Number | dimension | each digit is a single-stroke plotter path on a 6 × 10 grid; new digit appears immediately in pencil, the pen inks it in 90–230 ms, the old digit lingers 0.42 s as a dashed ghost; a ticked dimension line underlines the value | `wire` 520 / 42 |
| Button | outline | within 80 px of the cursor, edges extend past corners as projection lines up to 10 px; press hatches at 45° (5 px pitch) in 0.13 s; release drains the hatching in 0.34 s and runs the pen around the contour | `wire` 520 / 42 |
| Tabs | elastic band | leading edge of the selection frame snaps to the new tab at once, trailing edge releases after 90 ms; while stretched, the frame pinches inward up to 24% of its height | `band` 700 / 50 and `bandTail` 240 / 26 |
| Slider | ruler and caliper | moving jaw snaps to ticks; stays rigid under the pointer on fine steps; flicking slides it under dry friction at 3200 px/s²; passed ticks flick outward; value sits on an angled callout leader | jaw `snap` 900 / 56, callout `leader` 240 / 17 |
| LineChart | plotted chart | vertices step left-to-right 16 ms after their neighbor without overshoot; previous line remains as a dotted prior revision; settled vertices emit a locator ring | vertices `plot` 420 / 38, probe and marker `snap` 900 / 56 |
| Pen | servo plotter | each axis moves independently, capped at 1500 px/s: fast moves dogleg diagonally then straight; pen-up travel leaves a dashed trail fading over 0.62 s | `core` 260 / 32.3 |

The sole soft spring in the system is `leader`: the slider callout trails the jaw and recovers. Everything else lands without visible overshoot. If anything bounces, that is a material bug.

## Amplitudes

- Rest: calibration line, crawling dashes on the selected tab and chart marker, Live indicator pulse ring, live icon detail. Nothing else moves at rest.
- Cursor response: rulers and crosshair with zero lag; registration crosses, dimensions, and dashed frame on sheets; projection lines on buttons; pencil guide on text; ghost jaw on the nearest slider tick.
- Event (press, prop patch, new value): wet line and wavefront, lasting no longer than one second.
- Numbers stay legible at every instant: the new digit appears in pencil before the pen finishes inking it.

## Generation stream

- A sheet has three states: birth `card.birth(origin)`, writing `card.streaming(true)`, and rest. Patching a prop after birth: `card.patch()`.
- A sheet is born in drafting order: contour clockwise from the point closest to the pen; registration crosses one by one; dimension lines; then inner content left to right. `birth()` returns a Promise that resolves when content may begin.
- There is one `Blueprint.core` pen per screen. While an object is being drawn, the pen tracks the stroke tip: along a sheet contour, chart axes and line, number glyph, slider ruler, or latest text token. Objects claim the pen automatically whenever it is visible.
- Between objects the pen moves pen-up, leaving a dashed path: `Blueprint.core.to(x, y)` and `core.follow(el)`.
- Bind states to the actual stream rather than timers: birth on the first token, writing while props arrive, patch when a prop changes.
- Rest carries data. Launch a pen sweep along the chart line when a new value arrives and apply the value once the pen reaches the last point: `chart.fire(ms, done)`.

## Grid and instruments

- The grid lives in document coordinates and scrolls with the page. Sheet contours round onto it so every side rests on a grid line.
- To keep spacing crisp, keep column widths and spacing multiples of `grid`: gap between sheets `space-4`, sheet padding `space-6`. Sheets round their own height to the grid automatically.
- Rulers run along the top and left edges, counting document pixels. They display the cursor coordinate, active sheet bounds, and pen position. Reserve `ruler` plus normal screen padding for them.
- The crosshair spans the entire canvas with zero latency. It is a drafting tool rather than an animation, so "Liveliness" does not alter it.
- Dragging on empty backdrop draws a selection marquee with W and H dimensions snapped to `grid`. Releasing collapses it to its center and emits an impulse.
- Active, selected, or focused objects carry a crawling dashed outline: 12 px/s at rest, faster while writing or stretching. One shared counter drives phase across all frames.
- `Blueprint.light` (`start()`, `stop()`, `period`) drives the calibration sweep, keeping API parity with skins that have a light source in that slot.

## Color

- Screen: `backdrop`. Sheets: `surface`. Recessed cells inside a sheet: `surface-inset` with a dashed rim. Opaque elements masking lines behind them: `surface-solid`.
- Text, numbers, and active lines: `ink`. Secondary text: `ink-muted`. `ink-faint` is only for minor ruler ticks, disabled buttons, and lines 24 px or larger.
- Line hierarchy by strength: `grid-minor`, `grid-major`, `pencil` (construction), `line` (resting contour), `line-strong` (axes, dimensions, button border), `ink` (hovered), `wet` (freshly inked).
- One `accent`, strictly for live data and events: chart line and vertices, measured slider span, digit being inked, pen and its trail, data/stream wavefront, contour of a sheet currently being written. Never color buttons, focus frames, or headings with accent.
- Growth and decline: `positive` and `negative`, always paired with a triangle and sign. Color is never the sole cue.
- Keyboard focus: crawling 1.5 px dashed `focus` frame offset 4 px from the contour, achieving 12:1 on `backdrop` and sheets.
- No shadows, glow, blur, or gradients. Ink is flat.

## Typography

- One typeface: JetBrains Mono (SIL OFL 1.1, two files in `fonts/`: Latin and Cyrillic). No second typeface.
- Text: one `text-display` per screen, `text-title` per sheet, `text-body` for descriptions, `text-label` for metric and header labels. `text-label` and button labels are set uppercase with tracking.
- Numbers: one `number-hero` per screen, `number-lg` in tiles — both plotted with single-stroke system glyphs rather than font glyphs. `number-md` in rows and dimension callouts, and `number-sm` on axes and callouts, use the font.
- Because the font is monospace, shifting weight keeps width identical, allowing wet text to flash bolder (650) without shifting layout.
- Labels sit above numbers, never below: `text-label` in `ink-muted`, followed by the number.

## Sheets, lines, dimensions

- Sheets sit only on `backdrop`. Never nest a sheet inside a sheet; use `inset` inside.
- Corners are square (`radius-lg` is zero). Each corner carries a registration cross, with the contour stopping 8 px short of it.
- All standard lines are 1 px (`stroke-line`); chart line is `chart-stroke`. Only wet lines grow thicker.
- A solid line denotes a visible edge, a dashed line denotes a hidden edge or selection, and a dotted line denotes construction lines and prior revisions.
- Dimension line: 45° end ticks with the value centered in a break or alongside. Used for the hero number, hovered sheet bounds, and probed chart point.
- Gap between sheets: `space-4`; between sections: `space-6` or `space-8`. Screen margins: `ruler` plus `space-4` on left and top, `space-4` on right (`space-3` on mobile).

## Data

- One hero number per screen. Mute fractional digits and units, not the integer part.
- Number formatting is controlled by the screen: `group` and `point`. Default is `48,250.80`; locales can override separators as needed.
- Single-stroke glyphs cover digits, `− + . , : / % × $ € ₽`, and `k M B`. Any other prefix or suffix character falls back to the font.
- Delta is a revision mark: triangle, sign, and percentage. On each change the triangle re-draws in `accent` and dries to its semantic color.
- Chart: one line per chart, 45° hatching beneath it, 3–4 construction horizontals, tick marks on both axes. Fix the Y-axis `domain` when values update live so axes hold still while vertices move.
- Sample data in previews is marked as demo data. Label non-live sources the same way in production.

## UI copy

- Labels are short, without trailing periods: "Monthly growth", "Revenue". Case is controlled by CSS.
- Buttons name actions with verbs: "Save scenario", "Reset". After the action, confirm what happened: "Saved in this browser".
- No exclamation marks and no emoji. Use numerals for numbers.

## Icons

- Seven live glyphs: `surface`, `text`, `number`, `button`, `slider`, `chart`, `spark`. Insert via `Blueprint.icon('chart')`.
- Size 20 px, 1.25 px square-cap stroke, colored like adjacent text (usually `ink-muted`). The live part is in `accent` and continually redraws itself.
- Icons redraw slowly at rest and 2.5× faster when the cursor hovers their parent.
- Live indicator: a point emitting expanding locator rings before the label, `Blueprint.Text(el, { live: true })`. Use only where data genuinely updates.
- No other icons exist in the system. Draw any new icon on the same 24 px line grid with a single live detail.

## Porting to Rive

- The pen is a Trim Effect. Everything drawn (sheet contour, axes, chart line, title rule, glyph) is a stroked path with Trim: `end` runs from 0 to 1 along a plotter velocity profile (22% ramp-up, cruise, 22% ramp-down). Multi-stroke glyphs use Sequential mode.
- The wet trail is a second stroke on the same path trimmed from tail to head, with the tail trailing by `wetMs`. Width adds `stroke-wet` per side, colored `wet` or `accent`.
- The crawling selection frame is a 4 / 4 Dash Effect offset by `antsSpeed` × time × `energy`. Frames of the same kind share one Effect Group for synchronized phase.
- Corner-gapped contours, running dashes, draining hatching, and prior-revision dashes use a Path Effect script taking a path and intervals and outputting segments (implemented as `dash()` in `bundle.js` using the same formulas).
- Grid and re-inking wavefront: a background draw script painting grid lines, then re-painting grid segments falling inside the annulus from `r − 56` to `r`, where `r` = 14 + `waveSpeed` × age.
- Each material is a spring with the two parameters from the table. A snap adds capture-radius locking. The pen uses the `core` spring with per-axis velocity caps. All constants live in `Blueprint.motion`.
- Single-stroke digit glyphs port verbatim from the `GLYPH` table in `bundle.js`: strokes on a 6 × 10 grid, advance 8.6, narrow glyphs 4.6, space 3.
- Shared scene view model: `energy`; latest impulse (`x`, `y`, `power`, `kind`, and trigger); pen (`x`, `y`, `down`); cursor (`x`, `y`). Rulers, crosshair, and grid read it; objects write impulses into it.
- Each object takes four inputs: `streaming`, `progress` (fraction drawn, 0–1), `patch` trigger, and `active` (hovered, focused, or selected).
- Grid snapping is computed in artboard coordinates: sheet contours round to `grid` on the host side or in layout before drawing.
- Reduce Motion: set `energy` = 0 and `progress` = 1 immediately, hide the pen.

## Building a screen

- Include `tokens.css`, `components/bundle.css`, then `components/bundle.js`. Global namespace: `window.Blueprint`. No React required.
- Start with the backdrop: `Blueprint.Surface(page, { level: 'backdrop', field: 'viewport' })`. Grid, rulers, and crosshair render automatically.
- Every object takes a DOM element and options and returns a controller: `Blueprint.Number(el, { value: 48250.8, decimals: 2, prefix: '$' })`, then `set()`.
- Declarative markup: `data-bp="number" data-value="48250.8"` plus a single `Blueprint.mount()` call.
- Static appearance works with CSS alone: `.bp-backdrop`, `.bp-card`, `.bp-inset`, `.bp-btn`, plus typography classes (`text-title`, `number-md`). Without script, hero numbers render in the typeface.
- Wiring: inside `Slider`'s `onInput`, call `chart.set(data)` and `number.set(value)`. Everything else (wavefront, dash runs, contour re-inking, prior revision) happens automatically. See the `Dashboard` page for a full example.

## One schema, multiple skins

- The six objects, their props, and controller methods match Atelier Live. Port a screen by replacing `Atelier` with `Blueprint`, the `at-` class prefix with `bp-`, and `data-at` with `data-bp`.
- Cross-skin options map naturally to Blueprint behavior: `glint` on `Surface` toggles hover crosses and dimensions; `sheen` on `Button` runs the pen around the primary button every 7 s; `magnetic` toggles projection lines and hatching; `bubble` on `Slider` is the callout; `flick` is friction sliding; `area` on `LineChart` is 45° hatching; `comet` is the pen pass along the line.
- Blueprint-specific options are additive: `Surface` (`rulers`, `snap`, `fit`); `Text` (`rule`, `guide`); `Number` (`plot`, `dimension`); `LineChart` (`revision`). All default to enabled where appropriate.
- `card.kick()` is preserved: a nudge translates into a dash run starting from the side the impulse arrived from.

## Reduce Motion

When Reduce Motion is enabled, everything starts in its settled state: contours and lines are fully drawn, springs snap immediately, impulses are suppressed, the pen and crosshair stay hidden, text appears complete, and dashes do not crawl. Rulers with cursor coordinates remain. Content and data are unchanged.

## Don'ts

- Shadows, glow, blur, gradients, blend modes, or a second accent color.
- Accent color on buttons, borders, or headings.
- Fading in via opacity or scale wherever a line can be drawn instead.
- Bounce and rocking: those belong to another skin. Here objects snap cleanly into place.
- Rounded corners anywhere except true circles.
- Timer-driven motion where a real event exists: every impulse must carry meaning.
- Multiple pens, multiple hero numbers, or multiple Live indicators on one screen.
- Counters that spin just for show: `Number` only changes when data changes.
