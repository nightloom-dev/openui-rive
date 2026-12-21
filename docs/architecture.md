# Architecture & Benchmarks

`openui-rive` separates OpenUI Lang parsing, reactive state, and layout from Rive WebGL2 rendering behind a flat, typed scene contract. Core runs headlessly without any DOM or Rive dependencies, while the Web Host translates scene snapshots into GPU-accelerated Rive artboards paired with native keyboard and screen-reader accessibility.

## Rendering Pipeline

```text
OpenUI Lang chunks
  -> Core (lang-core + 82 components + Yoga)
  -> flat Scene { width, height, nodes[], stream }
  -> Web Rive Host (artboard pool, springs, pointer & text input)
  -> single WebGL2 canvas
     + Canvas2D backdrop layer (underneath)
     + Canvas2D chart layer (overlay)
     + hidden DOM accessibility mirror & <input>
```

1. **Incremental parsing & runtime (`src/modules/core/runtime`)**
   Feeds arbitrary streaming text chunks (`push` / `end`) or incremental updates (`applyPatch`) into `@openuidev/lang-core`, maintaining reactive `$state` bindings, forms, actions, and component trees. Unresolved forward references are omitted by default per OpenUI Lang semantics; enabling diagnostic `ghosts: true` emits pulsing `Ghost` placeholder slots until references resolve.
2. **Component mapping & Flexbox layout (`src/modules/core/components`, `src/modules/core/layout`)**
   Maps all 82 standard OpenUI components (plus dynamically registered custom `.riv` components) onto a compact set of render primitives, then computes CSS-pixel rectangles with `yoga-layout` using the active kit's `measure(style, text, maxWidth)` metrics and spacing tokens:
   - **21 kit primitives** (provided as artboards in each `.riv` kit): `Surface`, `Text`, `Number`, `Button`, `Input`, `Toggle`, `Slider`, `Select`, `MenuItem`, `Tab`, `Tag`, `Divider`, `Progress`, `Bar`, `Arc`, `Segment`, `Dot`, `Ghost`, `Image`, `Scrim`, `Fallback`.
   - **3 host primitives**: `Chart` (vector Canvas2D layer), `Custom` (standalone `.riv` components registered via `registerCustomComponents`), and `Icon` (optional kit glyph artboard).
3. **Flat scene snapshot (`src/contracts`)**
   `core.layout(width)` emits a plain `Scene` object (`{ width, height, nodes, stream }`). Each `SceneNode` holds a stable `key`, `primitive`, `rect`, `z` order, optional `clip` and `rotate`, typed view-model `props`, optional `role`/`label`, `justPatched` flag, and structured `chart` or `custom` payloads.
4. **Layered browser output (`src/modules/web`)**
   - **WebGL2 canvas:** One Rive `Renderer` draws all visible artboards inside a single `requestAnimationFrame` loop with viewport culling, wheel/touch scrolling, and spring-interpolated rects snapped to device pixels (instant placement when `prefers-reduced-motion` is active).
   - **Canvas2D backdrop layer (below):** Renders the kit's page color (`Tokens.bg`), surface pattern (`dots`, `grid`, or `metal`), and interactive impulse waves.
   - **Canvas2D chart layer (above):** Draws bar, line, and area charts with hover crosshairs, periodic live trace pulses, and kind-to-kind morphing (`BarChart <-> LineChart <-> AreaChart`) when a patch updates an existing chart key.
   - **Hidden DOM mirror & text input:** Projects interactive roles (`button`, `input`, `toggle`, `slider`, `select`, `tab`) into a clipped, invisible ARIA overlay for keyboard focus and screen readers, backed by a hidden `<input>` for native caret movement, selection, clipboard, and IME input.

## Module Boundaries

Internal dependencies under `src/` are enforced automatically by `dependency-cruiser` (`npm run arch`, configured in [`.dependency-cruiser.cjs`](../.dependency-cruiser.cjs)):

| Module | Responsibility | Allowed `src/` imports |
| --- | --- | --- |
| `src/contracts` | Shared `Scene`, `SceneNode`, `HostEvent`, `Kit`, `Core`, `LibrarySpec`, `PRIMITIVES`, and `sceneProblems()` validator | None (leaf module) |
| `src/modules/core` | OpenUI Lang runtime, 82 standard components, Yoga layout, incremental patches, diagnostic ghosts | `src/contracts` only |
| `src/modules/web` | Rive WebGL2 host, artboard pool, rect springs, kit loader, Canvas2D backdrops & charts, ARIA mirror, stream pacing | `src/contracts` only |
| `src/modules/debug` | Standalone Canvas2D debug scene renderer (zero Rive dependency) | `src/contracts` only |
| `src/modules/llm` | System & patch prompt builders, BYOK Anthropic streaming provider, replay recorder | `src/contracts` only |

Top-level package entry points compose these modules cleanly:

