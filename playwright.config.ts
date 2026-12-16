import { defineConfig } from '@playwright/test';

// Один файл e2e/ac-<n>.spec.ts на сценарий из docs/spec/ACCEPTANCE.md.
// Порт — свой на каждую worktree: параллельные verify воркеров не делят dev-сервер и не тестируют чужой код.
const cwdHash = [...process.cwd()].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 1000, 0);
const port = Number(process.env.E2E_PORT) || 5200 + cwdHash;

export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.spec.ts',
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: process.env.E2E_BASE_URL ?? `http://localhost:${port}`,
    // WebGL2 в headless без GPU — программный SwiftShader (SPEC §8.3, проба AC-0.4).
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
  },
  // port, не url: Playwright не считает ответ 404 на / готовностью сервера.
  webServer: { command: `npm run dev -- --port ${port} --strictPort`, port, reuseExistingServer: false },
});
