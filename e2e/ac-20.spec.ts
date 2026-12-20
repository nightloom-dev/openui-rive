import { expect, test } from '@playwright/test';
import { openSettings } from './sandbox';
import { SCENARIOS } from '../src/modules/llm/scenario-list';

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
  await openSettings(page);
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
  await openSettings(page);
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
  // the default replay is the recorded q4-revenue: 11.7 s at x1
  await expect(page.getByTestId('source')).toHaveAttribute('data-ended', '1', { timeout: 35_000 });
  expect(external).toEqual([]);
});

test('AC-20: the ghosts toggle (off by default) controls ghosts from the first frame', async ({ page }) => {
  const firstFrameGhosts = async (ghosts: boolean) => {
    await page.goto('/');
    await page.getByTestId('replay-select').selectOption('stream-ghosts');
    await openSettings(page);
    await page.getByTestId('speed-select').selectOption('0.5');
    await openSettings(page, false);
    await page.getByTestId('xray-button').click(); // the toggle lives in the X-Ray panel
    await page.getByTestId('ghosts-toggle').setChecked(ghosts);
    await page.getByTestId('play-button').click();
    await expect(page.getByTestId('source')).not.toBeEmpty();
    // Core's scene right after the first chunk (the next chunk is 800 ms away), not the drawn frame
    return page.evaluate(() => window.sandbox.then((x) => x.core()!.layout(720).nodes.filter((n) => n.primitive === 'Ghost').length));
  };
  expect(await firstFrameGhosts(true)).toBeGreaterThan(0);
  expect(await firstFrameGhosts(false)).toBe(0);
});

test('AC-20: exactly 8 recorded replays (probe is extra), fixtures after them', async ({ page }) => {
  await page.goto('/');
  const options = await page.getByTestId('replay-select').locator('option').allTextContents();
  const recorded = SCENARIOS.map((s) => s.name);
  expect(options.filter((o) => recorded.includes(o))).toHaveLength(8);
  expect(options.slice(0, 9).sort()).toEqual([...recorded, 'probe'].sort());
  expect(options[0]).toBe('q4-revenue');
});

test('AC-20: nodes-300 draws 300 items', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('replay-select').selectOption('nodes-300');
  await page.getByTestId('play-button').click();
  await expect(page.getByTestId('source')).toHaveAttribute('data-ended', '1');
  await expect.poll(async () => Number(await page.getByTestId('node-count').innerText())).toBeGreaterThanOrEqual(300);
});
