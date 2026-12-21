# End-to-End Tests

Browser end-to-end tests run with Playwright against the Vite dev server (`playwright.config.ts`):

```bash
npm run e2e
```

## Coverage

- Playground sandbox startup, replays, live BYOK streaming, and custom `.riv` component shelf.
- WebGL2 Rive host rendering, instance lifecycle, scrolling, DPR snapping, clipping, and backdrop layers.
- Kit generator (`kitgen`) verification across themes (`atelier`, `blueprint`, `hardware`) and live kit hot-swapping.
- Pointer, keyboard, IME text input, and accessible DOM mirror synchronization.
- Gallery page (`playground/gallery`), conformance report page (`playground/report`), packed library example (`examples/vite-q4`), and the `<openui-rive>` custom element.
