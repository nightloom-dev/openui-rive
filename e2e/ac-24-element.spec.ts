import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

// AC-24 tail (b49.102): <openui-rive> in a real browser with the default wasm URL (unpkg; the request is answered from
// node_modules, so the test is offline) and the default kit. The dev server serves src/web.ts.
test.setTimeout(90_000);

test('<openui-rive> streams src and Rive draws it; rive.wasm comes from the default unpkg URL', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  const wasmRequests: string[] = [];
  await page.route(/unpkg\.com\/.*rive\.wasm$/, async (route) => {
    wasmRequests.push(route.request().url());
    await route.fulfill({ contentType: 'application/wasm', body: await readFile('node_modules/@rive-app/webgl2-advanced/rive.wasm') });
  });
  await page.route('**/__element.html', (route) => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><openui-rive id="e" src="/__answer.txt" style="display:block;width:480px"></openui-rive><script type="module">import "/src/web.ts";</script>',
  }));
  await page.route('**/__answer.txt', (route) => route.fulfill({ body: 'root = Stack([a])\na = TextContent("hello")\n' }));
  await page.goto('/__element.html');
  type Ui = { host: { stats(): { drawn: number } } };
  await page.waitForFunction(async () => {
    const ui = await (document.getElementById('e') as unknown as { ui?: Promise<Ui> }).ui;
    return !!ui && ui.host.stats().drawn > 0;
  }, undefined, { timeout: 60_000 });
  expect(wasmRequests).toEqual([expect.stringMatching(/^https:\/\/unpkg\.com\/@rive-app\/webgl2-advanced@\d+\.\d+\.\d+\/rive\.wasm$/)]);
  expect(await page.locator('#e canvas').count()).toBe(3); // Rive canvas, the Chart 2D layer (ADR-0019) and the page under it (ADR-0021 п.4)
  expect(problems).toEqual([]);
});
