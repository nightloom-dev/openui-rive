# ADR-0004: Rive runtime for the web host

- Status: accepted (2026-12-17; was provisional until the M0 probes S1–S6 reported)
- Date: 2026-12-16
- Machine/author: unwinned
- Task: openui_rive-ejy.4 (U2)

## Context

The web host draws the whole scene on one WebGL2 canvas with many artboard instances, per-instance View Models and the
Rive Renderer (SPEC §6.1). The probes need the runtime before anything else in `web` and `playground` can start
(R-11: API names come from the TZ and are confirmed by AC-0.4…AC-0.6).

## Options

1. `@rive-app/canvas` — high-level, one canvas per animation, Canvas2D renderer.
2. `@rive-app/webgl2` — high-level, one canvas per animation, Rive Renderer.
3. `@rive-app/webgl2-advanced` — low-level: own render loop, many artboards on one canvas, direct access to
   artboards, state machines and View Model instances, Rive Renderer.

## Decision

Option 3, `@rive-app/webgl2-advanced` as a runtime dependency. It is the only option that fits one canvas with
hundreds of instances and an own `requestAnimationFrame` loop (SPEC §6.1). If probe S2 fails, R-11 applies
(`to:human`, Rive-dependent tasks deferred).

## Consequences

- `web` and `playground/probe/` import the runtime; Core does not (INV-6 unchanged).
- The WASM file is loaded at runtime; the build must serve it as a static asset.

## Outcome

Probes S1–S6 and S8 (list part) reported GO (2026-12-17): 300 instances with their own view model instances on one canvas, hot swap, Layouts, pointer into the VM. R-11 did not trigger. API names, limits and numbers: `docs/architecture/contracts/rive.md`. Runtime version changes go through an ADR.
