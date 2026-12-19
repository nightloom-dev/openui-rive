# Contract: rive (runtime calls, limits, probe and bench numbers)

Owner: naezo. Consumers: `src/modules/web/` (host, kit loader, input), `playground/probe/`, `kits/kitgen/` (ADR-0012, see `kits/kitgen/README.md`).
Decision: ADR-0004. Core never imports Rive (INV-6).

## Package

`@rive-app/webgl2-advanced` 2.60.0 (`package.json`: `^2.60.0`). A version change needs an ADR. New runtime calls are added to this file first.

WASM: `Rive({ locateFile: () => wasmUrl })`, with `wasmUrl` from `import wasmUrl from '@rive-app/webgl2-advanced/rive.wasm?url'`
(`playground/probe/rive.ts`, `playground/probe/gen/main.ts`). The build serves `rive.wasm` as a static asset. One runtime per page (the probe caches the promise).

## Calls we use (names as in code)

File and Artboard (`host/index.ts`, `kit/index.ts`):
- `rive.load(bytes)` -> `File`; `file.unref()`; `file.artboardCount()`, `artboardByIndex(i)`, `artboardByName(name)`.
- `ab.stateMachineCount()`, `ab.stateMachineByIndex(k)`, `ab.advance(dt)`, `ab.draw(renderer)`, `ab.delete()`.
- `ab.width = w`, `ab.height = h`: set only on change; a write re-lays-out the artboard (Fit.layout: artboard size = rect).
- `ab.bounds` (probes). Artboard height and bounds only echo the rect: text height cannot be read from them (S4), so `Kit.measure` uses `metrics.json`.

StateMachineInstance:
- `new rive.StateMachineInstance(smDef, ab)`; `sm.advance(dt)`; `sm.bindViewModelInstance(vmi)`; `sm.delete()`.
- No SM in the file: `ab.bindViewModelInstance(vmi)` instead.

View model (VM / VMI):
- `file.defaultArtboardViewModel(ab)` -> `vm`; `vm.instance()` (own VMI per node, S2); `vm.getProperties()` (`name`, `type`: `string`, `number`, `boolean`, `enumType`, `trigger`, ...).
- `file.viewModelByName('Tokens')?.defaultInstance()` for kit tokens; `vmi.unref()`.
- Accessors, each with `.value`: `vmi.number(k)`, `vmi.string(k)`, `vmi.boolean(k)`, `vmi.enum(k)`; `vmi.trigger(k).trigger()`.
- Probes also use `vmi.color(k).argb(a, r, g, b)` and `vmi.list(k)` (S8).
- Image: a VM `image` property works (reported from kit work; the host has no call for it yet).

Renderer (`host/index.ts`):
- `rive.makeRenderer(canvas)`; `renderer.clear()`, `save()`, `transform(mat2d)`, `restore()`, `flush()`, `delete()`.
- `renderer.saveClipRect(left, top, right, bottom)` / `restoreClipRect()`: undocumented. They exist in 2.60.0 but not in its `.d.ts`; the host declares them (`ClipRect`). Canvas px. Re-check on every runtime upgrade.
- `new rive.Mat2D()` (fields `xx xy yx yy tx ty`; `.delete()` at destroy).
- Fit: `Fit.layout` with `Alignment.center`: `renderer.align(...)` (`playground/probe/gen/main.ts`) or `rive.computeAlignment(fit, alignment, frame, contentBounds, scale)` (`playground/probe/stage.ts`). The host builds its own matrix from the snapped rect.

Pointer (artboard px, `id` = `PointerEvent.pointerId`):
- `sm.pointerDown(x, y, id)`, `pointerMove`, `pointerUp`, `pointerExit`; `rive.hasListeners(sm)`.
- With listeners the kit draws hover/press itself; without them the host writes the VM booleans `hover`/`pressed`. Pointer sets a VM hover boolean (S5).

Loop and release:
- `rive.requestAnimationFrame(cb)` / `cancelAnimationFrame(id)`; probes call `rive.resolveAnimationFrame()` when they draw outside it.
- Release order per instance: `sm.delete()`, `vmi.unref()`, `ab.delete()`. At host destroy: all instances, then `m.delete()`, `renderer.delete()`; the kit's files after that (`LoadedKit.dispose()` -> `file.unref()`).
- A `File` borrowed for `artboardNames` must free each probe artboard (`ab.delete()`).

## Runtime in Node (no canvas)

Checked 2026-12-19 on 2.60.0: `import Rive from '@rive-app/webgl2-advanced/webgl2_advanced.mjs'`, then
`await Rive({ wasmBinary: readFileSync('.../rive.wasm') })` starts in plain Node. Without a renderer these work: `rive.load`,
artboards, `StateMachineInstance`, view models and their instances, `sm.pointerMove/Down/Up`, `sm.advance`, `ab.advance`,
`rive.hasListeners`, `sm.reportedEventCount()` / `reportedEventAt(i)`. A listener in the file that writes a view model
property is seen from the host as a changed `vmi.<type>(k).value` (kit `Button`: `hover` false, `pointerMove`, true). So
kit and component behaviour is tested in vitest with the real runtime; only drawing needs a browser.

