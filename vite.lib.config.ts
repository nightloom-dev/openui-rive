import { defineConfig } from 'vite';

// npm-пакет (AC-24, ADR-0015): два входа — `index` (Core) и `web` (Rive-хост, `mount`, <openui-rive>); кит по умолчанию
// лежит в чанке kit-default (inline). Зависимости рантайма и Rive — external.
export default defineConfig({
  assetsInclude: ['**/*.riv'], // so that `?inline` turns the built-in kit into a data URL
  build: {
    outDir: 'dist-lib',
    lib: { entry: { index: 'src/index.ts', web: 'src/web.ts' }, formats: ['es'] },
    rollupOptions: { external: [/^@openuidev\/lang-core(\/.*)?$/, 'yoga-layout', 'marked', /^@rive-app\/webgl2-advanced(\/.*)?$/] },
  },
});
