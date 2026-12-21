# kitgen

Writes Rive kits (`.riv`) from code, without the Rive editor (ADR-0012).

```bash
npm run kitgen                                     # regenerate every kit (list in build.ts)
node kits/kitgen/check-keys.ts <rive-runtime dir>  # check riv.ts keys against the runtime headers
```

Each kit writes four files next to each other:

- `<kit>.riv`: the kit, with the font embedded.
- `<kit>.manifest.json`: the artboards, view models, state machines and `Tokens` read back from the written
  objects, for `kits/kit-lint.ts`.
- `<kit>.icons.json`: icon name → glyph for the optional artboard `Icon` (`icons.ts`, the font in `fonts/lucide/`).
- `<kit>.metrics.json` (from the kit's own font when its theme sets `Theme.font`, else Noto Sans; `Theme.mono` adds a second FontAsset and takes `styles.code` and `code` (own advances, read by `Kit.measure` for style code) from the monospace font; an own font must have
  `REQUIRED` of `metrics.ts`: Latin, Latin-1, running-text punctuation (Russian Cyrillic, U+02C2..02C5 and ‣ U+2023 are optional; kit-lint warns about a kit without Cyrillic: the Select chevron is a path), else kitgen fails with the font name and range; families live in `fonts/<family>/` with their OFL.txt, ADR-0016): font advances (Latin, Cyrillic, punctuation, and the arrows, math operators, shapes and
  dingbats the font has: a host replaces a fixed set of the ones it lacks, `src/modules/web/kit/glyphs.ts`; `fallback` = the widest), ascender/descender,
  and per text style (`h1`…`code`) and primitive text run: `size`, `lineHeight` and `firstLine`, all in px. Text of
  n lines is `firstLine + (n - 1) * lineHeight` high, as the runtime lays it out (formula and source in
  `metrics.ts`), and `kerning`: the 'kern' pairs of the font (GPOS PairPos) packed into classes.

`tests/kits/kitgen.test.ts` fails if a committed kit file differs from what the generator writes now.
`RivFile.bytes()` refuses a file whose ids point at the wrong kind of object (a styleId naming a Fill, a VM value
naming a property of another type, a bind or a keyframe whose type does not match, a bind that reads the view model
of another artboard instead of its own or a global one, also through a converter): the runtime would load it and
silently draw nothing (`RivFile.check`, `refs` in `defs`).

## Files

