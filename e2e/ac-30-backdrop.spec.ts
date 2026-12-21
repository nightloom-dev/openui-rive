import { expect, test, type Page } from '@playwright/test';

// AC-30 (ADR-0021 п.4): the kit's page under the Rive canvas, painted by the host on the backdrop layer — Hardware's
// chassis is dark, Blueprint's page carries the millimetre grid.

/** RGBA of the backdrop layer at scene CSS px (x, y): the layer reaches past the Rive canvas by the sheet's padding. */
const pixel = (page: Page, x: number, y: number) => page.evaluate(([x, y]) => {
  const c = document.querySelector<HTMLCanvasElement>('[data-testid="backdrop-layer"]')!;
  const box = c.getBoundingClientRect(), stage = document.querySelector('[data-testid="rive-stage"]')!.getBoundingClientRect();
  const k = c.width / box.width; // device px per CSS px
  return [...c.getContext('2d')!.getImageData(Math.round((x + stage.left - box.left) * k), Math.round((y + stage.top - box.top) * k), 1, 1).data];
}, [x, y] as const);

async function open(page: Page, kit: string) {
  await page.goto(`/?kit=${kit}`);
  await page.waitForFunction(() => window.sandbox !== undefined); // a cold dev server may reload the page once
  await page.evaluate(() => window.sandbox.then((s) => s.swapped()));
  // The layer is the canvas box (and the sheet's padding), which grows with the streamed scene: the probed pixels are on
  // it once the replay is whole.
  await expect(page.getByTestId('source')).toHaveAttribute('data-ended', '1', { timeout: 60_000 });
  await expect.poll(() => page.evaluate(() => window.sandbox.then((s) => s.kit?.kit.tokens.backdrop))).toBe(kit === 'hardware' ? 'metal' : 'grid');
  await expect(page.getByTestId('backdrop-layer')).toBeVisible();
  await expect.poll(() => pixel(page, 300, 150).then((p) => p[3]), { timeout: 20_000 }).toBe(255); // painted (SwiftShader in CI is slow)
}

test('AC-30: under Hardware the page is dark; under Blueprint it has grid lines', async ({ page }) => {
  test.setTimeout(120_000);
  await open(page, 'hardware');
  const [r, g, b] = await pixel(page, 300, 150);
  expect(Math.max(r!, g!, b!)).toBeLessThan(48);

  await open(page, 'blueprint');
  const line = await pixel(page, 40, 60); // a major vertical line (every 40 px), below the top ruler
  const cell = await pixel(page, 44, 60); // inside a cell
  for (const [i, v] of cell.slice(0, 3).entries()) expect(Math.abs(v - [11, 47, 85][i]!)).toBeLessThanOrEqual(2);
  expect(line[0]! + line[1]! + line[2]!).toBeGreaterThan(cell[0]! + cell[1]! + cell[2]! + 30);
});

// b49.176: the live page — under Blueprint the crosshair follows the cursor across the backdrop.
test('AC-30: under Blueprint a cursor over the canvas draws the crosshair on the backdrop, and it goes with the cursor', async ({ page }) => {
  test.setTimeout(120_000);
  await open(page, 'blueprint');
  const b = (await page.getByTestId('rive-stage').boundingBox())!; // the cursor in scene px
  const sum = async (x: number, y: number) => (await pixel(page, x, y)).slice(0, 3).reduce((a, v) => a + v, 0);
  const cell = await sum(300, 260); // inside a grid cell, below the cursor's column
  await page.mouse.move(b.x + 300, b.y + 200);
  await expect.poll(() => sum(300, 260)).toBeGreaterThan(cell + 30); // on the crosshair's vertical line
  await page.mouse.move(b.x + 404, b.y + 204);
  await expect.poll(() => sum(300, 260)).toBeLessThan(cell + 10); // the line moved on with the cursor
});
