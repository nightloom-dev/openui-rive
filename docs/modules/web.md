# Module web

- Owner: see OWNERS
- Paths: `src/modules/web/` `tests/web/`
- Contracts: `src/contracts` (`Scene`, `SceneNode`, `KitTokens`), `kits/KIT.md` (artboards, view models, `Tokens`)
- Related ADR: ADR-0004 (`@rive-app/webgl2-advanced`)

## Purpose

Draws Core scenes with Rive on one WebGL2 canvas (SPEC §6). Parts: `host/` (with pointer and text input in `input/`), `kit/` loader, `mirror/`.

## Public API

`src/modules/web/index.ts`:

- `loadKit(rive, base, active?): Promise<LoadedKit>`: `{ riv, metrics }` sources. `LoadedKit`: `kit` (`Kit`:
  `tokens` active → base → defaults, field by field; the page `bg`, `backdropInk`, `backdrop` whole from the first file with
  `bg`; colours unsigned ARGB; `measure` from metrics), `files`, `artboards` (names),
  `resolve(primitive)` (active → base → `Fallback` → null), `drawable(text, p)` (`kit/glyphs.ts`), `runWidth(style, text, p)` (one
  line, spaces counted), `dispose()` (once no host uses it). Not a .riv: throws.
- `createHost(canvas, opts): Host`. `opts`: `rive` (runtime), `kit` (`LoadedKit`), `dpr` (default
  `window.devicePixelRatio`, read every frame), `exitMs` (default 300), `height` (at most viewport CSS px, or a function
  read every frame; a taller scene scrolls; default the scene height), `core` (Core's `dispatch`, `focusedKey`; without
  it the host only draws), `reducedMotion` (no enter stagger, no springs: a rect jumps to its target, VM `reveal` is 1;
  default `matchMedia('(prefers-reduced-motion: reduce)')` read at start). From `kit.kit.tokens`: the rect spring, `enterStagger` (ms).
- `Host.setScene(scene)`: diff by key. New key: artboard from `kit.resolve(primitive)` (null: no instance), SM `SM`, own
  VM instance, props; `enter` fires at `min(k, 12) × enterStagger` for the k-th new node of a frame (scene order),
  undrawn and unhit until then (`entered(key)`: false). Gone key: trigger `exit`, removed after `exitMs`, drawn at
  its last z; gone at once without an `exit` trigger or before its `enter`. Kept key: only changed props are written,
  the rect springs.
- `Host.setKit(kit)` (hot-swap, SPEC §6.3): every node of the current scene gets a new instance from `kit` (props
  from the scene, `enter` staggered); drawn rect and spring velocity carry over, the spring takes the new tokens. Keys,
  scene, scroll, Core focus, the hidden `<input>` and a slider drag (new instance pressed) stay; nodes playing `exit` go
  at once. Then the caller disposes the old kit.
- `Custom` nodes (`opts.custom`: `CustomRegistry`): artboard by `node.custom.component`, Fit.contain in the rect, props to
  its VM, pointer to its SM. Per frame a bindable VM change not made by Core is `vmChange`; a VM trigger or Rive Event
  is `vmEvent`. Unknown component: no instance.
- `HostOptions.chartLayer` (ADR-0019): a 2D canvas over the Rive canvas (same CSS box, `pointer-events: none`). `Chart`
  nodes get no artboard; `host/chart.ts` (`drawChart(ctx, chart, rect, colors?, style?)`, also exported with `CHART_COLORS`) draws
  bars (grouped, stacked, horizontal), lines and areas (natural, linear, step) on it each frame, with snap, scroll and
  clip as for artboards; nodes after the Chart in the scene that overlap it are erased from the layer. Colours:
  `KitTokens.chart` (`chart1…chart6` of `Tokens`, all six or none), else `CHART_COLORS`. Style (ADR-0021 п.4):
  `KitTokens.chartArea` fills under a line (gradient to nothing, or a 45° hatch), `chartGrid` draws four dashed or dotted
  lines across the value axis, and with either the last value of each line gets a dot. No layer: no chart, no error;
  `destroy()` clears the layer.
- `HostOptions.backdropLayer` (ADR-0021 п.4): a 2D canvas under the Rive canvas (same CSS box, `pointer-events: none`;
  `mount()` and the sandbox make it). `host/backdrop.ts` paints the kit's page on it: `bg`, then the `backdrop` pattern in
  `backdropInk` — `dots` (light pool, micro-dots), `grid` (8 px grid, rulers on the top and left edges), `metal` (lit
  chassis, grain, a trace around every `card`/`panel` Surface). Again only on a new size, scroll, kit or (metal) scene. No
  `bg`: the layer is cleared. Cursor, idle motion and impulses: web-details.md.
