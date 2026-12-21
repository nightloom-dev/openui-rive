# KIT.md v0: kit contract

Owner: unwinned. Changes only by PR with approve from the naezo lead (PHASE0 section 3).
Source of truth for names. SPEC sections 4.2, 4.3, 6.4. `kits/kit-lint.ts` parses the table below, so keep its format.

## Rules

- One `.riv` = one theme. One artboard per primitive, artboard name = `Primitive` (exactly, case-sensitive).
- Every artboard has a view model named `<Primitive>VM` and a state machine named `SM`.
- VM property names are the keys of `SceneNode.props` (table below).
- Every artboard VM has triggers `enter` and `exit`.
- Interactive artboards (column "Interactive" = yes) also have boolean VM properties `hover`, `pressed`, `focused`, `disabled`.
- The base Blueprint kit is `kits/blueprint.riv`: kit-lint checks it in full mode (all 21 artboards and `Tokens`).
  Other themes are checked partially (found artboards only).
- Interaction: the host sends pointer events to the state machine (`pointerDown/Move/Up`) and Rive draws hover and press itself
  (SPEC 6.2). The VM booleans `hover`/`pressed` are the fallback if probe S5 fails. Interactive artboards support both paths.
- The file has one global view model `Tokens` with number fields `space`, `radius`, `textScale`, `springStiffness`,
  `springDamping`, `enterStagger` (`KitTokens`, `src/contracts`). Units: `enterStagger` is in ms; `springStiffness` is in
  1/s² and `springDamping` in 1/s, with dt in seconds.
- Optional colors `chart1…chart6` in `Tokens` (ADR-0019, `KitTokens.chart`): the series colors of `Chart`, 3:1 or more on
  the card. A kit without them is valid; the generated kit `atelier` has them (chart1 = its accent).
- Optional page under the canvas in `Tokens` (ADR-0021 п.4, `KitTokens.bg`/`backdropInk`/`backdrop`): colors `bg` and
  `backdropInk`, enum `backdrop` (enum `Backdrop`: dots, grid, metal). The host paints `bg` with the pattern in the ink on
  a layer below the canvas; a kit without `bg` gets the base kit's page whole. kitgen writes them for atelier (dots),
  blueprint (grid) and hardware (metal).
- Optional strings `chartArea` (`gradient` | `hatch`) and `chartGrid` (`dashed` | `dotted`) in `Tokens` (ADR-0021 п.4,
  `KitTokens.chartArea`/`chartGrid`): the fill under a line chart and the grid of the plot; a kit with either also gets a dot
  on the last value of each line. Absent or an unknown value: the plain chart. kitgen: atelier gradient + dashed, blueprint
  hatch + dotted, hardware gradient + dotted (its reference graticule is solid hairlines, which the contract has no value for).
- Optional numbers `chartLine` and `chartGlow` in `Tokens` (ADR-0021 п.4, `KitTokens.chartLine`/`chartGlow`, CSS px): the width
  of a chart line and the radius of a phosphor glow around it (a 2r haze and a 0.9r halo, no blur). Absent, zero or negative:
  the host's 2 px line, no glow. kitgen: atelier 1.75, blueprint 1.5, hardware 1.6 with glow 4 (its beam of 3.6 and 8 px).
- Assumption (Atelier, b49.116): the design system has no warning color; kitgen takes amber `#8a5a00` (5.7:1 on the card,
  4.8:1 on the inset). The one font file is Geist-Regular; `label` (the text of controls) is 14/20 as the brand book sets
  button text in text-body, `caption` is 12/16. kitgen has one `Tokens.radius` (14), so `Surface` `inset`, `Input` and
  `Select` get 14 where the brand book has 10 (radius-md) for inset and buttons; only `Button` has its own 10.
