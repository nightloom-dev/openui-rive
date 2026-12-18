# Module web

- Owner: unwinned (see OWNERS)
- Paths: `src/modules/web/` `tests/web/`
- Contracts: `src/contracts` (`Scene`, `SceneNode`, `KitTokens`), `kits/KIT.md` (artboards, view models, `Tokens`)
- Related ADR: ADR-0004 (`@rive-app/webgl2-advanced`)

## Purpose

Draws Core scenes with Rive on one WebGL2 canvas (SPEC §6). Done: the host (`host/`) with pointer and text input
(`input/`), the kit loader (`kit/`), the DOM mirror (`mirror/`).

## Public API

`src/modules/web/index.ts`:

- `loadKit(rive, base, active?): Promise<LoadedKit>`: `{ riv, metrics }` sources. `LoadedKit`: `kit` (`Kit`:
  `tokens` merged active → base → defaults, `measure` from metrics), `files`, `artboards` (names per file),
  `resolve(primitive)` (active → base → `Fallback` → null), `dispose()` (after the host is done with it). Bytes that
  are not a .riv throw.
- `createHost(canvas, opts): Host`. `opts`: `rive` (runtime), `kit` (`LoadedKit`), `dpr` (default
  `window.devicePixelRatio`, read every frame), `exitMs` (default 300), `height` (at most viewport CSS px, or a function
  read every frame; a taller scene scrolls; default the scene height), `core` (Core's `dispatch`, `focusedKey`; without
  it the host only draws). From `kit.kit.tokens`: the rect spring, `enterStagger` (ms).
- `Host.setScene(scene)`: diff by key. New key: artboard from `kit.resolve(primitive)` (null: no instance), SM `SM`,
  own VM instance, props; `enter` fires at `min(k, 12) × enterStagger` for the k-th new node of a frame (scene order),
  undrawn and unhit until then. Gone key: trigger `exit`, removed after `exitMs`, drawn at its last z; gone at once
  without an `exit` trigger or before its `enter`. Kept key: only changed props are written, the rect springs.
- `Host.setKit(kit)` (hot-swap, SPEC §6.3): every node of the current scene gets a new instance from `kit` (props
  from the scene, `enter` staggered); drawn rect and spring velocity carry over, the spring takes the new tokens. Keys,
  scene, scroll, Core focus, the hidden `<input>` and a slider drag (new instance pressed) stay; nodes playing `exit` go
  at once. Then the caller disposes the old kit. Timed in the sandbox overlay and `npm run bench -- --swap`.
- `Host.frame(dt)`: advance by `dt` seconds and draw. The host's own rAF loop calls it; tests call it directly.
- `Host.entered(key)`: true once the node's instance has played `enter` (drawn, takes the pointer); false while it waits
  for its stagger step, for an exiting instance and for a key the scene does not have. e2e waits on it before a click.
- `Host.stats()`: `instances`, `exiting`, `created` (new keys, `setKit`), `drawn` (last frame), `scrollY`.
- `Host.destroy()`.
- `createMirror(container, { dispatch, focusedKey }): Mirror` (`mirror/`): `setScene`, `setScroll`, `syncFocus`, `destroy`.
  `dispatch` / `focusedKey` are the Core's.

## Behaviour

- A prop missing from the next scene keeps its previous value in the VM: Core always sends the full prop set.
- Geometry (`host/diff.ts`): both rect edges are rounded to device px (`snap`), the artboard is `(x1 − x0) / dpr` CSS px
  wide (Fit.layout: artboard size = rect) and scaled by dpr. Neighbours share an edge at any dpr: no seams.
- Spring (`host/spring.ts`): damped spring per rect field, mass 1, substeps of 1/240 s; time comes only from `dt`.
- Clip: `SceneNode.clip` in scene px, drawn through `saveClipRect`/`restoreClipRect` of `WebGL2Renderer` (present in
  runtime 2.60.0, missing from its `.d.ts`; the host declares them). A node outside its clip or the viewport is not
  drawn.
- Scroll: wheel and touch move `scrollY` only while the scene can move that way: when it fits, or at the top/bottom edge, the page scrolls on.
  Snapped to device px: never changes a snapped size. Core focus moving to a node out of view scrolls it to the middle.
  No per-container scroll in contract v0: containers clip, the viewport scrolls.
