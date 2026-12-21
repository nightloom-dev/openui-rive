import { globSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

// Корень Vite — корень репо (ADR-0003): index.html — оболочка песочницы, её код — playground/ (unwinned).
// Любой playground/**/*.html попадает в сборку сам (страницы проб, галерея); лендинг — public/landing/, копируется как есть (страница человека). npm-пакет собирает vite.lib.config.ts (N13).
const pages = ['index.html', ...globSync('playground/**/*.html')];

// AC-32: in `npm run dev` saving kits/<name>.riv tells the open sandbox (WebSocket event `openui:kit`) to swap that kit.
// Not part of the build (`apply: 'serve'`).
export const kitReload = (): Plugin => ({
  name: 'openui-kit-reload',
  apply: 'serve',
  configureServer(server) {
    const kits = resolve(server.config.root, 'kits');
    server.watcher.on('change', (file) => {
      if (dirname(file) === kits && file.endsWith('.riv')) server.ws.send({ type: 'custom', event: 'openui:kit', data: { name: basename(file, '.riv') } });
    });
  },
});

export default defineConfig({
  plugins: [kitReload()],
  base: './',
  assetsInclude: ['**/*.riv'], // src/kit-default.ts imports kits/blueprint.riv?inline (<openui-rive> in the dev server)
  // Свой кэш на worktree: параллельные dev-серверы не пересобирают общий node_modules/.vite/deps.
  cacheDir: `node_modules/.vite/${basename(process.cwd())}`,
  server: { watch: { ignored: ['**/.longhaul/**', '**/.claude/**'] } },
  // Без этого Vite сканирует html во всех worktree воркеров (.longhaul/tmp/wt-*).
  optimizeDeps: { entries: pages },
  build: { outDir: 'dist', rollupOptions: { input: pages } },
});
