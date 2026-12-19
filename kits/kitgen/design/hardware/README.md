Hardware Live: a design system for model-assembled dashboards and data visualization. The screen behaves like a powered analog instrument: matte anodized metal, silkscreen markings, and a single signal color. Parts are rigid; life comes from light and sound.

Six objects: `Surface`, `Text`, `Number`, `Button`, `Slider`, `LineChart`. Their props and controllers match Atelier Live: one OpenUI schema, different skins. New capabilities are expressed as modes: tag on `Text`, toggle switch and interlocked tabs on `Button`, rotary knob on `Slider`, and LED bar meter on `LineChart`. If a screen needs a seventh object, try composing it from these six first.

## The law

- Parts never stretch or squash. Each has mechanical travel between two stops, mass, dry friction, and detents. Do not scale or tilt rigid parts; only move what would physically move in hardware.
- Light turns on fast and decays slowly. Every change leaves an afterglow: a digit segment, a fader LED rung, or an old trace on the scope.
- The instrument is plugged into mains power. At rest, status LEDs breathe, displays shimmer subtly, and a `sheen` key waits. Nothing else moves at rest.
- Every event is an impulse with a position, power, and kind. Objects emit impulses on their own. Emit a custom impulse with `Hardware.bus.emit({ x, y, power, kind, pulse })`.
- An impulse is a load on the power rail. A surge travels along milled traces at 1100 px/s. The originating module flashes its contour once. Neighboring modules suffer a momentary brownout: LEDs and displays dim and recover, delayed by distance.
- Kinds: `ui` (press), `data` (value changed), `stream` (model writing). `data` and `stream` surges run in `accent`; `ui` runs in white.
- Weak impulses (a fader step, a small tick) show only on the traces. Modules respond starting at power 0.18. Above 0.6, the chassis also vibrates up to half a pixel.
- `Hardware.setEnergy(0…1.6)`: a single multiplier on all amplitudes, light, and sound. 0 is a quiet instrument with no rebounds, afterglow, breathing, voltage sags, or clicks; 1 is the intended level.

## Materials

| Object | Material | Behavior | Numbers |
| --- | --- | --- | --- |
| Backdrop | milled chassis | a trace is routed 8 px around every module; adjacent traces meet in the gap to form a single bus carrying lamp glint, impulse surges, and the core signal | surge 1100 px/s, decays over 1.5 s |
| Surface | cast module | never rocks. Voltage sag up to 75% depth for 150 ms, chassis rattle up to 0.5 px for 160 ms. Lamp glint travels along the chamfer | rattle decay 50 ms, 42 Hz |
| Number | segment display | digits hold still. A segment lights in one frame and fades over a fifth of a second. A changed digit overheats brighter in `accent` and cools | rise 18 ms, decay 200 ms, overheat 350 ms |
| Button | key | cap rides a return spring 2.6 px between stops and lands on both with a click; side wall collapses underneath | spring 1500 / 30, rebound 0.45 |
| Toggle | lever | over-center spring holds the lever against either stop; past dead center it throws itself across and rebounds once | 640 / 7, rebound 0.4 |
| Tabs | interlocked keys | pressed key latches 2 px down while releasing the previous key upward | spring 1300 / 34, rebound 0.4 |
| Slider | fader | cap tracks rigidly under hand; detents hold for a third of a step before snapping; flicked caps coast under dry friction and bounce off end stops | friction 2000 px/s², damping 4 1/s, rebound 0.25 |
| Knob | rotary encoder | same fader bent into a 270° arc; full sweep takes 200 px of drag | friction 1500 px/s², rebound 0.25 |
| LineChart | scope screen | nothing on screen bounces on springs. A beam sweeps the new curve while the old fades like phosphor. Bars rise instantly and fall slowly, with peak hold | sweep 900 ms, phosphor 420 ms, peak 650 ms & 24 rows/s² |
| Core | bus signal | runs along milled traces at constant speed, turning at right angles and leaving an afterglow trail | leg 0.1–0.62 s, trail 300 ms |

Contrast in mass makes the stage physical: a key clicks in three frames, a fader glides for a third of a second, and a module never budges. Uniform motion across everything turns an instrument into a toy.

## Amplitudes