- Input (SPEC §6.2, `core` given): hit test on the scene as drawn (last frame's dpr and springing rect, rotation, clip,
  scroll), topmost first, only nodes with a `role` and without `props.disabled`. The hit node's SM gets
  `pointerMove/Down/Up/Exit` in artboard px; a pressed node keeps the pointer until up. Its SM without listeners
  (`rive.hasListeners`): the host writes the VM `hover` and `pressed`. HostEvents: `focus` on press, `blur` on a press
  off every node, `click` on press and release over the same node (not Slider, Input), `change` while a Slider is
  dragged (pointer x / artboard width, 0..1, once per new value). VM `focused` follows `core.focusedKey()`. While a
  Slider is pressed `touchmove` is prevented (no scroll, no page pan to cancel the drag). A press on the canvas keeps
  DOM focus where it is when that is a scene element (`data-key`: the mirror's, the text field), else it goes as usual.
- `mirrorScope` option: the mirror container; the field's Tab looks for its key's element only there.
- Text (`input/text.ts`): one hidden `<input>` (`data-testid="host-text-input"`, fixed over the focused Input, `opacity: 0`, no
  pointer, 16px font) binds to the Input that has Core's focus; `input` and `selectionchange` send
  `HostEvent.input` {value, caret}. While bound it owns value and caret (IME-safe): scenes that echo what it sent do
  not write it back; other text (Core's own change) does, except mid-composition. Unbound it is `hidden` (out of the
  Tab order) and keeps its value. Leaving it for the page sends `blur`. Enter does nothing yet (openui_rive-771).

## DOM mirror

- An invisible layer (`opacity: 0`, `pointer-events: none`, `data-testid="dom-mirror"`) inside `container`, which the
  caller positions over the canvas. One element per node with a `role`, in scene order, at the node's rect, keyed by
  `data-key`. Built on `diffScene`: kept keys keep their element (only attributes change); a key that loses its role or
  leaves the scene loses its element at once (no exit animation).
- `mirror/aria.ts` (`ariaOf`): button, tab (`aria-selected`), toggle (`checkbox`/`radio`/`switch` by `kind`,
  `aria-checked`), slider (`aria-valuenow`, 0..1), select (`combobox`), input (`<div role="textbox">`, text = value: a
  Tab stop, the host's hidden `<input>` is the one text field), `aria-disabled`.
  `aria-label` = `node.label`, else `props.label`, else `props.text`. `MenuItem` is `role: 'button'` in the scene and an
  `option` (`aria-selected`) here.
- Input: DOM focus -> `focus` (not when Core already focuses that key), blur -> `blur` (not when focus goes to another
  element with the same `data-key`), click (a `<button>`'s own Enter/Space; the option's keydown) -> `click`, arrows
  move focus (slider: `change` +-0.05, clamped to 0..1; combobox: Down/Up/Alt+Down send `click`, i.e. open the list,
  focus stays). A kept node whose `label` changed gets its attributes again (`diffScene` does not compare labels).
  `focusedKey()` moves DOM focus after every `setScene`, never away from an element outside the mirror.
- Text entry with the mirror: Tab onto an Input's element -> `focus` -> the host binds its field (which takes that
  `data-key`) and focuses it; Tab or Shift+Tab in the field focuses the mirror element of its key first, and the browser
  moves on from there. Each move is one `blur` and one `focus` (e2e AC-18).
- Scroll: `mirror.setScroll(host.stats().scrollY)` (the sandbox calls it every frame and clips the container to the
  canvas, which is the window height) moves the layer by `translateY(-y)`: each element stays on its drawn node.
- Not done: rotation of the element (a turned node keeps its rect), exit animations.

## Depends on

`src/contracts`, `@rive-app/webgl2-advanced`.

## Notes for workers

- `playground/probe/stage.ts` (the probes' stage) has its own frozen lifecycle; new code builds on `createHost`.
- Input is tested on the stand-in runtime (pointer calls and HostEvents) and in e2e AC-16/17 on the sandbox
  (`e2e/sandbox.ts`).
- Unit tests run the host on a stand-in runtime with a kit from the real `loadKit` (`tests/web/host.test.ts`); pixels
  are checked in e2e (`e2e/ac-9.spec.ts`, `ac-11`, `ac-19`) on the kitgen Button kit via `playground/host/`, and in
  the sandbox (`e2e/ac-11-sandbox.spec.ts`, `playground/main.ts`).
