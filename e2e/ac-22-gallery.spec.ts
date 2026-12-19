import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

test.describe.configure({ timeout: 120_000 }); // readiness may take up to 60 s

// AC-22, gallery page (playground/gallery): spec/gallery.oui through Core, drawn by the host (or the 2D fallback).
const M = Object.keys((JSON.parse(fs.readFileSync(new URL('../spec/openui-library.json', import.meta.url), 'utf8')) as { components: object }).components).length;

const open = async (page: Page, query = '') => {
  await page.goto(`/playground/gallery/index.html${query}`);
  await expect(page.locator('body')).toHaveAttribute('data-ready', '1', { timeout: 60_000 });
};
const keys = (page: Page) => page.evaluate(() => window.galleryPage.then((g) => g.scene().nodes.map((n) => n.key).join('|')));

/**
 * Click `key` through Core and wait until the page has handed the new scene to the host (its scene keys equal Core's layout,
 * setScene runs synchronously there), then step the host 30 frames in one evaluate (enter stagger, exits) and require
 * one instance per scene node and no exiting ones (the editorial kit has an artboard for every primitive, as in ac-13-swap).
 */
async function drawn(page: Page, key: string) {
  await page.evaluate((key) => window.galleryPage.then((p) => p.core.dispatch({ type: 'click', key })), key);
  await expect.poll(() => page.evaluate(() => window.galleryPage.then((p) => {
    const s = p.core.layout(p.scene().width).nodes.map((n) => n.key).join('|');
    const h = p.host!.stats();
    return s === p.scene().nodes.map((n) => n.key).join('|') && h.exiting === 0;
  })), { timeout: 10_000 }).toBe(true);
  const stats = await page.evaluate(() => window.galleryPage.then((p) => { for (let i = 0; i < 30; i++) p.host!.frame(1 / 60); const h = p.host!.stats(); return { instances: h.instances, exiting: h.exiting, nodes: p.scene().nodes.length }; }));
  expect(stats.exiting).toBe(0);
  expect(stats.instances).toBe(stats.nodes);
  const r = await page.evaluate(() => window.galleryPage.then((p) => ({ keys: p.scene().nodes.map((n) => n.key), prims: p.scene().nodes.map((n) => n.primitive), modalImages: p.scene().nodes.filter((n) => n.primitive === 'Image' && /^demoModal[./]/.test(n.key)).length })));
  expect(r.prims).not.toContain('Fallback');
  expect(r.prims).not.toContain('Ghost');
  expect(r.prims.length).toBeGreaterThan(20);
  return r;
}

test('gallery: every library component is in the program; each tab and the dialog reach the host, no Fallback or Ghost, no errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await open(page);
  await expect(page.locator('body')).toHaveAttribute('data-renderer', 'rive'); // the default is the Rive host, not a silent 2D fallback
  await expect(page.getByTestId('rive-stage')).toBeVisible();
  await expect(page.getByTestId('gallery-status')).toHaveText(`${M} of ${M} library components used by the gallery program (spec/openui-library.json) · errors: 0`);
  const g = await page.evaluate(() => window.galleryPage.then((p) => ({ missing: p.missing, used: p.used.length })));
  expect(g.missing).toEqual([]);
  expect(g.used).toBe(M);
  // Core draws the active tab only: one tab label (role 'tab', as the DOM mirror takes them) at a time, each scene checked on the host.
  const tabKeys = await page.evaluate(() => window.galleryPage.then((p) => p.scene().nodes.filter((n) => n.role === 'tab').map((t) => t.key)));
  expect(tabKeys).toHaveLength(6);
  for (const key of tabKeys) await drawn(page, key);
  // The dialog (Modal, Image, ImageBlock) exists in the scene only once opened.
  const dialog = await drawn(page, await page.evaluate(() => window.galleryPage.then((p) => p.scene().nodes.find((n) => n.role === 'button' && n.label === 'Open dialog')!.key)));
  expect(dialog.keys.some((k) => k.startsWith('demoModal/scrim'))).toBe(true);
  expect(dialog.modalImages).toBe(2); // the dialog's Image and ImageBlock (keys demoModal.1/…, demoModal.2/…); the Cards tab has its own
  expect(errors).toEqual([]);
});

test('gallery: a click on the second tab (through the DOM mirror) changes the scene', async ({ page }) => {
  await open(page);
  const before = await keys(page);
  const tab = page.getByTestId('dom-mirror').getByRole('tab').nth(1);
  await tab.focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => keys(page)).not.toBe(before);
});

test('gallery: ?renderer=2d is ready on the 2D renderer', async ({ page }) => {
  await open(page, '?renderer=2d');
  await expect(page.locator('body')).toHaveAttribute('data-renderer', '2d');
  await expect(page.locator('canvas#stage')).toBeVisible();
  await expect(page.getByTestId('rive-stage')).toBeHidden();
});

test('AC-22: the sandbox links to the gallery and to the report', async ({ page }) => {
  for (const [name, title] of [['Gallery', 'openui-rive gallery'], ['Conformance report', 'openui-rive conformance report']] as const) {
    await page.goto('/');
    await page.getByRole('link', { name }).click();
    await expect(page).toHaveTitle(title);
  }
});
