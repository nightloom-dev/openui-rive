# KIT.md v0: kit contract

Owner: unwinned. Changes only by PR with approve from the naezo lead (PHASE0 section 3).
Source of truth for names. SPEC sections 4.2, 4.3, 6.4. `scripts/kit-lint.ts` parses the table below, so keep its format.

## Rules

- One `.riv` = one theme. One artboard per primitive, artboard name = `Primitive` (exactly, case-sensitive).
- Every artboard has a view model named `<Primitive>VM` and a state machine named `SM`.
- VM property names are the keys of `SceneNode.props` (table below).
- Every artboard VM has triggers `enter` and `exit`.
- Interactive artboards (column "Interactive" = yes) also have boolean VM properties `hover`, `pressed`, `focused`, `disabled`.
- The file has one global view model `Tokens` with number fields `space`, `radius`, `textScale`, `springStiffness`,
  `springDamping`, `enterStagger` (`KitTokens`, `src/contracts`).
- Artboards are built on Rive Layouts and stretch to any rect (`Fit.layout`). No fixed size, no scale-to-fit.
- Size rule: the host sets the artboard rect from the scene; the kit never reports its own size.
  Exception: a whole (non-layout) artboard must declare its size in the "Fixed sizes" list below. v0: none.
- Anything missing from a user kit falls back to the base Editorial kit (one redrawn `Button` is a valid kit).
- Optional P3 artboards: `Backdrop`, `Overlay` (full-screen, SPEC 6.5), and artboards named after OpenUI components.
  Not checked by kit-lint beyond a warning.

## Prop types

`string`, `number`, `boolean`, `enum(a,b,...)`, `image`. `0..1` means number clamped to 0..1.
Assumption: the `tone` enum is `enum(neutral,accent,success,warning,danger)` in all kits (not fixed by SPEC; naezo to confirm).
Assumption: `Divider` and `Scrim` have only `tone` (SPEC 4.3).

## Primitives

<!-- kit-lint parses this table: Artboard | Props as name:type, comma separated | Interactive -->

| Artboard | Props | Interactive |
| --- | --- | --- |
| Surface | variant:enum(card,panel,inset,modal,header), tone:enum(neutral,accent,success,warning,danger) | no |
| Text | text:string, style:enum(h1,h2,h3,body,caption,label,code), tone:enum(neutral,accent,success,warning,danger) | no |
| Number | value:number, prefix:string, suffix:string, decimals:number | no |
| Button | label:string, variant:enum(primary,secondary,tertiary,danger) | yes |
| Input | text:string, placeholder:string, caret:number, invalid:boolean, multiline:boolean | yes |
| Toggle | checked:boolean, kind:enum(checkbox,radio,switch), label:string | yes |
| Slider | value:number, label:string | yes |
| Select | label:string, open:boolean | yes |
| MenuItem | label:string, selected:boolean | yes |
| Tab | label:string, active:boolean | yes |
| Tag | label:string, tone:enum(neutral,accent,success,warning,danger) | no |
| Divider | tone:enum(neutral,accent,success,warning,danger) | no |
| Progress | value:number | no |
| Bar | value:number, tone:enum(neutral,accent,success,warning,danger), horizontal:boolean | no |
| Arc | start:number, end:number, tone:enum(neutral,accent,success,warning,danger), thickness:number | no |
| Segment | tone:enum(neutral,accent,success,warning,danger) | no |
| Dot | tone:enum(neutral,accent,success,warning,danger) | no |
| Ghost | kind:enum(block,line,chart) | no |
| Image | src:image | no |
| Scrim | tone:enum(neutral,accent,success,warning,danger) | no |
| Fallback | text:string | no |

Notes: `Slider.value`, `Progress.value`, `Bar.value`, `Arc.start`, `Arc.end` are 0..1. `Segment` length = rect width,
angle = `SceneNode.rotate` (set by host, not a VM prop). `Number.value` is animated by the kit itself.

## Fixed sizes

None in v0.

## Trial .riv for the human (H1, PHASE0 section 5)

Goal: prove in the Rive editor and in the web runtime that names, view models, state machines and layouts work.
Do exactly this, with exactly these names. Build with Rive Layouts; do not set a fixed artboard size.

File 1: `kits/probe-a.riv`. File 2: `kits/probe-b.riv` = the same file saved again with a different accent color
(for example a different `Surface` fill and `Button` fill). Names must stay identical in both.

Artboards (3), with the names below:

1. `Surface`: one layout container filling the artboard, rounded rectangle with a fill color.
   - View model `SurfaceVM`: enum `variant` (card, panel, inset, modal, header), enum `tone` (neutral, accent, success,
     warning, danger), triggers `enter`, `exit`.
   - State machine `SM`: `enter` plays a short fade+scale in, `exit` plays it out. `tone` or `variant` changes the fill.
2. `Text`: a text run inside a layout, auto height, wraps at the artboard width.
   - View model `TextVM`: string `text` (bound to the run), enum `style` (h1, h2, h3, body, caption, label, code),
     enum `tone`, triggers `enter`, `exit`.
   - State machine `SM`: `enter`/`exit` as above; `style` changes font size.
3. `Button`: a layout with a background and a text run, stretches to any width and height.
   - View model `ButtonVM`: string `label` (bound to the run), enum `variant` (primary, secondary, tertiary, danger),
     booleans `hover`, `pressed`, `focused`, `disabled`, triggers `enter`, `exit`.
   - State machine `SM`: `hover` slightly brighter, `pressed` scaled down, `disabled` dimmed, `enter`/`exit` as above.
     Do not use editor pointer listeners for hover/pressed: the host drives these booleans from the VM.

Global view model `Tokens` (number fields): `space`, `radius`, `textScale`, `springStiffness`, `springDamping`,
`enterStagger`. Bind `radius` to the `Surface` and `Button` corner radius, `space` to padding, if possible.

Checks before sending: (a) resize the artboard in the editor to very small and very large, layout must follow;
(b) in the state machine inspector, firing `enter` then `exit` plays both; (c) toggling `hover` and `pressed`
changes the look; (d) export `probe-a.riv` and `probe-b.riv`, same artboard/VM/SM names, different colors.

Send: both `.riv` files, the Rive plan name (watermark-free export needed), and a note if any name above could not be used.