No path API: the runtime object has no `RenderPath`, `RenderPaint`, `makeRenderPath` or `makeRenderPaint` (`Factory` only
decodes audio, images and fonts); `Renderer.drawPath` exists but nothing can build its arguments. The host cannot draw its
own vector shapes on the Rive canvas (ASSUMPTIONS A-17).

## Limits and traps

- Headless Chromium always falls back to SwiftShader (vulkan: no WebGL context). fps there is informational; main-thread `submitMs` transfers to a GPU. The 60 fps check is manual or the bench on a laptop.
- VM `image` works.
- Vertical alignment and text wrap are not animated (kit work; no repo source).
- Layout `padding` and `gap` need units set (Yoga units: 1 points, 2 percent, 3 auto; `kits/kitgen/riv.ts`). Without units they have no effect (kit work).
- Stroke `outside` on an open trim path is a trap (kit work; no repo source for the exact symptom).
- Artboard height/bounds do not report laid-out text height (S4).
- Probe samples are stand-ins (`playground/probe/assets/`, MIT); a probe frame change can come from the idle animation, so only `s5Vm` and the kitgen e2e prove a pointer effect.
- A kit may lack a property or primitive: skip silently (`kits/KIT.md`).

## Probe results (M0, S1-S6, S8)

`playground/probe/README.md` has the probe list and no result numbers; the table is built from the e2e assertions (`e2e/ac-0.4..0.6`) and the GPU runs below. All: GO.

| Probe | Result | Source |
|---|---|---|
| S1 300 instances, one canvas | n = 300, drawn 300, WebGL2 true (`data_binding_lists.riv`, `listItem`, headless); GPU below | AC-0.4 |
| S2 own VM instance each | 300 distinct VMIs; write read back; each hero shows its colour, then the next one in the next frame | AC-0.4 |
| S6 second .riv, recreate 300 | destroy + create < 150 ms (BENCH, strict), best warm swap < 450 ms (CI, shared machine) | AC-0.4 |
| S3 Layouts in three rects | artboard size = rect, corners opaque, nothing outside, bottom bar full width and 20 rows high | AC-0.5 |
| S4 text height at width 200/400 | artboard height and bounds = 280 (echo the rect); pixel height grows with narrower width and longer text | AC-0.5 |
| S5 pointer to SM, VM hover | `isHovered` false before, true after pointer (`s5Vm`) | AC-0.5 |
| structure of a .riv | artboards, SMs, VMs, props, instances, enums readable | AC-0.5 |
| S8 VM list from code | 0 -> 4 items (alpha..delta) -> 3 after remove | AC-0.6 |
| S8 path vertices from VM numbers | not run: no public .riv with a bound path (`test.fixme`, P3) | AC-0.6 |

## GPU numbers

Headed Chromium 1223, ANGLE on Intel UHD 620 (Mesa, weak laptop iGPU).

S1, canvas 1800x1520, 300 instances, 30 frames (issue comment 2026-12-16):

| file | advance ms | submit ms (p95) | full ms | fps |
|---|---|---|---|---|
| `rating.riv` | 1.1 | 6.9 (8.9) | 15.4 | 65 |
| `person_databinding_test.riv` | 1.9 | 33 (43) | 72 | 14 |

`person` live rAF HUD, `live(300)`: 17-22 fps.

Bench `playground/bench` (egl.17), 300 nodes through `createHost` + Core, headed, dpr 1, canvas 800x600, 30 s, quiet machine (load avg ~1-2, 2026-12-17). Editorial is the full `kits/editorial.riv` from the kit chain (K3-K5):

| mode | kit | fps | p95 frame ms | submit ms | drawn |
|---|---|---|---|---|---|
| scroll (culled) | button | 60.0 | 16.7 | 1.0 | 16 |
| scroll (culled) | editorial | 60.0 | 16.7 | 1.1 | 16 |
| all (`?all=1`) | button | 60.0 | 16.7 | 2.9 | 300 |
| all (`?all=1`) | editorial | 59.9 | 16.7 | 6.3 | 300 |

Kit swap, sandbox with 300 nodes (`npm run bench -- --swap`, egl.22), time to two frames after the swap: arcade 64 ms, blueprint 88 ms, hud 64 ms, editorial 53 ms (R-18 local limit 150 ms).

Under load (load avg 10-17, three agents running) the all-300 Editorial run dropped to 50.4 fps (p95 33.4 ms, submit 14.1 ms). Not measured: dpr 2, larger canvas.

Not measured through `createHost`: the editorial kit before K3 (probe `loadFile` returned null for the kitgen file; not investigated).
