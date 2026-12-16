import { defineConfig } from '@playwright/test';

// Derive a deterministic port per working directory so separate checkouts do not collide on a shared dev server.
const cwdHash = [...process.cwd()].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 1000, 0);
const port = Number(process.env.E2E_PORT) || 5200 + cwdHash;

export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.spec.ts',
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: process.env.E2E_BASE_URL ?? `http://localhost:${port}`,
    // Headless WebGL2 without a physical GPU relies on software SwiftShader.
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
  },
  // Use port rather than url so Playwright waits for the listening socket regardless of HTTP status.
  webServer: { command: `npm run dev -- --port ${port} --strictPort`, port, reuseExistingServer: false },
});
