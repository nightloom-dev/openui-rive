import { expect, test } from '@playwright/test';
import { openSettings } from './sandbox';

// AC-30 (3-up half): the 3-up button opens three canvases; typing in one panel's Input reaches the other two and the
// main Core's $state; leaving 3-up keeps that $state.

const PANELS = ['editorial', 'blueprint', 'hud'];
// The first Input of each panel's own Core: its text and, for the click, its centre in viewport CSS px once the host entered it.
const input = (page: import('@playwright/test').Page, panel: string) => page.evaluate((panel) => window.sandbox.then((s) => {
  const p = s.panels().find((x) => x.name === panel)!;
  const n = p.core.layout(440).nodes.find((x) => x.role === 'input')!;
  const b = document.querySelector('[data-testid="threeup-canvas-' + panel + '"]')!.getBoundingClientRect();
  return { text: n.props.text, entered: p.host.entered(n.key), x: b.left + n.rect.x + n.rect.w / 2, y: b.top + n.rect.y + n.rect.h / 2 - p.host.stats().scrollY };
}), panel);
const state = (page: import('@playwright/test').Page) => page.evaluate(() => window.sandbox.then((s) => s.core()!.state()));

test('AC-30: 3-up shows three canvases; typing in one is seen in the other two; leaving keeps $state', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => window.sandbox);
  await page.getByTestId('replay-select').selectOption('signup');
  await openSettings(page);
  await page.getByTestId('speed-select').selectOption('4');
  await openSettings(page, false);
  await page.getByTestId('play-button').click();
  await expect(page.getByTestId('source')).toHaveAttribute('data-ended', '1');

  await expect(page.getByTestId('threeup-button')).toHaveAttribute('aria-pressed', 'false');
  await page.getByTestId('threeup-button').click();
  await expect(page.getByTestId('threeup-button')).toHaveAttribute('aria-pressed', 'true');
  for (const p of PANELS) await expect(page.getByTestId(`threeup-canvas-${p}`)).toBeVisible();

  // Click the first Input on the middle canvas, then type: the host's text field takes it.
  await expect.poll(async () => (await input(page, 'blueprint')).entered).toBe(true);
  const at = await input(page, 'blueprint');
  await page.mouse.click(at.x, at.y);
  await expect(page.getByTestId('host-text-input')).toBeFocused();
  await page.keyboard.type('Ada');

  for (const p of PANELS) await expect.poll(async () => (await input(page, p)).text).toBe('Ada');
  await expect.poll(async () => Object.values(await state(page))).toContain('Ada');
  const typed = await state(page);

  await page.getByTestId('threeup-button').click();
  await expect(page.getByTestId('threeup-button')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('threeup-canvas-hud')).toHaveCount(0);
  expect(await state(page)).toEqual(typed);
});
