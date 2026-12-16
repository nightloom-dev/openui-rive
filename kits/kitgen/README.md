# kitgen

Writes Rive kits (`.riv`) from code, without the Rive editor (ADR-0012).

```bash
npm run kitgen                                     # regenerate every kit (list in build.ts)
node kits/kitgen/check-keys.ts <rive-runtime dir>  # check riv.ts keys against the runtime headers
```

Each kit writes three files next to each other:

- `<kit>.riv`: the kit, with the font embedded.
- `<kit>.manifest.json`: the artboards, view models, state machines and `Tokens` read back from the written
  objects, for `kits/kit-lint.ts`.
- `<kit>.metrics.json`: font advances (Latin, Cyrillic, punctuation; `fallback` = the widest), ascender/descender,
  and per text style (`h1`…`code`) and primitive text run: `size`, `lineHeight` and `firstLine`, all in px. Text of
  n lines is `firstLine + (n - 1) * lineHeight` high, as the runtime lays it out (formula and source in
  `metrics.ts`). Kerning is not included.

`tests/kits/kitgen.test.ts` fails if a committed kit file differs from what the generator writes now.

## Files

- `riv.ts`: binary writer, the table of objects and keys (`defs`), id numbering (`RivFile`), manifest.
- `metrics.ts`: reads advances from the TrueType font.
- `button.ts`: the probe kit (`playground/probe/gen/button.*`, e2e `ac-0.5-kitgen`).
- `build.ts`: the kit list and the `kitgen` entry.
- `check-keys.ts`: checks `defs` against rive-runtime's `include/rive/generated/**/*_base.hpp`.

## Runtime version

Format 7.6. Keys are checked against rive-runtime `d729d2a34a6b99baf0764c46784e62880c5439ba`, the submodule of
rive-wasm tag `2.60.0` (`@rive-app/webgl2-advanced` 2.60.0): `ok: 47 kinds match`. After bumping the runtime package,
find the new submodule commit (`gh api repos/rive-app/rive-wasm/contents/wasm/submodules/rive-runtime?ref=<tag>`),
fetch `include/rive/` at that commit (sparse checkout, outside git), run `check-keys.ts` on it, then the e2e.
`dev/defs/*.json` is no longer in the public rive-runtime repo; the generated headers hold the same data.

## Font

`fonts/NotoSans-Regular.ttf`: Noto Sans 2.004, Copyright 2015 Google LLC, licensed under the SIL Open Font License
1.1 (`fonts/OFL.txt`). It is embedded unmodified (the full font, not a subset) into every generated `.riv`.
