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
  `tokens` active → base → defaults, `measure` from metrics), `files`, `artboards` (names),
  `resolve(primitive)` (active → base → `Fallback` → null), `drawable(text)` (`kit/glyphs.ts`), `runWidth(style, text)` (one
  line, spaces counted), `dispose()` (once no host uses it). Not a .riv: throws.
- `createHost(canvas, opts): Host`. `opts`: `rive` (runtime), `kit` (`LoadedKit`), `dpr` (default
  `window.devicePixelRatio`, read every frame), `exitMs` (default 300), `height` (at most viewport CSS px, or a function
  read every frame; a taller scene scrolls; default the scene height), `core` (Core's `dispatch`, `focusedKey`; without
  it the host only draws). From `kit.kit.tokens`: the rect spring, `enterStagger` (ms).
- `Host.setScene(scene)`: diff by key. New key: artboard from `kit.resolve(primitive)` (null: no instance), SM `SM`, own
  VM instance, props; `enter` fires at `min(k, 12) × enterStagger` for the k-th new node of a frame (scene order),
  undrawn and unhit until then (`Host.entered(key)`: false). Gone key: trigger `exit`, removed after `exitMs`, drawn at
  its last z; gone at once without an `exit` trigger or before its `enter`. Kept key: only changed props are written,
  the rect springs.
- `Host.setKit(kit)` (hot-swap, SPEC §6.3): every node of the current scene gets a new instance from `kit` (props
  from the scene, `enter` staggered); drawn rect and spring velocity carry over, the spring takes the new tokens. Keys,
  scene, scroll, Core focus, the hidden `<input>` and a slider drag (new instance pressed) stay; nodes playing `exit` go
  at once. Then the caller disposes the old kit.
- `Host.frame(dt)`: advance by `dt` seconds and draw (the rAF loop, tests).
- `Host.stats()`: `instances`, `exiting`, `created` (new keys, `setKit`), `drawn` (last frame), `scrollY`.
- `Host.destroy()`.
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
  No per-container scroll in contract v0: containers clip, the viewport scrolls.
- Input (SPEC §6.2, `core` given): hit test on the scene as drawn (last frame's dpr and springing rect, rotation, clip,
  scroll), topmost first, only nodes with a `role` and without `props.disabled`; Scrim swallows: web-details.md. The hit node's SM gets
  `pointerMove/Down/Up/Exit` in artboard px; a pressed node keeps the pointer until up. Its SM without listeners
  (`hasListeners`): the host writes the VM `hover` and `pressed`. HostEvents: `focus` on press, `blur` on a press
  off every node, `click` on press and release over the same node (not Slider, Input), `change` while a Slider is
  dragged (pointer x / artboard width, 0..1, once per new value). VM `focused` follows `core.focusedKey()`. While a
  Slider is pressed `touchmove` is prevented (no scroll, no page pan to cancel the drag). A press on the canvas keeps
  DOM focus where it is when that is a scene element (`data-key`: the mirror's, the text field), else it goes as usual.
- `mirrorScope`: the mirror container; the field finds its key's element (Tab, focus back) only there.
- Text (`input/text.ts`): one hidden `<input>` (`data-testid="host-text-input"`, fixed over the focused Input, `opacity: 0`, no
  pointer, 16px) binds to the Input that has Core's focus; `input` and `selectionchange` send
  `HostEvent.input` {value, caret}. While bound it owns value and caret (IME-safe): scenes that echo what it sent do
  not write it back; other text (Core's own change) does, except mid-composition. Unbound it is `hidden` (no Tab
  stop) and keeps its value. Leaving it for the page sends `blur`. Enter (no Shift, no IME) sends `submit`.
  The field is `type=text` for a password Input too: Core sends bullets, so the echo is matched by length and a typed
  password restarts from bullets on refocus. Echo matching assumes Core
  stores input as is (no trim). The sandbox's 2D renderer is draw-only (`playground.md`).
  The host sets `Input.caretX` (KIT.md): `kit.runWidth` of the text before the caret.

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
- Modal trap (Scrim with a `role` in the scene): only nodes above it keep a Tab stop; Tab wraps among them. A press a Scrim swallows sends `blur`.
- Scroll: `mirror.setScroll(host.stats().scrollY)` (called every frame, container clipped to the canvas) moves the
  layer by `translateY(-y)`.
- Not done: element rotation, exit animations.

## Depends on

`src/contracts`, `@rive-app/webgl2-advanced`.

## Notes for workers

- `playground/probe/stage.ts` (probes) has a frozen lifecycle; build on `createHost`.
- Input tests: stand-in runtime and e2e AC-16/17 (`e2e/sandbox.ts`).
- Unit tests run the host on a stand-in runtime with a real `loadKit` kit (`tests/web/host.test.ts`); pixels are
  checked in e2e (`ac-9`, `ac-11`, `ac-19`, `ac-11-sandbox`).
