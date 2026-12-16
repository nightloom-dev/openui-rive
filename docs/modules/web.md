# Module web

- Owner: unwinned (see OWNERS)
- Paths: `src/modules/web/` `tests/web/`
- Contracts: `src/contracts` (`Scene`, `SceneNode`, `KitTokens`), `kits/KIT.md` (artboards, view models, `Tokens`)
- Related ADR: ADR-0004 (`@rive-app/webgl2-advanced`)

## Purpose

Draws Core scenes with Rive on one WebGL2 canvas (SPEC §6). Done: the host (`host/`), the kit loader (`kit/`).
Next: input and DOM mirror (`input/`).

## Public API

`src/modules/web/index.ts`:

- `loadKit(rive, base, active?): Promise<LoadedKit>`: `{ riv, metrics }` sources. `LoadedKit`: `kit` (`Kit`:
  `tokens` merged active → base → defaults, `measure` from metrics), `files`, `resolve(primitive)` (active → base →
  `Fallback` → null), `dispose()` (after the host is destroyed).
- `createHost(canvas, opts): Host`. `opts`: `rive` (runtime), `kit` (`LoadedKit`), `dpr` (default
  `window.devicePixelRatio`, read every frame), `exitMs` (default 300), `height` (viewport CSS px; a taller scene
  scrolls; default the scene height). The rect spring takes `springStiffness` / `springDamping` from `kit.kit.tokens`.
- `Host.setScene(scene)`: diff by key. New key: artboard from `kit.resolve(primitive)` (null: no instance), SM `SM`,
  own VM instance, props, trigger `enter`. Gone key: trigger `exit`, removed after `exitMs`, drawn at its last z until
  then; a kit without an `exit` trigger loses the node at once. Kept key: only changed props are written, the rect
  springs.
- `Host.frame(dt)`: advance by `dt` seconds and draw. The host's own rAF loop calls it; tests call it directly.
- `Host.stats()`: `instances`, `exiting`, `created` (grows only with new keys), `drawn` (last frame), `scrollY`.
- `Host.destroy()`.

## Behaviour

- A prop missing from the next scene keeps its previous value in the VM: Core always sends the full prop set.
- Geometry (`host/diff.ts`): both rect edges are rounded to device px (`snap`), the artboard is `(x1 − x0) / dpr` CSS px
  wide (Fit.layout: artboard size = rect) and scaled by dpr. Neighbours share an edge at any dpr: no seams.
- Spring (`host/spring.ts`): damped spring per rect field, mass 1, substeps of 1/240 s; time comes only from `dt`.
- Clip: `SceneNode.clip` in scene px, drawn through `saveClipRect`/`restoreClipRect` of `WebGL2Renderer` (present in
  runtime 2.60.0, missing from its `.d.ts`; the host declares them). A node outside its clip or the viewport is not
  drawn.
- Scroll: wheel and touch move `scrollY` only while the scene can move that way: when it fits, or at the top/bottom edge, the page scrolls on.
  The offset is snapped to device px, so scrolling never changes a snapped size. Contract v0 has no per-container
  scroll offset: containers clip, the viewport scrolls.

## Depends on

`src/contracts`, `@rive-app/webgl2-advanced`.

## Notes for workers

- `playground/probe/stage.ts` (the probes' stage) has its own frozen lifecycle; new code builds on `createHost`.
- Unit tests run the host on a stand-in runtime with a kit from the real `loadKit` (`tests/web/host.test.ts`); pixels
  are checked in e2e (`e2e/ac-9.spec.ts`, `ac-11`, `ac-19`) on the kitgen Button kit via `playground/host/`, and in
  the sandbox (`e2e/ac-11-sandbox.spec.ts`, `playground/main.ts`).
