import type { Page } from '@playwright/test';

// playground/probe/ exposes its probes on window.__probe (see playground/probe/main.ts).
export async function openProbe(page: Page) {
  await page.goto('/playground/probe/index.html');
  await page.waitForFunction(() => '__probe' in window);
}

export const run = <T>(page: Page, fn: string, ...args: unknown[]): Promise<T> =>
  page.evaluate(([f, a]) => (window as unknown as { __probe: Record<string, (...x: unknown[]) => Promise<unknown>> }).__probe[f as string]!(...(a as unknown[])), [fn, args]) as Promise<T>;
