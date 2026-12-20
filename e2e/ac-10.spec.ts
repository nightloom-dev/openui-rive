import { expect, test } from '@playwright/test';

// AC-10: the sandbox overlay measures the time from the first chunk of the Q4 replay to the first frame with a Ghost
// (data-ghost-ms; data-ghost-chunk-ms is the same from the chunk that brought the Ghost, for information).
test('AC-10 first ghost on the Q4 replay', async ({ page }) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/index.html?debug&ghosts=1');
  await page.evaluate(() => window.sandbox); // Rive and the host are up; the first run raced their startup
  await page.getByTestId('play-button').click(); // q4-revenue is the first replay
  const overlay = page.locator('[data-testid="overlay"]');
  await expect(overlay).toBeVisible();
  await expect(overlay).toHaveAttribute('data-ghost-ms', /^\d/, { timeout: 30_000 });
  const ms = Number(await overlay.getAttribute('data-ghost-ms'));
  test.info().annotations.push({ type: 'first ghost, ms', description: `${ms} (from its chunk: ${await overlay.getAttribute('data-ghost-chunk-ms')})` });
  // < 100 ms locally (BENCH=1); in CI headless on software GL: logged, limit x3
  expect(ms).toBeGreaterThanOrEqual(0);
  expect(ms).toBeLessThan(process.env.BENCH ? 100 : 300);
  expect(errors).toEqual([]);
});
