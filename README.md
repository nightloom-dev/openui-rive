<div align="center">

# openui-rive

**Stream OpenUI Lang directly into any `.riv` file**

A streaming WebGL2 [Rive](https://rive.app) renderer for [OpenUI Lang](https://www.openui.com) 1.0 — zero React, zero DOM component tree, one GPU canvas.

[![Watch Demo Video](https://img.shields.io/badge/Demo_Video-Watch_on_YouTube-ff0000?style=for-the-badge&logo=youtube&logoColor=white)](https://youtu.be/uTXeJFozoq4)
[![Landing Page](https://img.shields.io/badge/Landing_Page-Try_Live_Site-2563eb?style=for-the-badge)](https://nightloom-dev.github.io/openui-rive/landing/)
[![Interactive Studio](https://img.shields.io/badge/Interactive_Studio-Open_Sandbox-0d9488?style=for-the-badge)](https://nightloom-dev.github.io/openui-rive/)
[![npm openui-rive](https://img.shields.io/badge/npm-openui--rive-cb3837?style=for-the-badge&logo=npm&logoColor=white)](https://www.npmjs.com/package/openui-rive)
[![OpenUI Lang 1.0 Conformance 71/71](https://img.shields.io/badge/OpenUI_Lang_1.0-71%2F71_Passing-16a34a?style=for-the-badge)](https://nightloom-dev.github.io/openui-rive/playground/report/)

[**Watch Demo Video (YouTube)**](https://youtu.be/uTXeJFozoq4) · [**Landing Page**](https://nightloom-dev.github.io/openui-rive/landing/) · [**Interactive Studio**](https://nightloom-dev.github.io/openui-rive/) · [**Conformance Report**](https://nightloom-dev.github.io/openui-rive/playground/report/) · [**npm**](https://www.npmjs.com/package/openui-rive)

</div>

> [!IMPORTANT]
> **Watch the [Demo Video on YouTube](https://youtu.be/uTXeJFozoq4)** — or try it live right now (no install or API key needed): open the [**Landing Page**](https://nightloom-dev.github.io/openui-rive/landing/) to watch OpenUI Lang stream into live `.riv` kits and custom widgets, or launch the [**Interactive Studio**](https://nightloom-dev.github.io/openui-rive/) for side-by-side 3-up kit comparison, X-Ray ghosts, live source editing, and BYOK streaming.

<div align="center">

[![OpenUI Rive — Stream OpenUI directly into any .riv file (Open Landing Page)](docs/media/landing-hero.png)](https://nightloom-dev.github.io/openui-rive/landing/)

*Click the preview above to open the [**Landing Page**](https://nightloom-dev.github.io/openui-rive/landing/) (drag and drop `.riv` kits onto the canvas while UI streams live) · [**Watch the Demo Video on YouTube**](https://youtu.be/uTXeJFozoq4)*

</div>

## Highlights

| Metric | Verification |
| --- | --- |
| **71 / 71** OpenUI Lang 1.0 conformance (`59 L1 + 12 L2`) | `npm run conformance` |
| **82 / 82** standard OpenUI components registered | `npm test` |
| **100,000+** randomized streaming & hot-swap fuzz checks | `npm run fuzz` |
| **60 FPS** at 300 nodes & **53–88 ms** kit hot-swap *(Intel UHD 620)* | `npm run bench` ([details](docs/architecture.md)) |

## Why openui-rive?

- **Single WebGL2 canvas, zero DOM tree:** Every UI primitive is a Rive artboard backed by a state machine and view model—no React and no DOM widget hierarchy. The DOM holds only an invisible accessibility mirror for keyboard navigation and screen readers, plus a hidden `<input>` for native text entry and IME support.
- **Chunk-resilient streaming + optional X-Ray:** Feed arbitrary byte or token chunks (even mid-escape) with stable node keys and zero remount flicker. Unresolved forward references stay omitted by default per OpenUI Lang rules, with opt-in X-Ray ghosts (`ghosts: true`) showing pulsing placeholder slots until references resolve.
- **Zero-reset kit hot-swap:** All UI state (`$state`, input values, caret/selection, focus, active tabs, sliders, scroll offset) lives in the headless Core. Swapping `.riv` design kits re-lays out the scene with the new kit's font metrics and springs while preserving full state.
- **Custom `.riv` components:** Extend the standard library with interactive `.riv` widgets (`Gauge`, `Rating`, `StatusMascot`, or your own artboards) with bidirectional view-model bindings and events.

## Quick Start

```bash
npm i && npm run dev
```

Open the local Vite URL printed in the terminal to launch the interactive Studio (includes built-in recorded replays—no API key required).

> [!NOTE]
> `@openuidev/lang-core` runs an install-time telemetry ping via its `postinstall` script. Prefix installs with `DO_NOT_TRACK=1` (for example, `DO_NOT_TRACK=1 npm ci`) to disable it.

## Package Usage

Install the library alongside Rive's WebGL2 runtime:

```bash
npm i openui-rive @rive-app/webgl2-advanced
```

### Browser (`openui-rive/web`)

Mount onto a `<canvas>` and stream OpenUI Lang text from a `Response`, `ReadableStream`, or `AsyncIterable<string | Uint8Array>`:

```ts
import { mount } from 'openui-rive/web';

const ui = await mount(canvas, {
  kit: 'blueprint',
  onAction: ({ action, args, event }) => console.log(action, args, event),
});

await ui.stream(response);

// Swap kits live without losing state, focus, or scroll position:
await ui.setKit({ riv: '/my-kit.riv', metrics: '/my-kit.metrics.json' });

ui.destroy();
```

`mount()` also accepts `wasmUrl`, `rive`, `width`, `height`, `ghosts`, `customComponents`, `mirror`, and `signal`, and returns `feed()`, `end()`, `reset()`, `applyPatch()`, `core`, and `host`.

Or embed the built-in Web Component directly in HTML:

```html
<openui-rive kit="blueprint" src="/response.oui"></openui-rive>
```

`<openui-rive>` dispatches `action` and `error` custom events and exposes `el.stream(source)` and `el.ui`. By default `rive.wasm` is fetched from unpkg matching the installed runtime version; pass `wasmUrl` (or the `wasm-url` attribute) to self-host it for offline or strict CSP environments.

### Headless Core (`openui-rive`)

The root entry point ships only Core, protocol helpers, and contract types—no Rive, no DOM, and no React. Runtime dependencies are `@openuidev/lang-core`, `yoga-layout`, and `marked`.

```ts
import { createCore, sceneProblems } from 'openui-rive';

const core = createCore({ ghosts: false });
core.onChange(() => {
  const scene = core.layout(640);
  if (sceneProblems(scene).length === 0) render(scene);
});
core.onHostAction((action) => console.log(action.action, action.args));

for (const chunk of chunks) core.push(chunk);
core.end();

const scene = core.layout(640);
const button = scene.nodes.find((n) => n.role === 'button');
if (button) core.dispatch({ type: 'click', key: button.key });
```

Key Core API surface (`src/contracts/index.ts`, `src/index.ts`):
- **Streaming & patches:** `push(chunk)`, `end()`, `reset(program?)`, `applyPatch(chunk, done)`
- **Layout & state:** `layout(width): Scene`, `setKit(kit)`, `state()`, `restoreState(values)`, `focusedKey()`, `errors()`, `registerCustomComponents(specs)`
- **Events & validation:** `dispatch(event)` (`click`, `input`, `change`, `focus`, `blur`, `submit`, `dismiss`, `vmChange`, `vmEvent`), `onChange(cb)`, `onHostAction(cb)`, `sceneProblems(scene)`, plus `parseMessage` / `serializeMessage`

## Architecture

```text
OpenUI Lang text (chunks)
  -> Core (TS, no DOM): lang-core parser & runtime -> 82 components -> Yoga layout
  -> Scene { width, height, nodes: [{ key, primitive, rect, z, props, role, label }] }
  -> Web Host (src/modules/web): Rive artboard pool, rect springs, input, ARIA mirror
  -> WebGL2 canvas (+ Canvas2D backdrop & chart layers)
```

Core never imports Rive or browser DOM APIs; the Web Host never parses OpenUI Lang. Modules communicate strictly through `src/contracts` (enforced by `npm run arch`). See [docs/architecture.md](docs/architecture.md) for pipeline details, runtime integration, and benchmark methodology.

| Directory | Purpose |
| --- | --- |
| `src/contracts` | Shared `Scene`, `HostEvent`, `Kit`, `Core`, and `PRIMITIVES` types & validator |
| `src/modules/core` | OpenUI Lang runtime, 82 component mappings, Yoga layout, patches, ghosts |
| `src/modules/web` | Rive WebGL2 host, artboard pool, springs, kit loader, backdrops, charts, ARIA mirror |
| `src/modules/debug` | Standalone Canvas2D scene renderer (zero Rive dependency) |
| `src/modules/llm` | System/patch prompt builders, BYOK Anthropic streaming provider, replay recorder |
| `kits/` | Kit contract (`KIT.md`), linter, procedural `kitgen` compiler, built-in `.riv` kits & custom widgets |
| `playground/` | Interactive Studio, 3-up comparison, gallery, conformance report, benchmarks |
| `proxy/` | Optional Cloudflare Worker proxy with origin checks and per-IP/daily rate limits |
| `examples/vite-q4` | Standalone Vite consumer app importing the packed `openui-rive/web` package |

The **21 kit primitives** are `Surface`, `Text`, `Number`, `Button`, `Input`, `Toggle`, `Slider`, `Select`, `MenuItem`, `Tab`, `Tag`, `Divider`, `Progress`, `Bar`, `Arc`, `Segment`, `Dot`, `Ghost`, `Image`, `Scrim`, and `Fallback` (paired with 3 host primitives: `Chart`, `Custom`, and `Icon`).

## Kits & Themes

![Hot-swapping Rive kits during a live streaming replay](docs/media/hot-swap.gif)

Three built-in design kits live in `kits/`, compiled procedurally via `kits/kitgen` (`npm run kitgen`) with matching manifests, icon maps, and font metrics:

- **`blueprint`** *(default & fallback)* — Technical drafting aesthetic on Prussian blue, JetBrains Mono, drawn outlines, crisp square geometry, stiff spring motion.
- **`atelier`** — Warm editorial paper aesthetic, Geist typography (JetBrains Mono for `code`), soft ink buttons, rounded surfaces, eased motion.
- **`hardware`** — Dark tactile instrument panel, Martian Mono, LED status indicators, crisp readouts, tight micro-rebound springs.

### Custom `.riv` Kits & Components

A kit is a single `.riv` file containing one artboard per primitive (plus a `<Primitive>VM` view model, `SM` state machine, and global `Tokens` view model). Any artboard omitted from your file automatically falls back to `blueprint`, so even a single custom `Button` artboard is a valid override kit. Standalone custom widgets (`Gauge.riv`, `Rating.riv`, `StatusMascot.riv` in `kits/components/`) pair a `.riv` file with a `.openui.json` sidecar and bind directly into OpenUI Lang.

- Kit contract & authoring guide: [kits/KIT.md](kits/KIT.md)
- Procedural `.riv` compiler: [kits/kitgen/README.md](kits/kitgen/README.md)
- Validate a `.riv` kit against the contract: `npm run kit-lint`
- Preview live without rebuilding: drag and drop any `.riv` (and optional `.metrics.json`) directly onto the Studio or Landing Page canvas.

## Studio, Live Mode & Proxy

The interactive Studio (`npm run dev` or the [hosted Studio](https://nightloom-dev.github.io/openui-rive/)) includes:

- **Recorded replays** (`playground/streams/*.jsonl`) covering dashboards, forms, tables, charts, incremental patches, custom `.riv` widgets (`Gauge`, `Rating`, `StatusMascot`), and 300-node stress scenes.
- **3-up comparison & X-Ray mode** to run `atelier`, `blueprint`, and `hardware` side by side and inspect streaming ghost placeholders and layout bounds.
- **Live Inspector** with OpenUI Lang source view, live in-place editing without remounting, and scene tree inspection.
- **Live LLM mode (BYOK) & proxy:** Paste an Anthropic API key in the Studio dock (stored only in tab memory) to stream or patch UIs live, or deploy the optional Cloudflare Worker in `proxy/` (`VITE_LLM_PROXY`) with origin filtering and Durable Object per-IP/daily rate limits.
- **Recording custom replays:**
  ```bash
  ANTHROPIC_API_KEY=... npm run record -- --scenario q4-revenue
  ```

## Conformance & Commands

Official OpenUI Lang 1.0 conformance fixtures live under `tests/conformance/fixtures` (`59 L1 + 12 L2`, all passing). Results are tracked in [tests/conformance/report.json](tests/conformance/report.json) and published in the interactive [Conformance Report](https://nightloom-dev.github.io/openui-rive/playground/report/).

| Command | Description |
| --- | --- |
| `npm run dev` | Launch the local Studio dev server |
| `npm run build` | Type-check and build the Studio, gallery, report, and landing page |
| `npm run build:lib` | Build publishable ESM library and `.d.ts` declarations into `dist-lib/` |
| `npm run lint` | Run ESLint across the repository |
| `npm run arch` | Enforce module boundaries with `dependency-cruiser` |
| `npm test` | Run unit and integration tests (Vitest) |
| `npm run conformance` | Run the OpenUI Lang 1.0 conformance suite and update `report.json` |
| `npm run fuzz` | Run 100,000 randomized streaming and hot-swap fuzz checks |
| `npm run kit-lint` | Validate built-in `.riv` kits against `kits/KIT.md` |
| `npm run kitgen` | Rebuild `kits/*.riv`, manifests, icon maps, and font metrics from source |
| `npm run bench` | Run Core layout benchmarks and the headed Chromium host benchmark |
| `npm run e2e` | Run Playwright end-to-end tests |
| `scripts/pack-check` | Pack the npm tarball, install into `examples/vite-q4`, and verify the build |
| `scripts/judge-check` | Run a clean-cache install, production build, and dev server startup smoke check |

## Known Limitations

- **Unsupported components:** None—all 82 components in `spec/openui-library.json` are registered. Unknown components render as `Fallback`.
- **Markdown:** Headings, lists, and code blocks render with dedicated styles; inline formatting (bold, links, inline code) inside paragraphs is flattened to plain text, and Markdown tables render as raw text.
- **Charts:** `natural` and `step` line variants draw as linear segments; stacked bar charts draw grouped; radar charts omit radial spokes; semi-circular charts draw full circular arcs.
- **Forms & interactions:** Range sliders render a single handle; `DatePicker` renders an ISO date text field without a calendar popup; `EditableTable` is read-only; carousels render as wrapped grids without swipe transitions.
- **Text & platform:** Right-to-left (RTL) text shaping, visual text selection highlighting, long-list virtualization, and SSR are not supported. Kerning uses GPOS `kern` PairPos lookups (excluding cross-space and contextual pairs).
- **Streaming escape lag:** Until `end()` is called, a dangling trailing escape sequence (`\` or partial `\uXXXX`) is held back by 1–5 characters before parsing so intermediate frames stay valid; the final scene is unaffected.
- **Browser only:** Runs in browsers with WebGL2 (with a Canvas2D debug fallback in the Studio); no native desktop window host is bundled.

## License

MIT — see [LICENSE](LICENSE).

Third-party assets retain their original licenses: OpenUI Lang conformance fixtures (`tests/conformance/fixtures/LICENSE`, MIT), embedded fonts under `kits/kitgen/fonts/` (SIL OFL 1.1), Lucide icons (`kits/kitgen/fonts/lucide/LICENSE`, ISC), and probe `.riv` assets (`playground/probe/assets/LICENSE`, MIT).
