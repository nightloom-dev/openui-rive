import { expect, test, type Page } from '@playwright/test';
import type { HostEvent, Scene, SceneNode } from '../src/contracts';

// AC-18, mirror details on a real DOM: keys, focus, labels (no happy-dom/jsdom in the repo), and the host scroll offset.

declare global {
  interface Window { m: { setScene(s: Scene): void; setScroll(y: number): void; syncFocus(): void }; sent: HostEvent[]; focused: string | null; scene(nodes: SceneNode[]): Scene }
}

const IMPORT = '/src/modules/web/index.ts';

/** A mirror in a bare div on the sandbox page; `window.sent` collects what it dispatches, `window.focused` is Core's focus. */
async function bare(page: Page) {
  await page.goto('/');
  await page.evaluate(async (url) => {
    const { createMirror } = await import(/* @vite-ignore */ url);
    const box = document.createElement('div');
    document.body.append(box);
    window.sent = [];
    window.focused = null;
    window.m = createMirror(box, { dispatch: (e: HostEvent) => window.sent.push(e), focusedKey: () => window.focused });
    window.scene = (nodes) => ({ width: 300, height: 600, nodes });
  }, IMPORT);
}
const sent = (page: Page) => page.evaluate(() => window.sent.filter((e) => e.type !== 'focus' && e.type !== 'blur'));
const el = (page: Page, key: string) => page.locator(`[data-key="${key}"]`);
const node = (key: string, role: SceneNode['role'], y: number, props: SceneNode['props'] = {}, label?: string): SceneNode =>
  ({ key, primitive: role === 'slider' ? 'Slider' : role === 'select' ? 'Select' : 'Button', role, rect: { x: 0, y, w: 100, h: 20 }, z: 0, props: { label: key, ...props }, ...(label ? { label } : {}) });

test('slider: arrows step 0.05, clamp to 0..1, no float noise', async ({ page }) => {
  await bare(page);
  await page.evaluate((n) => window.m.setScene(window.scene([n])), node('s', 'slider', 0, { value: 0.35 }));
  await el(page, 's').focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowLeft');
  expect(await sent(page)).toEqual([{ type: 'change', key: 's', value: 0.4 }, { type: 'change', key: 's', value: 0.3 }]);
  await page.evaluate((n) => { window.sent.length = 0; window.m.setScene(window.scene([n])); }, node('s', 'slider', 0, { value: 0.98 }));
  await page.keyboard.press('ArrowDown');
  await page.evaluate((n) => { window.sent.length = 0; window.m.setScene(window.scene([n])); }, node('s', 'slider', 0, { value: 0.02 }));
  await page.keyboard.press('ArrowUp');
  expect(await sent(page)).toEqual([{ type: 'change', key: 's', value: 0 }]);
  await expect(el(page, 's')).toBeFocused(); // a slider keeps focus
});

test('arrows move focus in a circle and skip disabled', async ({ page }) => {
  await bare(page);
  await page.evaluate((ns) => window.m.setScene(window.scene(ns)), [node('a', 'button', 0), node('b', 'button', 30, { disabled: true }), node('c', 'button', 60)]);
  await el(page, 'a').focus();
  await page.keyboard.press('ArrowDown');
  await expect(el(page, 'c')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(el(page, 'a')).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(el(page, 'c')).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(el(page, 'a')).toBeFocused();
});

test('combobox: Down, Up and Alt+Down open the list (click), focus stays', async ({ page }) => {
  await bare(page);
  await page.evaluate((ns) => window.m.setScene(window.scene(ns)), [node('sel', 'select', 0), node('b', 'button', 30)]);
  await el(page, 'sel').focus();
  for (const k of ['ArrowDown', 'ArrowUp', 'Alt+ArrowDown']) await page.keyboard.press(k);
  expect(await sent(page)).toEqual(Array(3).fill({ type: 'click', key: 'sel' }));
  await expect(el(page, 'sel')).toBeFocused();
});

test('syncFocus follows Core, but never steals focus from outside the mirror', async ({ page }) => {
  await bare(page);
  const ns = [node('a', 'button', 0), node('b', 'button', 30)];
  await page.evaluate(() => { const i = document.createElement('input'); i.id = 'out'; document.body.append(i); i.focus(); });
  await page.evaluate((ns) => { window.focused = 'b'; window.m.setScene(window.scene(ns)); }, ns);
  await expect(page.locator('#out')).toBeFocused();
  await page.locator('#out').blur();
  await page.evaluate(() => window.m.syncFocus());
  await expect(el(page, 'b')).toBeFocused();
  await page.evaluate(() => { window.focused = 'a'; window.m.syncFocus(); }); // from inside the mirror: moves
  await expect(el(page, 'a')).toBeFocused();
});

test('a label-only change reaches aria-label; the element is kept', async ({ page }) => {
  await bare(page);
  await page.evaluate((n) => window.m.setScene(window.scene([n])), node('a', 'button', 0, {}, 'Old'));
  const h = await el(page, 'a').elementHandle();
  await expect(el(page, 'a')).toHaveAttribute('aria-label', 'Old');
  await page.evaluate((n) => window.m.setScene(window.scene([n])), node('a', 'button', 0, {}, 'New'));
  await expect(el(page, 'a')).toHaveAttribute('aria-label', 'New');
  expect(await h!.evaluate((e, b) => e === b, await el(page, 'a').elementHandle())).toBe(true);
});

test('mirror follows host scroll: elements stay on their drawn nodes', async ({ page }) => {
  await page.goto('/playground/host/index.html?height=200');
  await page.waitForFunction(() => 'hostPage' in window); // модуль страницы мог ещё не выполниться (или Vite перезагрузил её): иначе window.hostPage — undefined
  await page.evaluate(() => window.hostPage);
  await page.evaluate(async (url) => {
    const { host, canvas } = await window.hostPage;
    const { createMirror } = await import(/* @vite-ignore */ url);
    const box = document.createElement('div');
    box.dataset.testid = 'box';
    box.style.cssText = 'position:absolute;overflow:visible';
    const b = canvas.getBoundingClientRect();
    Object.assign(box.style, { left: `${b.left + scrollX}px`, top: `${b.top + scrollY}px` });
    document.body.append(box);
    const m = createMirror(box, { dispatch() {}, focusedKey: () => null });
    const scene: Scene = {
      width: 200, height: 1000,
      nodes: Array.from({ length: 20 }, (_, i) => ({ key: `n${i}`, primitive: 'Button' as const, role: 'button' as const, rect: { x: 0, y: i * 50, w: 200, h: 40 }, z: 0, props: { label: `n${i}` } })),
    };
    host.setScene(scene);
    m.setScene(scene);
    host.frame(1 / 60);
    const tick = () => { m.setScroll(host.stats().scrollY); requestAnimationFrame(tick); };
    tick();
  }, IMPORT);
  const box = async () => (await page.getByTestId('box').boundingBox())!;
  const top = (await box()).y;
  await page.mouse.move(100, 100);
  await page.mouse.wheel(0, 325);
  await expect.poll(() => page.evaluate(() => window.hostPage.then((p) => p.host.stats().scrollY))).toBe(325);
  // n7 is drawn at scene y 350 - 325 = 25 below the canvas top
  await expect.poll(async () => (await el(page, 'n7').boundingBox())!.y - top).toBe(25);
  expect((await el(page, 'n0').boundingBox())!.y - top).toBe(-325);
});
