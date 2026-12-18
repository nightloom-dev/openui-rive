import { globSync } from 'node:fs';
import { defineConfig } from 'vite';

// Корень Vite — корень репо (ADR-0003): index.html — оболочка песочницы, её код — playground/ (unwinned).
// Любой playground/**/*.html попадает в сборку сам (страницы проб, галерея). npm-пакет собирает vite.lib.config.ts (N13).
const pages = ['index.html', ...globSync('playground/**/*.html')];

export default defineConfig({
  base: './',
  server: { watch: { ignored: ['**/.longhaul/**', '**/.claude/**'] } },
  // Без этого Vite сканирует html во всех worktree воркеров (.longhaul/tmp/wt-*).
  optimizeDeps: { entries: pages },
  build: { outDir: 'dist', rollupOptions: { input: pages } },
});
