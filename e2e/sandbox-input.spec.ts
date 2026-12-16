import { expect, test } from '@playwright/test';

// Input nodes edit through a DOM <input> over the canvas (no window.prompt); every edit reaches Core.
test('sandbox: clicking an Input opens an overlay, typing reaches Core, Enter closes it', async ({ page }) => {
  const dialogs: string[] = [];
  page.on('dialog', (d) => { dialogs.push(d.message()); void d.dismiss(); });
  await page.goto('/');
  await page.evaluate(() => window.sandbox);
  await page.getByTestId('replay-select').selectOption('form');
  await page.getByTestId('play-button').click();
  await expect(page.getByTestId('source')).toHaveAttribute('data-ended', '1');
  const key = await page.evaluate(() => window.sandbox.then((s) => s.core()!.layout(720).nodes.find((n) => n.role === 'input')!.key));
  // draw is on the next frame; click where the sandbox's current scene has the node
  const at = async () => page.evaluate((k) => window.sandbox.then((s) => {
    const n = s.core()!.layout(720).nodes.find((x) => x.key === k)!;
    const b = document.querySelector<HTMLCanvasElement>('[data-testid="rive-stage"]:not([hidden]), canvas#stage:not([hidden])')!.getBoundingClientRect();
    return { x: b.left + n.rect.x + n.rect.w / 2, y: b.top + n.rect.y + n.rect.h / 2 };
  }), key);
  const p = await at();
  await page.mouse.click(p.x, p.y);
  const overlay = page.getByTestId('input-overlay');
  await expect(overlay).toBeFocused();
  await overlay.fill('Ada');
  const value = () => page.evaluate((k) => window.sandbox.then((s) => {
    const n = s.core()!.layout(720).nodes.find((x) => x.key === k)!;
    return n.props.value ?? n.props.text;
  }), key);
  await expect.poll(value).toBe('Ada');
  await overlay.press('Enter');
  await expect(overlay).toHaveCount(0);
  expect(dialogs).toEqual([]);
});