- Assumption (Blueprint, b49.124): the design system has no warning color; kitgen takes amber-orange `#d9822b` (5.1:1 on the
  card, L* 62 against the accent's 78). kitgen has no dashed outline and no uppercase text: `inset` gets a solid `line` rim,
  `label` and button text are set as typed. `paper` is the backdrop, the card is `surface-solid`. One font file,
  JetBrains Mono, also for `code` (no separate mono). kitgen has one opacity curve for the whole kit, so the card still
  fades in over 3 frames where the brand book asks for no appearance through transparency.
- Assumption (Hardware, b49.133): `paper` is the backdrop, the card is `surface`, `secondary` buttons are the `key` fill; the
  LED tones (positive, warning, negative) have `mark` = the LED, `tint` = the -soft halo over the card. kitgen has no key
  side wall or travel, no two-layer black shadows, no uppercase or tracked text, no narrow cut: not drawn. `line` is ink at 14 % (not white).
  One font file, Martian Mono Narrow Medium (NrMd), for every style including `body` (the brand book sets body in Geist) and
  `code`. A .riv can hold two fonts (Atelier has Geist and a FontAsset for `code`), but a FontAsset cannot be keyed, so kitgen
  swaps the font with a separate text run for `code` only; Geist for `body` would need such a run on every style. Motion numbers are the brand book's as they are (no liveliness multiplier).
- Stream telemetry (UPGRADE_PLAN 4.2.1). The file has one global view model `Stream`: `phase` (enum `idle`, `streaming`,
  `stalled`, `settled`, `error`), `tokenRate` (0..1, bind it to a 1D blend state), `stalledMs`. The base kit has it
  (kit-lint, full mode); the host writes it every frame when it is there. Artboard VMs may carry `patched` (trigger:
  the node's statement was just patched; the kit draws a short flash, the generated kits dip the opacity of the root)
  and, on `Text` and `Surface`, `reveal` (0..1, how much of the node is shown; the kits fade the text and the card's
  plate with it; a fresh instance reads 0, so a host that sees `reveal` sets it to 1 when it does not drive it).
  Both are optional: a kit without them is valid, the host skips them silently; kit-lint only checks their type.
  So is `pulse` (trigger) on `Surface` (ADR-0021 п.5): the host fires it when an impulse's wave reaches the card (at once
  in the card a press or a value change was born in, later by distance in the others, never under Reduce Motion); the
  generated kits answer in their material (Atelier: light along the contour; Blueprint: dashes run along it; Hardware:
  the module dims and its status LED flares).
- Optional bent Slider (`KitTokens.slider`, host `sag.ts`): the `Slider` VM may carry the boolean `bent`. The host sets it
  while it draws the Slider itself, bent toward the pointer that drags it and springing back after the release (never
  from keys, never under Reduce Motion), and clears it once that is over; meanwhile the kit hides its straight track,
  ticks and thumb and keeps its label (the generated kits fade them over `switchMs`). The host bends only a Slider that
  also names four points (empty Shapes; it reads their world position in artboard px): `bendFrom` and `bendTo` (the ends
  of the track's center line), `bendThumb` (the thumb's center at the current value), `bendTicks` (the top middle of
  the first tick; the ticks are symmetric to the track), and only with the `Tokens` colors `sliderTrack`, `sliderFill`,
  `sliderTick`, `sliderKnob`, `sliderInk` (the track, its fill, the ticks, the thumb's face, the needle and the value
  bubble) and numbers `sliderLine`, `sliderKnobW`, `sliderKnobH` (px: the track's thickness, the thumb's size), all or
  none (kit-lint). Without them the kit's Slider is drawn as always. kitgen writes all of it for atelier, blueprint and
  hardware.
- Artboards are built on Rive Layouts and stretch to any rect (`Fit.Layout`). No fixed size, no scale-to-fit.
- Size rule: the host sets the artboard rect from the scene; the kit never reports its own size.
  Exception 1: `Text` height is read by `measure()` (SPEC 6.3), so the `Text` artboard should hug its content
  (auto height at the given width) if the editor allows it.
  Exception 2: a whole (non-layout) artboard must declare its size in the "Fixed sizes" list below. v0: none.
- Anything missing from a user kit falls back to the base Blueprint kit (one redrawn `Button` is a valid kit).
- Optional P3 artboards: `Backdrop`, `Overlay` (full-screen, SPEC 6.5), not checked beyond their name,
  and artboards named after OpenUI components (the `components` keys of `spec/openui-library.json`), also not checked beyond the name.
  Any other artboard name is a kit-lint error.
- `measure(style)` (Kit.measure) returns only the text size in that style. Paddings and primitive sizes come from Core, in
  `Tokens.space` units. `style` = a primitive name means the text run style of that artboard.
- `disabled` comes from Core in `SceneNode.props.disabled`. `focused` is set by the host from `core.focusedKey()`.
  `hover` and `pressed`: main path — the host forwards pointer events to the SM and the artboard's listeners set them
  (SPEC §6.2); fallback if probe S5 fails — the host sets the VM booleans itself.

## Prop types

`string`, `number`, `boolean`, `enum(a,b,...)`, `image`. `0..1` means number clamped to 0..1.
`tone` = `neutral, accent, positive, negative, warning` (as in the contract v0 scenes). `Text.style` follows the scene fixtures
(`caption`, not `small`). `Arc.thickness` is 0..1 of the radius. `measure(style)` also accepts primitive names that carry text
(`Button`, `Input`, `Tag`, ...).
Assumption: `Divider` and `Scrim` have only `tone` (SPEC 4.3).

## Primitives

<!-- kit-lint parses this table: Artboard | Props as name:type, comma separated | Interactive -->

| Artboard | Props | Interactive |
| --- | --- | --- |
| Surface | variant:enum(card,panel,inset,modal,header,clear), tone:enum(neutral,accent,positive,negative,warning) | no |
| Text | text:string, style:enum(h1,h2,h3,body,caption,label,code), tone:enum(neutral,accent,positive,negative,warning) | no |
| Number | value:number, prefix:string, suffix:string, decimals:number | no |
| Button | label:string, variant:enum(primary,secondary,tertiary,danger) | yes |
| Input | text:string, placeholder:string, caret:number, caretX:number, selX:number, selW:number, invalid:boolean, multiline:boolean | yes |
| Toggle | checked:boolean, kind:enum(checkbox,radio,switch), label:string | yes |
| Slider | value:number, label:string | yes |
| Select | label:string, open:boolean, invalid:boolean | yes |
| MenuItem | label:string, selected:boolean | yes |
| Tab | label:string, active:boolean | yes |
| Tag | label:string, tone:enum(neutral,accent,positive,negative,warning) | no |
| Divider | tone:enum(neutral,accent,positive,negative,warning) | no |
| Progress | value:number | no |
| Bar | value:number, tone:enum(neutral,accent,positive,negative,warning), horizontal:boolean | no |
| Arc | start:number, end:number, tone:enum(neutral,accent,positive,negative,warning), thickness:number | no |
| Segment | tone:enum(neutral,accent,positive,negative,warning) | no |
| Dot | tone:enum(neutral,accent,positive,negative,warning) | no |
| Ghost | kind:enum(block,line,chart) | no |
| Image | src:image | no |
| Scrim | tone:enum(neutral,accent,positive,negative,warning) | no |
| Fallback | text:string | no |

Notes: the `Select` chevron is a path (a stroked Shape in a 12x12 box), not a glyph: it looks the same in every kit and needs nothing from the kit's font. `Surface.variant` `clear` draws no background (OpenUI `Card` variant `clear`, A-12).
Telemetry props (b49.23, optional VM properties; the host skips absent ones): a node of a component that reads a `Query` gets `loading:boolean`,
`refetching:boolean`; a `Button` whose action runs a `Mutation` gets `mutationStatus:enum(idle,pending,success,error)`. Not in the table: no Query/Mutation, no props.
`Bar.value` is carried by the rect (the host sizes the bar to it, SPEC §5.3); the kit does not draw it.
`Slider.value`, `Progress.value`, `Bar.value`, `Arc.start`, `Arc.end`, `Arc.thickness` are 0..1. `Segment` length = rect width,
angle = `SceneNode.rotate` (set by host, not a VM prop). `Number.value` is animated by the kit itself.
`Input.caretX` is the caret's x in px from the start of the text; the host sets it from the kit's metrics (Core neither
sends nor reads it). `Input.caret` stays the character index.
`Input.selX` and `Input.selW` are the selection's start x and width in px, measured like `caretX`; `selW` 0 draws no bar. With a
selection the host sends `caretX` 0: the caret then stands at the right end of the bar (the bar and the caret are flex items
of one row).

Fonts: Russian Cyrillic (U+0401, U+0410..044F, U+0451) in a kit's font is optional (ADR-0016). A kit without it draws Russian text as boxes; `kit-lint` prints a warning that names the kit (it does not fail). Space Grotesk (Hardware) is such a font.

## Optional artboards

<!-- kit-lint parses this table like the one above; a kit may omit these, even the base kit -->

| Artboard | Props | Interactive |
| --- | --- | --- |
| Icon | name:string, tone:enum(neutral,accent,positive,negative,warning), size:number | no |

Notes: `Icon` is drawn by the host for the `Icon` node (it is not one of the 21 primitives; without the artboard the node
stays empty). The artboard is one text run of one glyph in the icon font embedded in the kit (Lucide, subset).
`Icon.name` holds the glyph character, not the icon name: the host looks the icon name up in `<kit>.icons.json` next to
the kit (`{ "neutral": "<glyph>", "names": { "<icon name>": "<glyph>" } }`; an unknown name takes `neutral`; a kit
without the file uses the base kit's). `size` is the font size in px; the glyph is centered in the artboard rect, `tone`
colors it like `Text.tone`.

## Fixed sizes

None in v0.

## Checking a redrawn primitive in the sandbox

Run `npm run dev` and open the sandbox (the root page). Drop the `.riv` anywhere on the page, together with its
`.metrics.json` if it has one (without it the base Blueprint kit measures the text). The kit is swapped live over the base
kit; the scene on screen stays. A kit dropped without its metrics also gets the `Input` caret and selection (`caretX`,
`selX`, `selW`) from Blueprint's metrics: a redrawn `Input` in another font or size shows its caret off the text until
its `.metrics.json` is dropped with it. A metrics file needs the type styles (`h1` `h2` `h3` `body` `caption` `label` `code`); a
primitive without its own entry is measured in the style the base kits draw it in (`Number` in `h1`, `Tag` and `Fallback`
in `caption`, the controls in `label`), so add an entry only for a primitive you draw at another size.

Symbols the kit font has no glyph for would draw as empty boxes, so the host replaces the common ones with characters the
font has (`→` with `->`, `↑` with `˄`, `−` with `-`, `✓` with `+`; the table is `src/modules/web/kit/glyphs.ts`) and
measures the text so. A symbol your font does draw must be in the `advances` of your metrics file, or it is replaced too.

- The toast at the top reads `<file>: N/21 KIT.md artboards · from blueprint: ... · skipped: ... · swap N ms`. `N/21` is
  how many primitives the file defines, `from blueprint` lists the ones the base kit still draws, `skipped` lists
  artboards that are not primitives of the table above; each of these two parts shows only when its list is not empty.
  A file that does not load leaves the current kit, and the toast says why.
- The theme select gains the file's name: switch between it and `blueprint` to compare the two on the same scene. The
  canvas background follows the file name: a file named after a built-in theme (`atelier.riv`, `blueprint.riv`, `hardware.riv`) gets that theme's, any other name gets Blueprint's.
- Pick a replay that uses the primitive (`settings` has inputs, tabs and buttons; `q4-revenue` has cards, a chart and a
  table) and press Play: the old scene plays `exit`, the new one plays `enter`. Hover, press and type on the canvas to
  see the interactive states.
- The renderer select (`rive` / `2d`) shows the same scene in the 2D debug renderer, which uses no kit: the plain rects
  to compare your drawing with.
- `strict` turns ghosts off, from the next Play.
- `?debug` in the address or the `` ` `` key shows the overlay: fps, node count, kit swap time.

A dropped file is not linted. `npm run kit-lint -- <kit>.riv` checks names and property types from the manifest
`<kit>.manifest.json` next to the file (kitgen writes it; its format is at the top of `kits/kit-lint.ts`).

## Trial .riv for the human (H1, PHASE0 section 5)

Goal: prove in the Rive editor and in the web runtime that names, view models, state machines and layouts work.
Do exactly this, with exactly these names. Build with Rive Layouts; do not set a fixed artboard size.

File 1: `playground/probe/probe-a.riv`. File 2: `playground/probe/probe-b.riv` = the same file saved again with a different accent color
(for example a different `Surface` fill and `Button` fill). Names must stay identical in both.

Enums are defined per file in Rive, so create these four enum definitions in the Data panel with exactly these names:
`Tone` (neutral, accent, positive, negative, warning), `SurfaceVariant` (card, panel, inset, modal, header),
`TextStyle` (h1, h2, h3, body, caption, label, code), `ButtonVariant` (primary, secondary, tertiary, danger).
Use them for `tone`, `variant` and `style` below.

Artboards (3), with the names below:

1. `Surface`: one layout container filling the artboard, rounded rectangle with a fill color.
   - View model `SurfaceVM`: enum `variant` (card, panel, inset, modal, header), enum `tone` (neutral, accent, positive,
     negative, warning), triggers `enter`, `exit`.
   - State machine `SM`: `enter` plays a short fade+scale in, `exit` plays it out. `tone` or `variant` changes the fill.
2. `Text`: a text run inside a layout, auto height, wraps at the artboard width.
   - View model `TextVM`: string `text` (bound to the run), enum `style` (h1, h2, h3, body, caption, label, code),
     enum `tone`, triggers `enter`, `exit`.
   - State machine `SM`: `enter`/`exit` as above; `style` changes font size.
3. `Button`: a layout with a background and a text run, stretches to any width and height.
   - View model `ButtonVM`: string `label` (bound to the run), enum `variant` (primary, secondary, tertiary, danger),
     booleans `hover`, `pressed`, `focused`, `disabled`, triggers `enter`, `exit`.
   - State machine `SM`, two paths for hover/pressed (both required):
     1. Listeners on the background: Pointer Enter/Exit set `hover`, Pointer Down/Up set `pressed`. If the editor cannot set
        VM data from a listener, the listener drives the same hover/pressed states of the SM directly.
     2. Transitions on the VM booleans `hover` and `pressed`.
     Looks: `hover` slightly brighter, `pressed` scaled down, `disabled` dimmed, `enter`/`exit` as above.

Global view model `Tokens` (Data panel, `+`, Global View Model; number fields): `space`, `radius`, `textScale`, `springStiffness`, `springDamping`,
`enterStagger`. Bind `radius` to the `Surface` and `Button` corner radius, `space` to padding, if possible.

Checks before sending: (a) resize the artboard in the editor to very small and very large, layout must follow;
(b) fire the `enter` then `exit` triggers from the Data panel (the VM instance, not the SM inputs inspector), both play; (c) toggling `hover` and `pressed`
in the Data panel changes the look; (d) export `probe-a.riv` and `probe-b.riv`, same artboard/VM/SM names, different colors; (e) in the editor preview, hovering and pressing the `Button` changes the look.

Send: both `.riv` files, the Rive plan name (watermark-free export needed), and a note if any name above could not be used.
