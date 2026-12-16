# Rive probes (M0, S1-S6, S8)

Page `playground/probe/index.html` (dev: `npm run dev`, then `/playground/probe/index.html`). Every probe is a function on
`window.__probe` (`playground/probe/probes.ts`); e2e specs `e2e/ac-0.4..0.6.spec.ts` call them in headless Chromium
(SwiftShader WebGL2). For the manual 60 fps check on a GPU run `__probe.live(300)` in the console: continuous
`requestAnimationFrame` loop, fps in the overlay; `__probe.stopLive()` stops it.

| Probe | Function | Spec |
| --- | --- | --- |
| S1 300 instances, one canvas, frame time | `s1(n, {file, artboard})` | AC-0.4 |
| S2 own VM instance each, write visible next frame | `s2(300)` | AC-0.4 |
| S6 second .riv, recreate 300 instances | `s6(300)` | AC-0.4 |
| S3 Layouts in three rects | `s3()` | AC-0.5 |
| S4 text height at width 200/400 | `s4()` | AC-0.5 |
| S5 pointer to state machine, VM hover | `s5()` (exploratory), `s5Vm()` | AC-0.5 |
| structure of a .riv | `describe(file)` | AC-0.5 |
| S8 VM list from code | `s8List()` | AC-0.6 |

Headless CI has no GPU: fps there is software GL and only informative. Main-thread cost (`submitMs`) is the number
that transfers to a GPU.

## Assets

Public sample files, MIT licensed, used as data only (stand-ins until the Rive file from the plan exists).
All paths are in `playground/probe/assets/`.

| File | Source (repo, path, commit) |
| --- | --- |
| `layout_test.riv`, `person_databinding_test.riv`, `rating.riv` (only for manual `s1`) | github.com/rive-app/rive-react `examples/public/`, 658ea62 |
| `look.riv` | github.com/rive-app/rive-wasm `js/examples/_frameworks/parcel_example_canvas/`, e86028b |
| `data_bind_runtime_test.riv`, `data_binding_lists.riv` | github.com/rive-app/rive-wasm `js/test/assets/`, e86028b |

License: `assets/LICENSE` (MIT, Rive).

Files from `rive-docs` were not taken: that repo has no license.
