import { defineConfig } from 'vitest/config';

// Unit-тесты — только src/ и tests/. e2e/ гоняет Playwright, worktree воркеров (.claude/, .longhaul/tmp/) — свои.
// ponytail: вне CI — 3 потока: до 8 воркеров диспетчера гоняют verify --fast разом, иначе load average 40+ и таймауты 5 с.
export default defineConfig({
  test: { include: ['src/**/*.test.ts', 'tests/**/*.test.ts'], maxWorkers: process.env.CI ? undefined : 3 },
});
