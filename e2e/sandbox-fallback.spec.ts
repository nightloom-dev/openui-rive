import { expect, test } from '@playwright/test';

// Sandbox without WebGL2: the Rive host cannot be created; the sandbox falls back to 2D without an uncaught error.
test.use({ launchOptions: { args: ['--disable-webgl2', '--disable-webgl', '--disable-gpu'] } });

test('sandbox: no WebGL2 falls back to the 2D renderer', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/');
  await page.evaluate(() => window.sandbox); // resolves
  await expect(page.getByTestId('renderer-select')).toHaveValue('2d');
  await expect(page.locator('canvas#stage')).toBeVisible();
  await expect(page.getByTestId('rive-stage')).toBeHidden();
  await page.getByTestId('play-button').click();
  await expect(page.getByTestId('source')).toHaveAttribute('data-ended', '1', { timeout: 15_000 });
  const painted = await page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>('canvas#stage')!;
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    return d.some((v, i) => i % 4 === 3 && v > 0);
  });
  expect(painted).toBe(true);
  expect(errors).toEqual([]);
});

