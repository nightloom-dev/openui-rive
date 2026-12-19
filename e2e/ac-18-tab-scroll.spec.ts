import { expect, test } from '@playwright/test';
import { playOnRive } from './sandbox';

// AC-18: Tab through a scene taller than a small canvas. Chrome would centre a mirror element the canvas clips and
// scroll the page; the page stays, the host scrolls the scene and the focused node ends up whole inside the canvas.

/** The page has somewhere to scroll to: without that `scrollY` staying 0 proves nothing. */
const scrollable = () => document.documentElement.scrollHeight > innerHeight;

test('Tab to a node clipped by the canvas bottom: the page does not scroll, the host does, the node is whole in view', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 420 });
  await playOnRive(page, 'settings', 4);
  await expect(page.getByTestId('source')).toHaveAttribute('data-ended', '1', { timeout: 60_000 });
  const keys = await page.evaluate(() => window.sandbox.then((s) => s.core()!.layout(720).nodes.filter((n) => n.role).map((n) => n.key)));
  expect(keys.length).toBeGreaterThan(3);
  const mirror = page.getByTestId('dom-mirror');
  await mirror.locator('[data-key]').first().focus();
  const pageY = () => page.evaluate(() => window.scrollY);
  const y0 = await pageY();
  expect(await page.evaluate(scrollable)).toBe(true);
  let hostMoved = false;
  for (let i = 0; i < keys.length; i++) {
    await page.keyboard.press('Tab');
    expect(await pageY()).toBe(y0);
    const s = await page.evaluate(() => window.sandbox.then(async (s) => {
      await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))); // the host syncs focus on its frame
      const c = document.querySelector('[data-testid="rive-stage"]')!.getBoundingClientRect();
      const k = (document.activeElement as HTMLElement | null)?.dataset.key;
      const n = s.core()!.layout(720).nodes.find((x) => x.key === k);
      return { scroll: s.host()!.stats().scrollY, top: n ? c.top + n.rect.y - s.host()!.stats().scrollY : null, bottom: n ? c.top + n.rect.y + n.rect.h - s.host()!.stats().scrollY : null, cTop: c.top, cBottom: c.bottom };
    }));
    if (s.scroll > 0) hostMoved = true;
    if (s.top !== null) { expect(s.top).toBeGreaterThanOrEqual(s.cTop - 0.5); expect(s.bottom!).toBeLessThanOrEqual(s.cBottom + 0.5); }
  }
  expect(hostMoved).toBe(true);
});

// Tab from an Input's text field goes through the node's own mirror element (focus by script) to the next one: two
// focus events for one Tab, and it is the second that makes Chrome scroll the page.
test('Tab from an Input text field to a node the canvas bottom cuts: the page stays, the host scrolls', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 420 });
  await playOnRive(page, 'settings', 4);
  await expect(page.getByTestId('source')).toHaveAttribute('data-ended', '1', { timeout: 60_000 });
  // The last Input, the node after it, and a window whose bottom cuts that node in half.
  const cut = await page.evaluate(() => window.sandbox.then((s) => {
    const nodes = s.core()!.layout(720).nodes.filter((n) => n.role);
    const i = nodes.map((n) => n.primitive).lastIndexOf('Input');
    const next = nodes[i + 1]!;
    const top = document.querySelector('[data-testid="rive-stage"]')!.getBoundingClientRect().top;
    return { input: nodes[i]!.key, next: next.key, height: Math.round(top + next.rect.y + next.rect.h / 2) };
  }));
  await page.setViewportSize({ width: 900, height: cut.height });
  await playOnRive(page, 'settings', 4);
  await expect(page.getByTestId('source')).toHaveAttribute('data-ended', '1', { timeout: 60_000 });
  await page.locator(`div[data-key="${cut.input}"]`).focus();
  await expect(page.locator(`input[data-key="${cut.input}"]`)).toBeFocused(); // the host's text field took it
  expect(await page.evaluate(scrollable)).toBe(true);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await page.keyboard.press('Tab');
  await expect(page.locator(`[data-key="${cut.next}"]`)).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await expect.poll(() => page.evaluate(() => window.sandbox.then((s) => s.host()!.stats().scrollY))).toBeGreaterThan(0);
});
