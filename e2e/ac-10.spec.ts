import { expect, test } from '@playwright/test';

// AC-10: the sandbox overlay measures the time from the first chunk of the Q4 replay to the first frame with a Ghost
// (data-ghost-ms, logged) and from the chunk that brought the Ghost (data-ghost-chunk-ms, the one checked).
// The Opus recording carries its first forward reference ~180 ms after the first chunk, so the time from the first chunk
// measures the model's pause; the renderer's delay is measured from the chunk with the Ghost (assumption A-16).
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
  await expect(overlay).toHaveAttribute('data-ghost-chunk-ms', /^\d/); // an empty attribute would read as 0 and pass
  const chunkMs = Number(await overlay.getAttribute('data-ghost-chunk-ms')); // set in the same frame as data-ghost-ms
  test.info().annotations.push({ type: 'first ghost, ms', description: `${ms} (from its chunk: ${chunkMs})` });
  // < 100 ms locally (BENCH=1); in CI headless on software GL: logged, limit x3
  expect(ms).toBeGreaterThanOrEqual(0);
  expect(chunkMs).toBeGreaterThanOrEqual(0);
  expect(chunkMs).toBeLessThan(process.env.BENCH ? 100 : 300);
  expect(errors).toEqual([]);
});