- Word reveal (`host/reveal.ts`): a new `Text` node (and text grown on one) while the stream is `streaming`/`stalled` shows
  its first whole words, 40 words/s, rest hidden; grown text keeps what is shown. Off for `reducedMotion`, `settled`/`idle`, kit swap.
- `Host.refreshCustom()`: call after `CustomRegistry.add`; a `Custom` node whose registry entry differs from its
  instance's (added late, or file replaced) gets a new instance, rect and spring carry over.
- `Host.frame(dt)`: advance by `dt` seconds and draw (the rAF loop, tests).
- `Host.stats()`: `instances`, `exiting`, `created`, `drawn` (last frame), `scrollY`.
- `Host.destroy()`.
- `createPacer(emit, maxDelayMs = PACING_MAX_DELAY_MS): Pacer` (`pacing.ts`): optional stream pacing, off unless the app
  wraps its `push` with it. `Pacer`: `write(chunk)`, `flush()` (release all queued, in order), `clear()` (drop queued).
  Chunks keep order and content; one leaves per ~16 ms tick, none waits longer than `PACING_MAX_DELAY_MS` (200).
- `createMirror(container, { dispatch, focusedKey }): Mirror` (`mirror/`): `setScene`, `setScroll`, `syncFocus`, `destroy`.
  `dispatch` / `focusedKey` are the Core's.

## Behaviour

- A prop missing from the next scene keeps its previous value in the VM: Core always sends the full prop set.
- Geometry (`host/diff.ts`): both rect edges are rounded to device px (`snap`), the artboard is `(x1 − x0) / dpr` CSS px
  wide (Fit.layout: artboard size = rect) and scaled by dpr. Neighbours share an edge. An
  artboard of `Text` or `Number` is a little wider than its rect (no wrap).
- Spring (`host/spring.ts`): damped spring per rect field, mass 1, substeps of 1/240 s; time comes only from `dt`.
- Clip: `SceneNode.clip` in scene px, drawn through `saveClipRect`/`restoreClipRect` of `WebGL2Renderer` (runtime
  2.60.0 has them, its `.d.ts` does not). A node outside its clip or the viewport is skipped.
- Scroll: wheel and touch move `scrollY` only while the scene can move that way; else the page scrolls on.
  Snapped to device px: never changes a snapped size. Core focus moving to a node out of view scrolls it to the middle.
  Opened Select: minimal scroll to show its menu.
  No per-container scroll in contract v0: containers clip, the viewport scrolls.
- Input (SPEC §6.2, `core` given): hit test on the scene as drawn (last frame's dpr and springing rect, rotation, clip,
  scroll), topmost first, only nodes with a `role` and without `props.disabled`; Scrim swallows: web-details.md. The hit node's SM gets
  `pointerMove/Down/Up/Exit` in artboard px; a pressed node keeps the pointer until up. Its SM without listeners
  (`hasListeners`): the host writes the VM `hover` and `pressed`. HostEvents: `focus` on press, `blur` on a press
  off every node, `click` on press and release over the same node (not Slider, Input), `change` while a Slider is
  dragged (pointer x / artboard width, 0..1, once per new value). VM `focused` follows `core.focusedKey()`. While a
  Slider is pressed `touchmove` is prevented. A press on the canvas keeps DOM focus where it is when that is a scene
  element (`data-key`: the mirror's, the text field).
- `mirrorScope`: the mirror container; the field finds its key's element (Tab, focus back) only there.
- Text input (hidden `<input>`, IME, password, `Input.caretX`): web-details.md.

## DOM mirror

Слой доступности над холстом (`mirror/`): см. `docs/modules/web-details.md#DOM mirror`.

## Depends on

`src/contracts`, `@rive-app/webgl2-advanced`.

## Notes for workers

- `playground/probe/stage.ts` is frozen; build on `createHost`.
- Input tests: stand-in runtime and e2e AC-16/17 (`e2e/sandbox.ts`).
- Unit tests: stand-in runtime, real `loadKit` (`tests/web/host.test.ts`); `Custom` on the real one (`custom.test.ts`); pixels: e2e `ac-9`, `ac-11`, `ac-19`, `ac-11-sandbox`.
