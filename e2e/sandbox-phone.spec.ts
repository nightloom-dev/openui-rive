import { expect, test } from '@playwright/test';
import { playOnRive } from './sandbox';

// The sandbox on a phone (390 px, below 808): no sideways scroll; Core lays out at the window's width, the host canvas
// and the DOM mirror box have the scene's width (sandbox sceneWidth = innerWidth - 88).

test.use({ viewport: { width: 390, height: 800 } });

test('sandbox at 390 px: no horizontal scroll, host and mirror match the scene', async ({ page }) => {
  test.setTimeout(120_000);
  await playOnRive(page, 'q4-revenue', 4);
  await expect(page.getByTestId('source')).toHaveAttribute('data-ended', '1', { timeout: 60_000 });
  const r = await page.evaluate(async () => {
    const s = await window.sandbox;
    const box = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)!.getBoundingClientRect();
    return {
      scroll: document.documentElement.scrollWidth,
      inner: innerWidth,
      scene: s.core()!.layout(innerWidth - 88).width,
      stage: box('rive-stage').width,
      mirror: box('mirror-box').width,
    };
  });
  expect(r.scroll).toBeLessThanOrEqual(r.inner);
  expect(r.scene).toBe(302);
  expect(r.stage).toBeCloseTo(302, 0);
  expect(r.mirror).toBeCloseTo(302, 0);
});
