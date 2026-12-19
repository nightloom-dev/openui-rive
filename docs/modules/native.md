# Module native

- Owner: unwinned (see OWNERS)
- Paths: `native/` (does not exist yet)
- Contracts: `src/contracts` (scenes as NDJSON), `kits/KIT.md`
- Related ADR: none

## Purpose

A native C++ window that draws the same scenes with the same kits (SPEC §9, AC-26): proof that Core's output and a
kit are enough for a host that is not a browser. Priority P2, outside `scripts/verify`.

## State

Not built. AC-26 has a go/no-go on 2026-12-20 04:00Z; the default is no-go. Nothing in the repo depends on it.

## What AC-26 asks for

- `core-cli`: a replay stream in, scenes out as NDJSON (unit tested).
- A window that loads `editorial.riv`, draws the replay and swaps the kit on a key.
- `--screenshot`: a non-empty image.
- Build steps in `native/README.md`.

## Notes for workers

- The web host (`src/modules/web/host/`) is the reference for what a host does with a scene: diff by key, one
  artboard, state machine and view model instance per node, props written by type, rects on device pixels, text
  width from the kit's metrics (`docs/modules/web.md`).
- A new toolchain or dependency (rive-runtime for C++, a window library) needs an ADR first.
