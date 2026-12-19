Atelier Live: a design system for model-assembled dashboards and data visualization. Warm paper, ink, and a single accent. The screen behaves as a physical stage: each object has its own material, and every event ripples across all the others.

Six objects: `Surface`, `Text`, `Number`, `Button`, `Slider`, `LineChart`. Tabs are a mode of `Button`; icons and the generation core are shared scene details. If a screen needs a seventh object, try composing it from these six first.

## One physics

- Every event is an impulse with a position, power, and kind. Objects emit impulses on their own: a button press, a slider release, a number change, a stream chunk. Emit a custom impulse with `Atelier.bus.emit({ x, y, power, kind, pulse })`.
- Everything responds to an impulse. A ring expands across the backdrop field. The card where the impulse originated runs light along its contour. Neighboring cards receive a nudge, delayed by distance as the wave travels at 1100 px/s.
- Kinds: `ui` (press), `data` (value changed), `stream` (model writing). `data` and `stream` tint the ring in `accent`; `ui` stays in ink.
- Weak impulses (a slider step, a small tick) move only the field. Cards respond starting at power 0.18.
- `Atelier.setEnergy(0…1.6)`: a single multiplier on all amplitudes. 0 is a calm interface with no bounces or bends; 1 is the intended level.

## Materials

| Object | Material | Behavior | Spring: stiffness / damping |
| --- | --- | --- | --- |
| Backdrop | field | 22 px dot grid: deflects up to 11 px within 150 px of the cursor, impulse rings at 560 px/s, 0.9 px breathing | none |
| Surface | heavy paper | rocks up to 2.6° on a fast cursor sweep, shifts 2–8 px on an impulse, content trails the card slightly | 150 / 13, tilt 95 / 8, lag 70 / 9 |
| Number | mechanical | each digit is its own drum, higher places are heavier; changing digits turn blue until they settle; the whole number kicks 1–4% | 240 / 15 |
| Button | soft key | pulls toward the cursor from 80 px away, squashes 9% on press, rebounds on release and sends a contour ring | travel 300 / 12, shape 460 / 11 |
| Tabs | mercury drop | leading edge of the pill darts ahead, trailing edge catches up with overshoot; the pill stretches to nearly twice its width and flattens | 300 / 24 and 70 / 10 |
| Slider | taut string | track bends up to 13 px and rings after release; thumb squashes up to 20% with velocity; bubble swings like a pendulum up to 24°; ticks ripple like reeds | string 640 / 6.5, thumb 600 / 24, pendulum 110 / 5.5, ticks 300 / 8 |
| LineChart | ribbon | each point rides its own spring, starting 16 ms after its neighbor; a pulse runs along the line in 1.1 s and launches a ring from the last point | 120 / 8 |
| Core | droplet | flies to where the model is writing, stretches along its velocity, leaves a wake in the field | 95 / 13 |

Bounce lives only where the material calls for it. Paper barely rebounds; a string rings. Contrast in mass makes the scene feel physical; giving everything the same bounce turns it into a toy.

## Amplitudes

- Rest: up to 3%. Field breathing, light drift, icons, Live indicator.
- Cursor response: 5–15%.
- Event (press, prop patch, new value): up to 30% and no longer than half a second.
- Numbers stay readable at every instant: a digit never stretches more than 12%.

## Generation stream

- A card has three states: birth `card.birth(origin)`, writing `card.streaming(true)`, and rest. Patching a prop after birth: `card.patch()`.
- There is one `Atelier.core` per screen. It flies to the card the model is currently writing and leads text token by token: `text.stream(text)`.
- Bind states to the real stream rather than timers: birth on the object's first token, writing while its props arrive, patch when a prop changes.
- Rest carries data. Launch a pulse down the chart line when a new value arrives and apply the value when it reaches the last point: `chart.fire(ms, done)`.

## Single light source

- The light sits at the top-left and completes a full orbit every 15 seconds. `Atelier.light` drives it; never animate highlights or shadows by hand.
- Three things track the light: the warm glow on `backdrop`, the card's ambient shadow, and the silk sheen on the primary button.
- Highlights use `sheen` only, the light spot uses `glow` only, and shadows use `shade` only. No gray or black shadows.

## Color

- Screen: `backdrop`. Cards: `surface`. Recessed cells inside a card: `surface-inset`. No pure white or pure black in the UI.
- Text and numbers: `ink`. Secondary text: `ink-muted`. `ink-faint` is only for fractional parts and units on numbers 24 px and larger, slider ticks, and chart crosshairs; never set small text in it.
- There is one `accent`, reserved strictly for live data: the chart line, slider fill, changing digits, impulses, and the core. Buttons are ink, not accent. Never color links or headings with accent.
- Growth and decline: `positive` and `negative`, always paired with an arrow and sign. Color is never the sole indicator.
- Keyboard focus: a solid 2 px `focus` ring offset by 2 px.

