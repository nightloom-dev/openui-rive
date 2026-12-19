import { globSync } from 'node:fs';
import { basename } from 'node:path';
import { defineConfig } from 'vite';

// Корень Vite — корень репо (ADR-0003): index.html — оболочка песочницы, её код — playground/ (unwinned).
// Любой playground/**/*.html попадает в сборку сам (страницы проб, галерея); landing/ — заглушка лендинга (0et.84). npm-пакет собирает vite.lib.config.ts (N13).
const pages = ['index.html', 'landing/index.html', ...globSync('playground/**/*.html')];

export default defineConfig({
  base: './',
  // Свой кэш на worktree: параллельные dev-серверы не пересобирают общий node_modules/.vite/deps.
  cacheDir: `node_modules/.vite/${basename(process.cwd())}`,
  server: { watch: { ignored: ['**/.longhaul/**', '**/.claude/**'] } },
  // Без этого Vite сканирует html во всех worktree воркеров (.longhaul/tmp/wt-*).
  optimizeDeps: { entries: pages },
  build: { outDir: 'dist', rollupOptions: { input: pages } },
});
