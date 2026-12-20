import { expect, test } from '@playwright/test';

// AC-0.1: dev-сервер отдаёт пустую песочницу. Заодно — что конфиг Playwright даёт WebGL2 в headless
// (на этом стоят все e2e хоста, AC-0.4).
test('AC-0.1: dev-сервер отдаёт оболочку песочницы, WebGL2 доступен', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('OpenUI Rive Studio');
  await expect(page.locator('canvas#stage')).toBeAttached();
  const webgl2 = await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null);
  expect(webgl2).toBe(true);
});
