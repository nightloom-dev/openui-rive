import { defineConfig } from 'vite';

// npm-пакет (AC-24): entry src/index.ts → dist-lib/index.js (ESM). Зависимости рантайма — external.
export default defineConfig({
  build: {
    outDir: 'dist-lib',
    lib: { entry: 'src/index.ts', formats: ['es'], fileName: 'index' },
    rollupOptions: { external: [/^@openuidev\/lang-core(\/.*)?$/, 'yoga-layout', 'marked'] },
  },
});
