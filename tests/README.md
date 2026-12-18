# Tests

Unit, integration, and conformance tests run with Vitest:

- `npm test` — run the full Vitest suite (`tests/<area>/*.test.ts` and co-located `src/**/*.test.ts`).
- `npm run conformance` — run the OpenUI 1.0 conformance suite (`tests/conformance/`) and update `tests/conformance/report.json`.
- `npm run fuzz` — run the extended scene fuzzer (`tests/core/fuzz-scene.test.ts`).

## Layout

- `tests/core/` — parser, streaming, reconciler, layout, state, and scene unit/fuzz tests.
- `tests/web/` — web host, DOM mirror, custom element, chart, backdrop, and hot-swap tests.
- `tests/kits/` — kit generator (`kitgen`), kit linter, font/material/control rendering tests.
- `tests/conformance/` — OpenUI 1.0 L1/L2 conformance runners and vendored fixtures.
- `tests/playground/` — playground UI helpers, replay, inspector, and gallery unit tests.
