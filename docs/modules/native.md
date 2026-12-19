# Module native

- Owner: unwinned (see OWNERS)
- Paths: `native/` (does not exist yet)
- Contracts: `src/contracts` (scenes as NDJSON), `kits/KIT.md`
- Related ADR: none

## Purpose

A native C++ window that draws the same scenes with the same kits (SPEC §9, AC-26): proof that Core's output and a
kit are enough for a host that is not a browser. Priority P2, outside `scripts/verify`.

## State

Not built. SPEC §9 sets a go/no-go on 2026-12-20 04:00Z: on a no-go the window is cut from the video and the README
and the web host stays complete. The unwinned lead's plan is no-go unless a human decides otherwise. Nothing in the
repo depends on it.

## What AC-26 asks for

- `core-cli`: a replay stream in, scenes out as NDJSON (unit tested).
- A window that loads `editorial.riv`, draws the replay and swaps the kit on a key.
- `--screenshot`: a non-empty image.
- Build steps in `native/README.md`.

## What SPEC §9 already fixes

- Stack: C++17, `rive-runtime`, GLFW, the GL backend of the Rive Renderer. `rive-runtime` is fetched by a script
  (`native/fetch-deps.sh`, into an ignored folder), not a submodule (CONFLICTS R-8).
- Core runs as a child process: `node dist/core-cli.js --stream <stream.jsonl> --kit kits/editorial.riv`; scenes
  come on stdout as NDJSON, input (mouse, the GLFW char callback) goes to stdin as `HostEvent`.
- The C++ side repeats the host's logic: a pool by key, props into the view model, drawing into the rect, hot-swap
  on a key. Timebox: one day.
- SPEC and AC-26 name `playground/streams/q4.jsonl`; the file is `q4-revenue.jsonl`.

## Notes for workers

- The web host (`src/modules/web/host/`) is the reference for what a host does with a scene: diff by key, one
  artboard, state machine and view model instance per node, props written by type, rects on device pixels, text
  width from the kit's metrics (`docs/modules/web.md`).
- A new toolchain or dependency (rive-runtime for C++, a window library) needs an ADR first.