- `src/index.ts` (`openui-rive`) exports headless Core and contracts only—no Rive and no DOM APIs.
- `src/web.ts` (`openui-rive/web`) wires Core, the Rive host, the ARIA mirror, `mount()`, and the `<openui-rive>` custom element, with the default `blueprint` kit inlined in a lazy chunk.

Five `dependency-cruiser` rules run in CI: `no-cross-module`, `contracts-are-leaves`, `no-circular`, `no-test-imports-in-src`, and `not-to-unresolvable`.

## State Ownership & Zero-Reset Kit Hot-Swap

All interactive UI state is owned exclusively by Core rather than stored inside Rive instances or the DOM:

- Reactive `$state` variables, active tabs, slider values, toggles, open select menus, form state, text input strings, caret/selection offsets, and `focusedKey()` live in Core.
- Node keys follow a deterministic hierarchy (`statementId/path`). On every streamed chunk or `applyPatch`, the Web Host diffs consecutive `Scene` snapshots by key: kept keys update their view-model properties and target rects in place (`0` remounts), new keys play `enter` (staggered by `Tokens.enterStagger`), and removed keys play `exit` before disposal.
- **Hot-swapping a design kit (`host.setKit` + `core.setKit`):**
  1. `loadKit` parses the new `.riv` bytes layered over the built-in `blueprint` base kit so any omitted primitive artboard falls back cleanly.
  2. `host.setKit` rebuilds pooled artboard instances from the new kit while preserving each node's current drawn `rect` and spring velocity, switching spring parameters to the new kit's `springStiffness` and `springDamping`.
  3. `core.setKit` swaps in the new kit's design tokens and font measurement tables and triggers a fresh Yoga layout; existing nodes spring smoothly to the updated typography bounds.
  4. Once no pooled instance references the previous kit, its Rive resources are disposed. `$state`, text entry, focus, and scroll position remain completely intact.

## Rive WebGL2 Runtime Integration

- **Runtime:** `@rive-app/webgl2-advanced` `2.60.0` (WASM + WebGL2). A single WASM runtime instance and one `Renderer` serve each `<canvas>`.
- **Artboard pool:** Indexed by `SceneNode.key`. Each pooled entry owns an `Artboard` sized via `Fit.layout`, a `StateMachineInstance` (`SM`), and a bound `ViewModelInstance` (`<Primitive>VM`). Global styling parameters (`space`, `radius`, `textScale`, `bg`, `chart1`–`chart6`, `backdrop`, spring constants) are read from the kit's global `Tokens` view model.
- **Bidirectional events:** Canvas pointer events hit-test nodes in `z`-order, map coordinates into artboard-local space, and forward them to both the artboard's state machine (driving hover/press visual feedback) and `core.dispatch()` (updating state and firing actions). Custom `.riv` components (`CustomRegistry`) propagate bindable view-model changes and Rive events back to Core as `vmChange` and `vmEvent`.
- **Headless Node runtime testing:** `@rive-app/webgl2-advanced` exposes `webgl2_advanced.mjs` alongside `rive.wasm`, allowing `.riv` files to run directly in Node without a browser or WebGL context (`tests/kits/rive-node.ts`). Kit unit tests and `npm run kit-lint` instantiate real artboards, advance state machines, inject pointer coordinates, and verify view-model state transitions headlessly.

## GPU Benchmarks & Measurement Conditions

Host rendering and hot-swap latency are measured with `npm run bench` (`playground/bench/run.ts` driving `playground/bench/main.ts` and the Studio sandbox):

- **Hardware & browser:** Headed Chromium (`--ignore-gpu-blocklist --enable-gpu-rasterization`), ANGLE on **Intel UHD Graphics 620**
- **Scene setup:** `800 × 600` canvas, `dpr = 1`, **300 nodes** generated through Core

| Workload | Command | Measured Result | Notes |
| --- | --- | --- | --- |
| 300 nodes, continuous scroll (viewport culling) | `npm run bench` | **60.0 FPS** | `0` remounts |
| All 300 nodes visible in a grid (no culling, animated rects) | `node playground/bench/run.ts --all` | **59.9 FPS** | `0` remounts |
| Kit hot-swap on 300 nodes (`atelier`, `hardware`, `blueprint`) | `node playground/bench/run.ts --swap` | **53–88 ms** | End-to-end across load, instance rebuild, layout, and 2 rendered frames |

Pass `BENCH_STRICT=1` to fail if frame rate drops below 58 FPS or any hot-swap reaches 150 ms.

> **Note on headless Chromium:** Headless browsers in CI run on software GL (SwiftShader), where CPU rasterization dominates frame times and FPS numbers do not reflect physical GPU performance. Always run `npm run bench` in headed Chromium on a GPU for frame-rate validation; main-thread frame submission time (`submitMs`) and remount counts remain informative across all environments.
