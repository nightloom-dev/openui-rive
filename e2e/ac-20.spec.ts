import { expect, test } from '@playwright/test';

// AC-20: sandbox works without a key. Runs real Core on OpenUI Lang replays (recorded streams and fixtures).
const duration = (page: import('@playwright/test').Page) =>
  page.getByTestId('duration').innerText().then(Number);

test('AC-20: every replay plays and streams source', async ({ page }) => {
  await page.goto('/');
  const options = await page.getByTestId('replay-select').locator('option').allTextContents();
  expect(options.length).toBeGreaterThan(0);
  for (const name of options) {
    await page.getByTestId('replay-select').selectOption(name);
    await page.getByTestId('play-button').click();
    await expect(page.getByTestId('source')).not.toBeEmpty();
  }
});

test('AC-20: speed scales duration', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('replay-select').selectOption('with-errors');
  await page.getByTestId('speed-select').selectOption('1');
  await page.getByTestId('play-button').click();
  const d1 = await duration(page);
  await page.getByTestId('speed-select').selectOption('4');
  await page.getByTestId('play-button').click();
  expect(await duration(page)).toBe(d1 / 4);
});

test('AC-20: errors appear only after the end', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('replay-select').selectOption('with-errors');
  await page.getByTestId('speed-select').selectOption('0.5');
  await page.getByTestId('play-button').click();
  await expect(page.getByTestId('errors').locator('li')).toHaveCount(0);
  await expect(page.getByTestId('source')).toContainText('x = Unknown()'); // mid-stream
  await expect(page.getByTestId('errors').locator('li')).toHaveCount(0);
  await expect(page.getByTestId('errors').locator('li')).toHaveCount(1, { timeout: 8000 });
});

test('AC-20: at least two themes', async ({ page }) => {
  await page.goto('/');
  expect(await page.getByTestId('theme-select').locator('option').count()).toBeGreaterThanOrEqual(2);
});

test('AC-20: no requests to LLM providers', async ({ page }) => {
  const external: string[] = [];
  page.on('request', (r) => { if (!r.url().startsWith('http://localhost')) external.push(r.url()); });
  await page.goto('/');
  await page.getByTestId('play-button').click();
  // the default replay is the recorded q4-revenue: 7.3 s at x1
  await expect(page.getByTestId('source')).toHaveAttribute('data-ended', '1', { timeout: 15_000 });
  expect(external).toEqual([]);
});

test.fixme('AC-20: strict drops ghosts from the first frame', async ({ page }) => {
  // Ghost not yet in Core, l9z.14
  const firstFrameNodes = async (strict: boolean) => {
    await page.goto('/');
    await page.getByTestId('replay-select').selectOption('stream-ghosts');
    await page.getByTestId('speed-select').selectOption('0.5');
    await page.getByTestId('strict-toggle').setChecked(strict);
    await page.getByTestId('play-button').click();
    await expect(page.getByTestId('source')).not.toBeEmpty();
    return Number(await page.getByTestId('node-count').innerText());
  };
  const loose = await firstFrameNodes(false);
  expect(await firstFrameNodes(true)).toBeLessThan(loose);
});

test.fixme('AC-20: exactly 8 recorded replays', async () => {
  // Waits for recorded streams (playground/streams); v0 ships 5 fixture-based replays.
});
