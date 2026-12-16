import { defineConfig } from 'vitest/config';

// Unit and integration tests live in src/ and tests/; e2e/ is run separately by Playwright.
// Cap local parallelism outside CI to keep CPU load and test timers steady.
export default defineConfig({
  test: { include: ['src/**/*.test.ts', 'tests/**/*.test.ts'], maxWorkers: process.env.CI ? undefined : 3 },
});
