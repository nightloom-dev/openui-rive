import { expect, test, type Page } from '@playwright/test';
import type { Rect } from '../src/contracts';
import { frameAt, onScreen, playOnRive } from './sandbox';

// AC-14: files dropped on the sandbox (/, playground/main.ts). Not a .riv, or bytes the runtime cannot read: a toast
// says so and the current kit stays. A .riv with only `Button` (the kitgen Button kit): buttons come from it, the rest
// from Editorial. A .riv with foreign artboards only: they are skipped, everything is drawn from Editorial.

type W = Window & { kit0?: unknown };

/** Drop `files` on the page as a real DragEvent with a DataTransfer; wait for the swap it starts, if any. */
const drop = (page: Page, files: { name: string; url?: string; text?: string }[]) =>
  page.evaluate(async (files) => {
    const dt = new DataTransfer();
    for (const f of files) dt.items.add(new File([f.url ? await (await fetch(f.url)).arrayBuffer() : f.text!], f.name));
    document.body.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    await (await window.sandbox).swapped();
  }, files);

/** Pixels of the Rive canvas inside `r` (viewport CSS px) within 8 of `rgb` on each channel, drawn and read in one task. */
const colorIn = (page: Page, r: Rect, rgb: [number, number, number]) =>
  page.evaluate(async ([r, rgb]) => {
    const s = await window.sandbox;
    const c = document.querySelector<HTMLCanvasElement>('[data-testid="rive-stage"]')!;
    const gl = c.getContext('webgl2')!;
    s.host()!.frame(0);
    const b = c.getBoundingClientRect();
    const [x, y, w, h] = [r.x - b.left, r.y - b.top, r.w, r.h].map(Math.round) as [number, number, number, number];
    const px = new Uint8Array(w * h * 4);
    gl.readPixels(x, c.height - y - h, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let n = 0;
    for (let i = 0; i < px.length; i += 4) if (rgb.every((v, k) => Math.abs(px[i + k]! - v) <= 8)) n++;
    return n;
  }, [r, rgb] as const);

const kitState = (page: Page) => page.evaluate(() => window.sandbox.then((s) => ({
  same: s.kit === (window as W).kit0,
  theme: document.querySelector<HTMLSelectElement>('[data-testid="theme-select"]')!.value,
  button: s.kit!.resolve('Button')?.source,
  text: s.kit!.resolve('Text')?.source,
  instances: s.host()!.stats().instances,
  nodes: s.core()!.layout(720).nodes.length,
})));

test('AC-14: a .txt and a broken .riv only toast; a Button-only .riv draws the buttons, Editorial the rest', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  // The runtime logs these itself: bytes that are not a .riv, a kit without the Tokens view model (rating.riv).
  const RUNTIME = ['Bad header', 'Could not find View Model named Tokens.'];
  page.on('console', (m) => m.type() === 'error' && !RUNTIME.includes(m.text()) && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await playOnRive(page, 'form');
  await expect(page.getByTestId('source')).toHaveAttribute('data-ended', '1');
  await page.evaluate(() => window.sandbox.then((s) => { (window as W).kit0 = s.kit; }));
  const toast = page.getByTestId('toast');

  await drop(page, [{ name: 'notes.txt', text: 'not a kit' }]);
  await expect(toast).toBeVisible();
  await expect(toast).toHaveAttribute('data-kind', 'error');
  await expect(toast).toContainText('notes.txt');
  expect(await kitState(page)).toMatchObject({ same: true, theme: 'editorial' });

  await drop(page, [{ name: 'broken.riv', text: 'RIVE but not really' }]);
  await expect(toast).toHaveAttribute('data-kind', 'error');
  await expect(toast).toContainText('broken.riv: not loaded (not a .riv file); editorial stays');
  expect(await kitState(page)).toMatchObject({ same: true, theme: 'editorial' });

  // Before: Editorial everywhere. The kitgen Button kit fills its button with #3b6cf6 (kits/kitgen/button.ts).
  const send = (await onScreen(page, 'button', 'Send')).rect;
  const label = await page.evaluate(() => window.sandbox.then((s) => {
    const n = s.core()!.layout(720).nodes.find((x) => x.primitive === 'Text' && x.props.text === 'Name')!;
    const b = document.querySelector('[data-testid="rive-stage"]')!.getBoundingClientRect();
    return { x: b.left + n.rect.x, y: b.top + n.rect.y, w: n.rect.w, h: n.rect.h };
  }));
  const BLUE: [number, number, number] = [0x3b, 0x6c, 0xf6];
  const labelBefore = await frameAt(page, label, true);
  expect(await colorIn(page, send, BLUE)).toBe(0);

  await drop(page, [{ name: 'button.riv', url: '/playground/probe/gen/button.riv' }]);
  await expect(toast).toHaveAttribute('data-kind', 'ok');
  await expect(toast).toContainText('button.riv: 1/21 KIT.md artboards');
  await expect(toast).toContainText('from editorial: Surface, Text,');
  const kit = await kitState(page);
  expect(kit).toMatchObject({ same: false, theme: 'button.riv', button: 'active', text: 'base' });
  expect(kit.instances).toBe(kit.nodes);
  await expect.poll(() => colorIn(page, send, BLUE), { timeout: 60_000 }).toBeGreaterThan((send.w * send.h) / 3);
  expect(await frameAt(page, label, true)).toBe(labelBefore); // the label: still Editorial's

  await drop(page, [{ name: 'rating.riv', url: '/playground/probe/assets/rating.riv' }]);
  await expect(toast).toHaveAttribute('data-kind', 'ok');
  await expect(toast).toContainText('rating.riv: 0/21 KIT.md artboards');
  await expect(toast).toContainText('skipped: ');
  const foreign = await kitState(page);
  expect(foreign).toMatchObject({ theme: 'rating.riv', button: 'base', text: 'base' });
  expect(foreign.instances).toBe(foreign.nodes);
  await expect.poll(() => colorIn(page, send, BLUE), { timeout: 60_000 }).toBe(0);
  expect(errors).toEqual([]);
});