- Rest: up to 3%. Status LED breathing (up to 34% brightness of a single point), 4.5% display ripple, header icons.
- Cursor response: light only. Lamp glint, key LED warming to 42%, fader ladder waking up.
- Event: 2.6 px key travel, up to 75% voltage sag, up to 0.5 px chassis rattle, lasting no longer than half a second.
- Numbers stay legible at every instant: segments never move, only their luminance changes.

## Generation stream

- A module has three states: birth `card.birth(origin)`, writing `card.streaming(true)`, and rest. Patching a prop after birth: `card.patch()`. Before birth, `card.hide()` leaves an unpopulated bay.
- Birth is power-on: a relay clicks, the chassis jolts half a pixel, module LEDs flash white in sequence (self-test radiating from `origin`), and displays flicker through a 0.6 s warm-up. Inner blocks power up with a 60 ms stagger.
- While the model writes a module, its status LED blinks in `accent` as an activity indicator.
- There is one `Hardware.core` signal per screen. It travels along traces to the active module and sits on the element currently being written, leading text token by token via `text.stream(text)`.
- Bind states to the actual stream rather than timers: birth on the first token, writing while props arrive, patch when a prop changes.
- Rest carries data. Launch a trace pulse when a new value arrives and apply the value when it reaches the last point: `chart.fire(ms, done)`.

## Light

- A single overhead lamp tracks the cursor. It casts a glow pool on the chassis, a soft sheen on panels, and crisp highlights on the nearest module chamfer and display glass. On touch screens it settles at the tap point and fades out after half a second.
- Never animate highlights manually; each object reads the lamp position automatically. `Hardware.light.stop()` parks the lamp.
- An LED consists of a dark lens and light behind it. Status LEDs breathe on `Hardware.light.period` (4.2 s). `warning` pulses every 1.2 s; `negative` double-flashes every 1.4 s.
- Highlights use `sheen` only, lamp light uses `glow` only, and shadows use `shade` only.

## Color

- Single dark theme. Chassis: `backdrop`. Modules: `surface`. Recessed regions (glass, fader slot, tab bay, tag): `surface-inset`. Protruding controls: `key`.
- Silkscreen and lit segments: `ink`. Secondary silkscreen: `ink-muted`. `ink-faint` is the third silkscreen tone: muted lines 24 px and larger, disabled key labels.
- One `accent`, strictly for live signals: scope beam and LED bars, fader ladder and knob ring, key LED, freshly changed digit, stream block cursor, core signal, and trace surges. Never color keycaps with accent: primary keys are light (`ink`), others are dark (`key`). Never color links or headings with accent.
- `positive`, `warning`, and `negative` live strictly inside LEDs. Never tint text, arrows, or backgrounds with them. Always pair an LED with a word or arrow; statuses also differ in rhythm (steady breath, slow pulse, double flash). Color is never the sole cue.
- Keyboard focus: solid 2 px `focus` ring offset by 3 px. Light-colored so it never competes with `accent` LEDs.

## Typography

- Two typefaces, both in `fonts/` (SIL OFL 1.1): Martian Mono for silkscreen, displays, and keys; Geist for running body copy.
- Text: one `text-display` per screen, one `text-title` per module, `text-body` for descriptions, `text-label` for silkscreen labels. Every role except `text-body` is set uppercase like hardware panel legends.
- Martian Mono width is set via the `wdth` variable axis: 87.5% for labels, titles, and keys; 75% for `text-display`. Do not set it via `font-stretch`.
- Numbers: one `number-hero` per screen, `number-lg` in tiles, `number-md` in rows and beside knobs, `number-sm` on fader caps. The style sets digit height while `Number` renders the digits as segments.
- Labels sit above displays, never below: `text-label` in `ink-muted`, followed by the number.

## Surfaces, radii, shadows