## Typography

- One typeface: Geist (SIL OFL 1.1, font file in `fonts/`). No second typeface.
- Text: one `text-display` per screen, `text-title` for card headings, `text-body` for descriptions, `text-label` for metric and axis labels.
- Numbers: one `number-hero` per screen, `number-lg` in tiles, `number-md` in rows and tooltips, `number-sm` on axes. Figures are always tabular.
- The label sits above the number, never below it: `text-label` in `ink-muted`, followed by the number.

## Surfaces, radii, shadows

- Cards sit only on `backdrop`. Never nest a card inside a card; use `inset` inside.
- Card: `radius-lg`, padding `space-6`, shadow `shadow-contact` plus `shadow-ambient`. Buttons and `inset`: `radius-md`. Delta chip, thumb, and tab pill: `radius-full`.
- Radii are concentric: inner radius equals outer radius minus padding, down to a minimum of `radius-sm`.
- Between cards: `space-4`; between sections: `space-8`. Screen margins: `space-8`, or `space-12` on wide dashboards.
- Do not draw borders by hand: a card already carries its hairline `line`. Internal card divider: 1 px `line`.

## Data

- One hero number per screen. Mute the fractional part and units, not the integer part.
- Number formatting is controlled by the screen: `group` and `point`. Default is `48,250.80`; locales can override group and decimal separators as needed.
- The delta chip shows percentage change with a sign. On each change the chip flashes and the arrow nods in its direction.
- Chart: one line per chart, a grid of 3–4 dashed horizontal rules, axis labels in `number-sm`. Fix the Y-axis `domain` when values update live so the grid holds still while the ribbon moves.
- Sample data in previews is marked as demo data. In production, label anything not backed by a real source the same way.

## UI copy

- Labels are concise, sentence-cased, without trailing periods: "Monthly growth", "Revenue".
- Buttons name the action with a verb: "Save scenario", "Reset". After the action, confirm what happened: "Saved in this browser".
- No exclamation marks and no emoji. Use numerals for numbers.

## Icons

- Seven live glyphs: `surface`, `text`, `number`, `button`, `slider`, `chart`, `spark`. Insert via `Atelier.icon('chart')`.
- Size 20 px, stroke 1.75, colored like neighboring text (usually `ink-muted`). The live detail of each glyph is in `accent`.
- Each glyph moves slowly at rest and speeds up 3× when the cursor hovers its parent.
- Live badge: four bars ahead of the label, `Atelier.Text(el, { live: true })`. Use it only where data genuinely updates.
- No other icons exist in the system. Draw any new icon on the same 24 px grid with a single live detail.

## Porting to Rive

- Each object's material is a spring defined by the two numbers in the table; in Rive, pass the same stiffness/damping values into the object script.
- The impulse bus is shared scene data: one global view model holding the position, power, and kind of the latest impulse.
- The taut string, chart ribbon, and traveling pulse are procedural strokes, driven via Rive's PathEffect protocol.
- "Liveliness" is a single numeric property on that same view model.
- Each object takes three stream inputs: `streaming`, `progress`, and a `patch` trigger.

## Building a screen

- Include `tokens.css`, `components/bundle.css`, then `components/bundle.js`. Global namespace: `window.Atelier`. No React required.
- Start the screen with the backdrop: `Atelier.Surface(page, { level: 'backdrop', field: 'viewport' })`. The dot field renders itself.
- Every object takes a DOM element and options and returns a controller: `Atelier.Number(el, { value: 48250.8, decimals: 2, prefix: '$' })`, then `set()`.
- Declarative markup: `data-at="number" data-value="48250.8"` plus a single `Atelier.mount()` call.
- Static appearance works with CSS alone: `.at-backdrop`, `.at-card`, `.at-inset`, `.at-btn`, plus typography classes (`text-title`, `number-lg`).
- Wiring: inside `Slider`'s `onInput`, call `chart.set(data)` and `number.set(value)`. Everything else (rings, nudges, contour light) happens automatically. See the `Dashboard` page for a complete example.

## Reduce Motion

When Reduce Motion is enabled, springs snap straight to their target, the field renders once, impulses are suppressed, the core stays hidden, and text appears all at once. Content and data remain identical.

## Don'ts

- Glassmorphism, backdrop blur, saturated gradients, or a second accent color.
- Accent color on buttons, borders, or headings.
- Gray shadows or shadows missing a contact layer.
- Identical bounce across all objects: each material has its own weight.
- Timer-driven motion where a real event exists: every impulse must mean something.
- Multiple cores, multiple silk sheens, or multiple Live badges on one screen.
- Counters that spin just for show: `Number` only changes when data changes.
