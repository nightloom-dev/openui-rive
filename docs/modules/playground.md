# Module playground

- Owner: unwinned (see OWNERS)
- Paths: `playground/`; unit tests in `tests/playground/`; the sandbox page is `index.html` at the repo root
- Contracts: `src/contracts` (scenes, `HostEvent`), `docs/architecture/contracts/llm.md` (replay format, BYOK)
- Related ADR: ADR-0003 (repo layout, Vite)

## Purpose

Pages that glue the modules together: the public sandbox (SPEC §7.3) and the pages the e2e specs drive. Nothing
here is part of the npm package.

## Pages

- Sandbox, `/` (`playground/main.ts`): a replay or a live answer goes chunk by chunk into the real Core; the Rive
  host draws the scene with a kit and sends pointer and text input back to Core; the DOM mirror sits over the canvas.
  Controls: renderer (`rive`, or the draw-only 2D debug renderer), replay, speed (0.5, 1, 2, 4), theme (hot-swap
  between the four kits), strict (Core without ghosts), Play; a request field, a key field and Send for live mode. A `.riv` dropped
  on the page (with its `.metrics.json`, or without) becomes a theme. Without WebGL2 or the wasm the page stays on
  the 2D renderer. `?debug` or the backtick key shows the overlay: fps, node count, kit swap time, time to the first
  ghost (`overlay.ts`).
  - `replays.ts`: the recorded streams of `playground/streams/*.jsonl` (the 8 scenarios, `q4-revenue` first) and
    hand-made fixtures (among them `nodes-300`); `player.ts` pushes chunks on a timer scaled by the speed.
  - `live.ts` (AC-21): the user's own key, sent from the page straight to the provider; loaded on the first request.
    The key is read from its field when Send is pressed and kept nowhere else. An error, an empty answer or an
    answer that is not whole is shown in the toast; what was drawn stays.
- Host page, `/playground/host/index.html` (`?kit=<url>`): the host on contract scenes, `window.hostPage` (e2e AC-9,
  AC-11, AC-19).
- Kit loader page, `/playground/kit/index.html`: `window.kitPage`, `loadKit` results as plain data (e2e AC-13).
- Kit probe, `/playground/probe/gen/kit.html`: one artboard of a generated kit at a time in the real runtime,
  `window.kit`, `window.loadKit(name)` (e2e `ac-15-editorial`, `ac-15-themes`); `/playground/probe/gen/index.html`:
  the probe Button kit (`ac-0.5-kitgen`).
- Runtime probes, `/playground/probe/index.html`: the M0 probes of the Rive runtime, `window.__probe`
  (`playground/probe/README.md`, e2e `ac-0.4` to `ac-0.6`). Its stage (`probe/stage.ts`) is frozen; new code builds
  on `createHost`.
- Bench, `/playground/bench/index.html` and `npm run bench` (`bench/run.ts`): N nodes scrolling on the host in
  headed Chromium, a JSON report; `--swap` times the kit swaps in the sandbox (AC-12, AC-13).

## Depends on

`src/index.ts` (`createCore`), `src/modules/web` (host, kit loader, mirror), `src/modules/llm` (provider, prompt,
scenario list), `src/modules/debug` (the 2D renderer), `src/contracts`, the kits in `kits/`,
`@rive-app/webgl2-advanced`.

## Notes for workers

- e2e helpers for the sandbox are in `e2e/sandbox.ts` (`playOnRive`, wait for `data-ended="1"` on the source);
  elements are found by `data-testid`.
- The dev server's dependency cache is shared between worktrees: run one Playwright run at a time.
- A replay must play without a key and without the network: the public sandbox and CI have neither.
- Not done: the gallery and the conformance report pages (AC-22, openui_rive-0et.33, naezo) and their links in the
  sandbox panel.