- Modules sit only on `backdrop`. Never nest a module inside a module; use `inset` inside.
- Module: `radius-lg`, padding `space-6`, `shadow-contact` and `shadow-ambient`. Keys, glass, and `inset`: `radius-md`. Tags and fader caps: `radius-sm`.
- Space between modules must be exactly `space-4`: traces run 8 px from module edges, so adjacent traces merge cleanly into one line at that gap. Other gaps bridge with jumpers, which looks messier.
- Between sections: `space-8`. Screen margins: `space-8`, or `space-12` on wide dashboards.
- Part elevation is conveyed by a solid side wall (`key-side`), not blur. Do not draw module borders manually: the chamfer and two-layer shadow are built in.
- `mix-blend-mode` is avoided throughout the system because it behaves inconsistently inside transformed elements.

## Data

- One hero number per screen, with its own display `bezel` and fixed `digits` count so the window never changes width.
- Number formatting is controlled by the screen: `group` and `point`. Default is `48,250.80`; locales can override separators as needed.
- Delta is a tag: LED, arrow, and signed percentage. On change, the LED flares.
- Chart: one metric per screen, 3–4 horizontal grid lines. Fix the Y-axis `domain` when values update live so the graticule holds still while the trace updates.
- Show status with both a tag (`Text` in `tag` mode) and the module's status LED (`card.status()`), matching word and color.
- Sample data in previews is marked as demo data. Label non-live sources the same way in production.

## UI copy

- Labels are concise without trailing periods: "Monthly growth", "Revenue". Write sentence case in markup; CSS handles uppercase.
- Keys name actions with verbs: "Save scenario", "Reset". Toggle switches name what they engage: "Sound", "Relay". Tags name state: "Bus nominal", "Bus sag".
- No exclamation marks and no emoji. Use numerals for numbers.

## Icons

- Seven pictogram icons: `surface`, `text`, `number`, `button`, `slider`, `chart`, `spark`. Insert via `Hardware.icon('chart')`.
- Size 18 px, 1.5 px butt-cap stroke, colored like adjacent text (usually `ink-muted`).
- Each icon contains one `accent` LED detail that blinks slowly at rest and 3× faster when the parent is hovered. The pictogram itself never moves — only the light lives.
- Live indicator: an `accent` LED ahead of the label, `Hardware.Text(el, { live: true })`. Use only where data genuinely updates.
- No other icons exist in the system. Draw any new icon on the same 24 px grid with one illuminated detail.

## Sound

- Sound is synthesized via WebAudio with zero audio files. It starts muted and creates no `AudioContext` until explicitly enabled by the user: call `Hardware.sound.enable(true)` from a user gesture handler.
- If a switch toggles with a short delay (a lever throwing past dead center), prime audio inside the gesture itself: call `Hardware.sound.prime()` on `pointerup` and `click`, then `enable(true)` inside `onChange`.
- Default volume is subtle: `Hardware.sound.volume` 0.25. "Liveliness" multiplies volume too; at 0 the instrument is silent.
- Objects request sound at mechanical impact against a stop rather than on pointer down: a key clicks when its cap bottoms out, with gain scaled by impact velocity.
- Every sound event is dispatched to `Hardware.sound.on(fn)` listeners even when muted (`{ name, gain, played }`), matching how Rive receives sound cues.

| Cue | When | Synthesis recipe | Audio Event in Rive |
| --- | --- | --- | --- |
| `keyDown` | keycap lands on bottom stop, ~40 ms after press | 2.4 kHz noise 18 ms + 170→90 Hz thump 35 ms | end of key "up → down" transition |
| `keyUp` | keycap returns to top stop; rebound plays a quieter second hit | 3.6 kHz noise 12 ms + 240→150 Hz thump 20 ms | end of key "down → up" transition |
| `toggle` | toggle lever lands on opposite stop past dead center | 1.7 kHz click 14 ms, then after 22 ms 0.9 kHz hit + 210→110 Hz thump | end of transition between lever positions |
| `tick` | fader or knob detent: value steps under hand, coasting, or keyboard | 5.2 kHz noise burst 6 ms | from object script on step index change, or timeline key per step |
| `relay` | module power-on `card.birth()`; relay driven by toggle switch | 1.3 kHz click 20 ms, 120→70 Hz thump 60 ms, 2.1 kHz ring 70 ms | on entering module "warm-up" state |
| `stop` | flicked cap hits end stop faster than 120 px/s | 130→70 Hz thump 50 ms + low-pass 700 Hz noise 20 ms | from fader script at stop impact |

