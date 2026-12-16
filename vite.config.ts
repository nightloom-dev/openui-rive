import { globSync } from 'node:fs';
import { defineConfig } from 'vite';

// Корень Vite — корень репо (ADR-0003): index.html — оболочка песочницы, её код — playground/ (unwinned).
// Любой playground/**/*.html попадает в сборку сам (страницы проб, галерея). `--mode lib` — npm-пакет (N13).
const pages = ['index.html', ...globSync('playground/**/*.html')];

export default defineConfig(({ mode }) => ({
  base: './',
  server: { watch: { ignored: ['**/.longhaul/**', '**/.claude/**'] } },
  // Без этого Vite сканирует html во всех worktree воркеров (.longhaul/tmp/wt-*).
  optimizeDeps: { entries: pages },
  build:
    mode === 'lib'
      ? { outDir: 'dist-lib', lib: { entry: 'src/index.ts', formats: ['es'], fileName: 'index' } }
      : { outDir: 'dist', rollupOptions: { input: pages } },
}));
