# Module playground

- Owner: unwinned (see OWNERS)
- Paths: `playground/`; unit tests in `tests/playground/`; the sandbox page is `index.html` at the repo root
- Contracts: `src/contracts` (scenes, `HostEvent`), `docs/architecture/contracts/llm.md` (replay format, BYOK)
- Related ADR: ADR-0003 (repo layout, Vite)

## Purpose

Pages that glue the modules together: the public sandbox (SPEC §7.3) and the pages the e2e specs drive. Nothing
here is part of the npm package.

## Pages

- Sandbox, `/` (`playground/main.ts`): a replay or a live answer goes chunk by chunk into the real Core; the Rive host
  draws the scene with a kit and sends pointer and text input back to Core; the DOM mirror sits over the canvas.
  Controls (the Studio shell, `docs/design/studio`): a top bar of cells: the scenario menu (`replay-select` button, `replay-option` items), the kit segment (`theme-select` radiogroup of every `kits/*.riv` in name order, Atelier | Blueprint | Hardware, a swatch of the kit's background), 3-up (the same three kits side by side), X-Ray, Watch .riv, Play, Settings (renderer `rive` or the draw-only 2D debug one, speed 0.5, 1, 2, 4), telemetry (Remounts, FPS, Hot-Swap), the Tests button (opens the report modal) and Get Code (a `mount` snippet with the active kit, `npm i openui-rive`, Copy share link). The shell's accent follows the active kit (`accent.ts`: hue and chroma of `Tokens.chart[0]`). Kit hot-swap, "Show unresolved slots (diagnostic)" (`ghosts-toggle`: Core with ghosts, off by default, `?ghosts=1`; the `stream-ghosts` replay turns it on), Play; "Jittery network" (`jitter-toggle`: the replay arrives in bursts of 6 chunks with pauses between; applies to the next run), a request field, a key field and Send for live mode. A
  `.riv` dropped on the page (with its `.metrics.json`, or without) becomes a theme. Without WebGL2 or the wasm the
  page stays on the 2D renderer. `?debug` or the backtick key shows the overlay: fps, node count, kit swap time, time
  to the first ghost (`overlay.ts`). `window.sandbox`: a promise of `{ host(), core(), kit, swapped() }`, what the e2e
  specs and `bench --swap` drive.
  - The dock under the canvas: row 1 is the request field with the mode menu (`mode-button`: Patch | New UI), the key popover
    (`key-pop`, Anthropic only, in memory), Send (live only in New UI; a live patch waits for a patch mode in `llm`), the ready
    patch (`patch-button`: a recorded patch whose base is the program on screen, applied to the same Core) with Undo
    (`undo-button`, `Core.reset` to the program before) and `+ .riv Component` (`add-component`, opens the shelf row); row 2 is
    Play, the tape (a cell per chunk, `chunk-count`) and Dev (`settings`: Watch local .riv, Speed, Jittery network, 2D Debug,
    errors()). A `.riv` dropped on the window asks `drop-modal`: `drop-as-kit` or `drop-as-component`. No pause or seek yet:
    `player.ts` has none.
  - `replays.ts`: the recorded streams of `playground/streams/*.jsonl` (the 8 scenarios, `q4-revenue` first, and
    `probe`) and hand-made fixtures (among them `nodes-300` and `showcase`, the six objects of a kit's reference page,
    `showcase.ts`); `player.ts` pushes chunks on a timer scaled by the
    speed. The sandbox's player has the host's pacing on (`createPacer`, ceiling 200 ms): chunks leave evenly, and
    the end of the run flushes what is queued before `end`.
  - `live.ts` (AC-21): the user's own key, sent from the page straight to the provider; loaded on the first request.
    The key is read from its field when Send is pressed and kept nowhere else. An error, an empty answer or an
    answer that is not whole is shown in the toast; what was drawn stays.
  - The inspector (`inspector.ts`, `inspector`): tabs `tab-code`, `tab-state`, `tab-spec`. Code: the run's OpenUI Lang
    in `source`, one `.L` row per line (number by a CSS counter, highlight, the streamed line `.strm`, a patch's `add` and
    `del` lines on the merged program, error lines `.e`; the text content stays the stream's, one append per chunk),
    `code-status`, `errors`, and a transparent textarea `code-input` over the rows: once the stream ends an edit resets the
    same Core (keys kept, no remount) and restores `$state`. $state: `state-<name>` fields (JSON, else text; `restoreState`)
    and the event log `state-log` (vmChange, @action, Mutation, Patch, Undo, $state; `log-clear`). Spec & .riv: `riv-list`,
    `prompt-fragment` (the system prompt's signature lines), the LibrarySpec groups `spec-list` with `spec-filter`, the
    hint; the Gallery and Conformance report links sit under every tab. The left edge `insp-resize` sets the width (320 px to min(760 px, 60 %), double click resets);
    from 961 px `insp-collapse` folds it into the 44 px rail `insp-rail`.
  - `sandbox.css`: the shell's tokens ("Монтажный стол", font Recursive) and layout. It
    styles the shell's own classes only: the DOM mirror and the host's text field sit in the body and keep the browser's defaults. From 961 px the inspector stands beside the stage.
- Host page, `/playground/host/index.html` (`?kit=<url>`): the host on contract scenes, `window.hostPage` (e2e AC-9,
  AC-11, AC-19).
- Kit loader page, `/playground/kit/index.html`: `window.kitPage`, `loadKit` results as plain data (e2e AC-13).
- Kit probe, `/playground/probe/gen/kit.html`: one artboard of a generated kit at a time in the real runtime,
  `window.kit`, `window.loadKit(name)` (e2e `ac-15-kitgen`, `ac-15-themes`); `/playground/probe/gen/index.html`:
  the probe Button kit (`ac-0.5-kitgen`).
- Runtime probes, `/playground/probe/index.html`: the M0 probes of the Rive runtime, `window.__probe`
  (`playground/probe/README.md`, e2e `ac-0.4` to `ac-0.6`). Its stage (`probe/stage.ts`) is frozen; new code builds
  on `createHost`.
- Kit compare, `npm run kit-compare -- <kit> [--object Slider]` (`kit-compare.ts`, ADR-0021): the reference page
  `kits/kitgen/design/<kit>/showcase/` beside the sandbox (`?kit=<kit>#scenario=showcase`) in headless Chromium, no
  network; `.longhaul/tmp/kit-compare/<kit>/<Object>.png` (reference left, ours right) and `all.png`.
- Bench, `/playground/bench/index.html` and `npm run bench`: first Core's bench tests (`vitest run bench`), then
  `bench/run.ts`: N nodes scrolling on the host in headed Chromium 1223, a JSON report; `--swap` times the kit swaps
  in the sandbox (AC-12, AC-13). Without that Chromium (or `CHROMIUM=<path>`) the page part is skipped with exit 0.

## Studio

Stage per `docs/design/studio`. Artboards `.ab` on the table `.canvas`, a label `.ptag` over each;
nothing between body and the Rive stage is positioned (overlays place by `offsetLeft/Top`). 3-up: the
active kit has the accent ring, `threeup-tag-<kit>` makes a kit active, an open inspector folds into the rail.
X-Ray: table grid, `.xb` boxes, the `.xbar` strip (`xray-panel`, `ghosts-toggle`); code ↔ box on the active one only.
Adaptive per prototype :807-843 (≤960, ≤640, `pointer: coarse`, reduced motion).

## Depends on

`src/index.ts` (`createCore`), `src/modules/web` (host, kit loader, mirror), `src/modules/llm` (provider, prompt,
scenario list), `src/modules/debug` (the 2D renderer), `src/contracts`, the kits in `kits/`,
`spec/openui-library.json` (live mode's system prompt), `@rive-app/webgl2-advanced`; the bench runner also `vite` and
`@playwright/test`.

## Notes for workers

- e2e helpers for the sandbox are in `e2e/sandbox.ts` (`playOnRive`, `nodes`, `inView`, `onScreen`, `frameAt`);
  elements are found by `data-testid`; a stream has ended when the `source` element has `data-ended="1"`.
- The dev server's dependency cache is shared between worktrees: run one Playwright run at a time.
- A replay must play without a key and without a request to a model provider: the public sandbox and CI have
  neither (kits and streams are the page's own files).
- Not done: the gallery and the conformance report pages (AC-22, openui_rive-0et.33) and their links in the sandbox
  panel.
