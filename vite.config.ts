import { globSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

// Vite root is the repository root: index.html is the Studio shell, and its code lives in playground/.
// Any playground/**/*.html page is bundled automatically (probe pages, gallery, conformance report);
// public/landing/ is copied verbatim as static assets. The publishable npm library is built by vite.lib.config.ts.
const pages = ['index.html', ...globSync('playground/**/*.html')];

// In `npm run dev`, saving kits/<name>.riv notifies the open Studio (WebSocket event `openui:kit`) to hot-swap that kit.
// Disabled in production builds (`apply: 'serve'`).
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
  // Per-directory cache so separate local checkouts do not overwrite shared node_modules/.vite/deps.
  cacheDir: `node_modules/.vite/${basename(process.cwd())}`,
  server: { watch: { ignored: ['**/.tmp/**'] } },
  // Restrict dep pre-bundling scan to declared entry pages only.
  optimizeDeps: { entries: pages },
  build: { outDir: 'dist', rollupOptions: { input: pages } },
});
