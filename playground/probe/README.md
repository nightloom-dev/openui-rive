# Rive runtime probes

Page `playground/probe/index.html` (run `npm run dev`, then open `/playground/probe/index.html`). Every probe is exposed on
`window.__probe` (`playground/probe/probes.ts`); Playwright e2e tests invoke them in headless Chromium
(SwiftShader WebGL2). For a manual 60 fps check on a physical GPU, run `__probe.live(300)` in the browser console
(continuous `requestAnimationFrame` loop with an FPS HUD); `__probe.stopLive()` stops it.

| Probe | Function |
| --- | --- |
| 300 instances on one canvas, frame time | `s1(n, {file, artboard})` |
| Per-instance VM isolation, visible next frame | `s2(300)` |
| Hot-swap second `.riv`, recreate 300 instances | `s6(300)` |
| Layouts across three target rects | `s3()` |
| Text height readback at widths 200 / 400 | `s4()` |
| Pointer input to state machine and VM hover | `s5()` (exploratory), `s5Vm()` |
| Inspect `.riv` structure | `describe(file)` |
| Mutate VM list from code | `s8List()` |

Headless CI has no GPU: fps there is software GL and only informative. Main-thread cost (`submitMs`) is the number
that transfers to a GPU.

## Assets

Public sample files, MIT licensed, used as test fixtures in `playground/probe/assets/`.

| File | Source (repo, path, commit) |
| --- | --- |
| `layout_test.riv`, `person_databinding_test.riv`, `rating.riv` (only for manual `s1`) | github.com/rive-app/rive-react `examples/public/`, 658ea62 |
| `look.riv` | github.com/rive-app/rive-wasm `js/examples/_frameworks/parcel_example_canvas/`, e86028b |
| `data_bind_runtime_test.riv`, `data_binding_lists.riv` | github.com/rive-app/rive-wasm `js/test/assets/`, e86028b |

License: `assets/LICENSE` (MIT, Rive).

Files from `rive-docs` were not taken: that repo has no license.
