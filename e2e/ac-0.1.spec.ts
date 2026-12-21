import { expect, test } from '@playwright/test';

// Dev server serves the playground shell and Playwright exposes WebGL2 in headless mode
// (required by all host e2e tests).
test('dev server serves the playground shell with WebGL2 available', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('OpenUI Rive Studio');
  await expect(page.locator('canvas#stage')).toBeAttached();
  const webgl2 = await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null);
  expect(webgl2).toBe(true);
});
