import { defineConfig } from 'vite';

// Library build: two ESM entry points — `index` (headless Core) and `web` (Rive host, `mount`, <openui-rive>).
// The default built-in kit is bundled inline in the kit-default chunk; runtime and Rive dependencies stay external.
export default defineConfig({
  assetsInclude: ['**/*.riv'], // so that `?inline` turns the built-in kit into a data URL
  build: {
    outDir: 'dist-lib',
    lib: { entry: { index: 'src/index.ts', web: 'src/web.ts' }, formats: ['es'] },
    rollupOptions: { external: [/^@openuidev\/lang-core(\/.*)?$/, 'yoga-layout', 'marked', /^@rive-app\/webgl2-advanced(\/.*)?$/] },
  },
});