In Rive, store six short audio assets and six Audio Events. Because an Audio Event has no per-trigger volume, keep two key assets (full impact and rebound) or play via `AudioSound` in Luau, keeping the global mute toggle and "Liveliness" gain multiplier in the host app or script.

## Porting to Rive

The web showcase pages serve as the motion prototype and specification. Numbers from the materials table and `Hardware.motion` port verbatim to Rive.

- Rigid bodies (key, lever, fader cap, knob) map to a Luau object script using the bundle's integrator: target spring, viscous damping, dry friction, two stops with rebound, 2 ms timestep. Material numbers are script inputs; `onStop(side, speed)` triggers the Audio Event.
- Lights are 0..1 values per lamp with separate attack and decay time constants. LEDs, segments, and bar cells bind opacity to that value. Breathing and status rhythms are looping timelines.
- The impulse bus is shared scene data: one view model carrying the position, power, and kind of the latest impulse. Each module has a `rail` number (0..1) controlling the brightness of all its LEDs and displays; brownout sags and power-on warm-up write to the same value.
- "Liveliness" is one numeric property on that view model, scaling rebound, sag depth, afterglow duration, and sound volume.
- Milled traces, oscilloscope beam, traveling pulse, and core trail use procedural strokes via Rive's Path Effect protocol. Peak-hold bars and seven-segment digits are best rendered by a Node draw script.
- Core routes follow the milled trace network (rectangles around each module, shortest edge path). When module layout is known ahead of time in Rive, precompute routes at build time and feed waypoints to the script.
- Lamp glint reads pointer coordinates in local object space via a pointer-move listener writing into the view model, read by the chamfer gradient.
- Each object takes four stream inputs: `power` (powered on), `streaming`, `progress`, and `patch` trigger. Birth transitions from "off" to "warm-up" to "rest".
- Reduce Motion on the host side: snap bodies to targets, jump lamps to target brightness, suppress impulses.

## Building a screen

- Include `tokens.css`, `components/bundle.css`, then `components/bundle.js`. Global namespace: `window.Hardware`. No React required.
- Start with the chassis: `Hardware.Surface(page, { level: 'backdrop', field: 'viewport' })`. Traces around modules render automatically.
- Every object takes a DOM element and options and returns a controller: `Hardware.Number(el, { value: 48250.8, decimals: 2, prefix: '$' })`, then `set()`.
- Declarative markup: `data-hw="number" data-value="48250.8"` plus a single `Hardware.mount()` call. Kinds: `surface`, `text`, `tag`, `number`, `button`, `toggle`, `tabs`, `slider`, `knob`, `chart`.
- Static appearance works with CSS alone: `.hw-backdrop`, `.hw-card`, `.hw-inset`, `.hw-btn`, `.hw-tag`, plus typography classes (`text-title`, `number-lg`).
- Wiring: inside `Slider`'s `onInput`, call `chart.set(data)` and `number.set(value)`. Everything else (trace surge, neighbor sag, contour flash) happens automatically. See `Dashboard` and `showcase/index.html` for complete examples.
- Screens written for Atelier Live port by swapping the namespace: the same six functions, props, and controller methods apply.
- `Hardware.motion.busy()` returns the count of parts still moving or decaying; zero means completely settled.

## Reduce Motion

When Reduce Motion is enabled, rigid bodies snap directly to their target, lamps jump to steady brightness, traces draw once, the overhead lamp does not track the cursor, impulses are suppressed, the core stays hidden, text appears complete, and LEDs burn steady. Content and data stay identical. Pressed keys still show their depressed position, and statuses remain clear via their accompanying label.

## Don'ts

- Cyan HUD clichés, neon glow, scanlines, frosted glass blur, or a second accent color.
- Accent or status colors on fills, text, or borders: they live strictly in LEDs and on displays.
- Stretching, squashing, tilting, or rocking rigid parts, or bouncing without a physical stop.
- Heavy per-frame Gaussian blur filters for glow: halos use gradients or a second stroke.
- Timer-driven motion where a real event exists: every impulse must carry meaning.
- Multiple cores, multiple `sheen` keys, or multiple Live badges on one screen.
- Counters that spin just for show: `Number` only changes when data changes.
- Playing sound without an explicit user toggle.
