import { expect, test, type Page } from '@playwright/test';
import type { HostEvent } from '../src/contracts';
import { pickReplay } from './sandbox';

// AC-18: the DOM mirror. Sandbox, replay `form` (Input, Select, Button in scene order), checked by roles only.

async function open(page: Page) {
  await page.goto('/');
  await page.evaluate(() => window.sandbox);
  await pickReplay(page, 'form');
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
    await expect.poll(actions).toEqual([expect.objectContaining({ action: 'ToAssistant', args: expect.anything() })]);
  });
}

test('an updated element keeps its identity between scenes', async ({ page }) => {
  await open(page);
  const input = page.getByTestId('dom-mirror').getByRole('textbox');
  const handle = await input.elementHandle();
  await page.evaluate(() => window.sandbox.then((s) => s.core()!.dispatch({ type: 'input', key: 'root.4', value: 'Ada', caret: 3 })));
  await expect(input).toHaveText('Ada'); // the Input's mirror element is a textbox stop, its text is the value
  expect(await handle!.evaluate((el, b) => el === b, await input.elementHandle())).toBe(true);
});

// The host's hidden <input> is the one text field: Tab reaches it through the Input's mirror element and goes on from
// there. Core gets one blur and one focus per move: focus never bounces between the mirror and the field.
test('Tab into and out of an Input: the host text field takes DOM focus, Core sees each move once', async ({ page }) => {
  await open(page);
  await page.evaluate(() => window.sandbox.then((s) => {
    const core = s.core()!;
    const dispatch = core.dispatch;
    const sent: HostEvent[] = ((window as unknown as { sent: HostEvent[] }).sent = []);
    core.dispatch = (e) => { sent.push(e); dispatch(e); };
  }));
  const moves = () => page.evaluate(() => (window as unknown as { sent: HostEvent[] }).sent.filter((e) => e.type !== 'input'));
  const mirror = page.getByTestId('dom-mirror');
  const field = page.getByTestId('host-text-input');
  await mirror.getByRole('combobox').focus();
  await page.keyboard.press('Shift+Tab'); // back to the Input
  await expect(field).toBeFocused();
  await expect(field).toHaveAccessibleName('Your name');
  await page.keyboard.type('Ada');
  await expect(mirror.getByRole('textbox')).toHaveText('Ada');
  await page.keyboard.press('Tab');
  await expect(mirror.getByRole('combobox')).toBeFocused();
  expect(await moves()).toEqual([
    { type: 'focus', key: 'root.6/select' },
    { type: 'blur', key: 'root.6/select' },
    { type: 'focus', key: 'root.4' },
    { type: 'blur', key: 'root.4' },
    { type: 'focus', key: 'root.6/select' },
  ]);
  await expect(field).not.toBeFocused();
  await expect(field).toBeHidden(); // unbound: out of the Tab order and the accessibility tree
});
