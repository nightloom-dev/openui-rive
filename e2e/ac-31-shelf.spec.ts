import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

// Component shelf: "+ .riv Component" opens the shelf; a click on Gauge.riv shows its view-model schema and its LibrarySpec line and plays the replay
// into Core (StatusMascot.riv: its status-mascot replay); a .riv dropped on "Drop any .riv" gives the "+1 component in LibrarySpec" toast.

test('component shelf: a click on Gauge.riv shows the schema and signature and streams Gauge; a dropped .riv toasts', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => window.sandbox);

  await expect(page.getByTestId('shelf-title')).toHaveText('.riv Components');
  await expect(page.getByTestId('shelf')).toBeHidden();
  await page.getByTestId('add-component').click(); // the shelf is a dock row
  await expect(page.getByTestId('shelf')).toBeVisible();
  await expect(page.getByTestId('shelf-info')).toBeHidden();
  await page.getByTestId('shelf-card-Gauge').click();
  const info = page.getByTestId('shelf-info');
  await expect(info).toBeVisible();
  await expect(info).toContainText('Gauge.riv · view model');
  await expect(info).toContainText('value: number (bindable)');
  await expect(info).toContainText('LibrarySpec');
  await expect(page.getByTestId('replay-select')).toHaveAttribute('data-value', 'gauge-forecast');
  await expect(page.getByTestId('source')).toHaveAttribute('data-ended', '1', { timeout: 30_000 }); // gauge-forecast is ~9.6 s long
  const component = await page.evaluate(() => window.sandbox.then((s) => s.core()!.layout(720).nodes.find((n) => n.primitive === 'Custom')?.custom?.component));
  expect(component).toBe('Gauge');

  await page.getByTestId('shelf-card-StatusMascot').click();
  await expect(info).toContainText('StatusMascot.riv · view model');
  await expect(page.getByTestId('replay-select')).toHaveAttribute('data-value', 'status-mascot');
  await expect.poll(() => page.evaluate(() => window.sandbox.then((s) => s.core()!.layout(720).nodes.find((n) => n.primitive === 'Custom')?.custom?.component))).toBe('StatusMascot');

  const bytes = [...readFileSync('kits/components/Rating.riv')];
  await page.getByTestId('riv-drop').evaluate((zone, bytes) => {
    const dt = new DataTransfer();
    dt.items.add(new File([new Uint8Array(bytes)], 'Rating.riv'));
    zone.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, bytes);
  await expect(page.getByTestId('toast')).toContainText('+1 component in LibrarySpec: Rating');
  await expect(page.getByTestId('toast')).toContainText('using base metrics');
});
