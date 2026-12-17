import { expect, test } from '@playwright/test';
import { playOnRive } from './sandbox';

// AC-18: Tab through a scene taller than a small canvas. Chrome would centre a mirror element the canvas clips and
// scroll the page; the page stays, the host scrolls the scene and the focused node ends up whole inside the canvas.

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