- `riv.ts`: binary writer, the table of objects and keys (`defs`), id numbering (`RivFile`), manifest.
- `metrics.ts`: reads advances from the TrueType font.
- `button.ts`: the probe kit (`playground/probe/gen/button.*`, e2e `ac-0.5-kitgen`).
- `theme.ts`: `themeKit` writes a kit from a `Theme`: fonts, enums, view models, `Tokens`, then each primitive's
  artboard (its drawing) and its state machine (ADR-0021 p.3). `draw.ts`: the `Theme` type and the building blocks a
  drawing uses (`context`: artboard, layout, fill, stroke, text, control, veils, interactive). `primitives.ts`: the
  shared drawing, one function per primitive (`DRAW`). `kits/<kit>/`: what a kit draws its own way (`Theme.draw`), one
  file per family: `materials.ts` (Surface, Text, Divider, Scrim, Ghost, Fallback), `controls.ts` (Button, Tab, Toggle,
  Tag, MenuItem), `values.ts` (Slider, Progress, Bar, Arc, Segment, Dot), `fields.ts` (Number, Input, Select, Image,
  Icon), gathered by `index.ts`; a primitive the kit does not draw comes from `DRAW` in the kit's theme. A drawing
  makes its own artboard (`artboard`, `toned` or `control`), else kitgen fails.
  The 21 primitives drawn in a `Theme`; the themes are in `themes.ts`, the base kit is Blueprint
  (`kits/blueprint.*`, kit-lint full mode). View models, props and enum values come from the KIT.md table; the look (colors, type scale,
  outlines, focus ring, Tokens defaults) and the motion (enter/exit curves, keyframe interpolation, switch blend, Ghost
  pulse, count-up) are the theme. Page `playground/probe/gen/kit.html` (`window.kit`, `window.loadKit(name)`), e2e
  `ac-15-kitgen`.
  Interactive primitives (K2): pointer enter/exit/down/up listeners on the artboard itself (not the inset root, so the outer 1.5 px of the focus ring hover too) write the VM booleans `hover` and
  `pressed` (SPEC §6.2 main path), and SM layers switch the look on those booleans, so a host that writes them itself
  (fallback) gets the same frames; hover and press show only while `disabled` is false. `focused` draws a ring along
  the inside of the artboard edge, the body 3 px in; `disabled` dims the body. The Input caret stands
  `Input.caretX` px from the start of the text (the host measures the text before the caret; the index `Input.caret`
  is not drawn); `Input.selX`/`selW` draw a translucent selection bar (0 wide: none) before the caret, so with a selection the host sends `caretX` 0; a single line text longer than the field scrolls to the caret while focused. The caret does not blink: a looping layer would keep a focused Input from ever settling
  (frames compared by hash in the e2e, a host that idles when nothing changes).
  K3: `Number` prints `value` through a file level converter group (ease over 0.6 s, then to-string with `decimals`
  bound on it), so a new value counts up. `Arc` draws a trim path (start..end, clockwise from 12 o'clock) of a band
  stroked 256 px wide around a hole of 1 - `thickness` of the circle, clipped by the circle (the largest square of
  the rect); a ring thicker than 256 px (a pie over 512 px across) misses its outer edge. `Ghost` switches its
  `kind` with Yoga `display: none` and pulses its colors in a looping layer. `Image` binds the VM image to an Image
  (fit cover) over a placeholder panel; the host sets it with `ViewModelInstanceAssetImage.value(decoded image)`.
- `themes.ts`: the three kits (ADR-0020), the same generator with other parameters, `kits/<name>.*`: `blueprint`
  (the base and default kit: milk lines on Prussian blue, card outlines draw themselves on enter, square corners, a
  stiff wire spring; JetBrains Mono), `atelier` (warm paper, ink buttons, an eased enter, a soft spring; Geist, JetBrains
  Mono for `code`), `hardware` (a dark tactile instrument, LED tones, a tight spring with a micro rebound; Martian
  Mono; a module's status LED burns green while `neutral`, shows white for 3 frames on enter and flares on enter,
  `patched` and `pulse`, no breathing: a looping layer would keep the scene from settling). All 21 primitives each
  (kit-lint full mode in `tests/kits`); `textScale` stays 1, the type scale is in the styles and `metrics.json`. e2e
  `ac-15-themes`.
- `components.ts`: the demo components `kits/components/Rating.riv` and `Gauge.riv` with their `.openui.json` sidecars
  (not kits: one artboard each); exports the sizes and press centers the tests use.
- `icons.ts`: the icon table. Every kit gets the optional artboard `Icon` (KIT.md, "Optional artboards"): one text run of
  one glyph of the embedded Lucide subset (`fonts/lucide/`, second font asset), `name` the glyph, `size` bound to the
  font size, `tone` the ink. Drawn pixels are not checked in Node (the runtime there has no renderer).
- `effects.ts`: helpers for kit code (ADR-0021): `shadow`, `innerShadow`, `glow` (a copy of the shape with a Feather and
  an offset), `filled` and `stroked` (solid color or linear/radial gradient, `dash` lengths, `blur`), `dashed` (dashes
  a Stroke already made, of a shape or a layout), `layoutFill` (a paint of a layout's own rounded box: it keeps the size
  the host gives), `clipped` (ClippingShape), geometry `rectangle` (radii) and `ellipse`. `defs` holds LinearGradient,
  RadialGradient, GradientStop, Feather, DashPath, Dash, Rectangle, Ellipse and ClippingShape; runtime 2.60 loads all of
  them (`ok: 78 kinds match`). Blueprint's fields use `dashed`; Atelier draws its shadows as gradient bands (b49.164);
  `tests/kits/kitgen.test.ts` opens an artboard with each. Node has no renderer: how they look is not checked there.
  The webgl2 renderer draws a Fill with a Feather only by the clockwise fill rule (`fillRule` 2, `CLOCKWISE`; other rules
  draw nothing): `filled` with `blur` sets it, `RivFile.check()` refuses a feathered Fill without it. A Stroke's Feather
  draws by any rule.
- `build.ts`: the kit list and the `kitgen` entry.
- `check-keys.ts`: checks `defs` against rive-runtime's `include/rive/generated/**/*_base.hpp`, and which kinds take an
  artboard slot against the `claimsArtboardSlot` overrides in the other `include/rive` headers (Component,
  KeyFrameInterpolator and UserInput claim one, Artboard does not).

## Runtime version

Format 7.6. Keys are checked against rive-runtime `d729d2a34a6b99baf0764c46784e62880c5439ba`, the submodule of
rive-wasm tag `2.60.0` (`@rive-app/webgl2-advanced` 2.60.0): `ok: 78 kinds match`. After bumping the runtime package,
find the new submodule commit (`gh api repos/rive-app/rive-wasm/contents/wasm/submodules/rive-runtime?ref=<tag>`),
fetch `include/rive/` at that commit (sparse checkout, outside git), run `check-keys.ts` on it, then the e2e.
`dev/defs/*.json` is no longer in the public rive-runtime repo; the generated headers hold the same data.

## Font

`fonts/NotoSans-Regular.ttf`: Noto Sans 2.004, Copyright 2015 Google LLC, licensed under the SIL Open Font License
1.1 (`fonts/OFL.txt`). It is embedded unmodified (the full font, not a subset) into every generated `.riv`.
