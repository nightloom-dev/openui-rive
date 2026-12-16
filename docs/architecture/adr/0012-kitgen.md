# ADR-0012: Kits are generated from code (kitgen)

- Status: accepted
- Date: 2026-12-16
- Machine/author: unwinned
- Task: openui_rive-ejy.11 (spike), follow-up kit tasks in M1

## Context

The plan put ~25 h of Rive editor work on a human (probe file, Editorial with 21 primitives, themes 2–4). The spike
`openui_rive-ejy.11` showed that a TypeScript writer for the `.riv` binary format (7.6, keys from rive-runtime
`d729d2a3`, the commit built into `@rive-app/webgl2-advanced` 2.60.0) produces files the runtime loads and draws:
artboards on Layouts, text with an embedded font, View Models (bool, string, number, enum, trigger), the global
`Tokens` VM, data binding, state machines driven by VM values, pointer listeners writing to the VM, enter animations.

## Options

1. Human builds kits in the Rive editor (paid plan for splash-free export).
2. Generate kits with `kits/kitgen/` from KIT.md v0 and theme parameters; the editor is optional for visual polish.

## Decision

Option 2. `kits/kitgen/` emits `kits/<name>.riv`, the kit-lint manifest `kits/<name>.manifest.json` and
`kits/<name>.metrics.json` (font metrics per text style, for `Kit.measure` in the host and the kit stub in tests).
Themes 2–4 are the same generator with different parameters. Generated files are committed and a unit test checks
that the generator reproduces them byte for byte from the font committed in `kits/kitgen/fonts/` (with its OFL
licence).

## Consequences

- No Rive editor plan is needed; generated files carry no editor splash.
- Updating `@rive-app/webgl2-advanced` requires re-checking the key table against rive-runtime at the new submodule
  commit; e2e `ac-0.5-kitgen` fails loudly if loading breaks.
- KIT.md stays the single source of names; kitgen and kit-lint read the same table.
