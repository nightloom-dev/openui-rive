import { expect, test, type Page } from '@playwright/test';

// AC-18: the DOM mirror. Sandbox, replay `form` (Input, Select, Button in scene order), checked by roles only.

async function open(page: Page) {
  await page.goto('/');
  await page.evaluate(() => window.sandbox);
  await page.getByTestId('replay-select').selectOption('form');
  await page.getByTestId('play-button').click();
  await expect(page.getByTestId('source')).toHaveAttribute('data-ended', '1');
  const actions = () => page.evaluate(() => (window as unknown as { actions: unknown[] }).actions);
  await page.evaluate(() => window.sandbox.then((s) => {
    const w = window as unknown as { actions: unknown[] };
    w.actions = [];
    s.core()!.onHostAction((a) => w.actions.push(a));
  }));
  return actions;
}

test('every interactive node has an element with role and aria-label', async ({ page }) => {
  await open(page);
  const mirror = page.getByTestId('dom-mirror');
  await expect(mirror.getByRole('textbox', { name: 'Your name' })).toHaveCount(1);
  await expect(mirror.getByRole('combobox', { name: 'Pick one' })).toHaveCount(1);
  await expect(mirror.getByRole('button', { name: 'Send' })).toHaveCount(1);
  const nodes = await page.evaluate(() => window.sandbox.then((s) => s.core()!.layout(720).nodes.filter((n) => n.role).length));
  await expect(mirror.locator('[data-key]')).toHaveCount(nodes);
});

test('Tab walks the fields in scene order; focus reaches Core', async ({ page }) => {
  await open(page);
  const focused = () => page.evaluate(() => window.sandbox.then((s) => s.core()!.focusedKey()));
  const mirror = page.getByTestId('dom-mirror');
  await mirror.getByRole('textbox').focus();
  expect(await focused()).toBe('root.4');
  await page.keyboard.press('Tab');
  await expect(mirror.getByRole('combobox')).toBeFocused();
  expect(await focused()).toBe('root.6/select');
  await page.keyboard.press('Tab');
  await expect(mirror.getByRole('button', { name: 'Send' })).toBeFocused();
  expect(await focused()).toBe('root.2');
});

for (const key of ['Enter', 'Space']) {
  test(`${key} on the button clicks it`, async ({ page }) => {
    const actions = await open(page);
    await page.getByTestId('dom-mirror').getByRole('button', { name: 'Send' }).focus();
    await page.keyboard.press(key);
    await expect.poll(actions).toEqual([{ action: 'ToAssistant', args: expect.anything() }]);
  });
}

test('an updated element keeps its identity between scenes', async ({ page }) => {
  await open(page);
  const input = page.getByTestId('dom-mirror').getByRole('textbox');
  const handle = await input.elementHandle();
  await page.evaluate(() => window.sandbox.then((s) => s.core()!.dispatch({ type: 'input', key: 'root.4', value: 'Ada', caret: 3 })));
  await expect(input).toHaveValue('Ada');
  expect(await handle!.evaluate((el, b) => el === b, await input.elementHandle())).toBe(true);
});
