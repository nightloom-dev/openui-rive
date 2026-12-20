import { expect, test, type Page } from '@playwright/test';
import type { Scene } from '../src/contracts';

// AC-18 / AC-17 host input details on a real DOM: the text field's font size and Tab scope, the mirror's page scroll memory.

declare global { interface Window { hm: { setScene(s: Scene): void }; hbox: HTMLElement } }

const MIRROR = '/src/modules/web/mirror/index.ts';
const TEXT = '/src/modules/web/input/text.ts';

async function tall(page: Page) {
  await page.goto('/');
  await page.evaluate(async (url) => {
    const { createMirror } = await import(/* @vite-ignore */ url);
    document.body.replaceChildren(); // the sandbox's own page logic stays out of the way
    const spacer = document.createElement('div');
    spacer.style.height = '4000px';
    window.hbox = document.createElement('div');
    window.hbox.style.cssText = 'position:absolute;top:100px;left:0;width:300px;height:200px;overflow:clip';
    document.body.append(spacer, window.hbox);
    window.hm = createMirror(window.hbox, { dispatch() {}, focusedKey: () => null });
    window.hm.setScene({ width: 300, height: 200, nodes: [{ key: 'a', primitive: 'Button', role: 'button', rect: { x: 0, y: 0, w: 100, h: 20 }, z: 0, props: { label: 'a' } }] });
  }, MIRROR);
}
const tab = (page: Page) => page.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true })));

test('the hidden text field is at least 16px, so iOS does not zoom into it', async ({ page }) => {
  await page.goto('/');
  const size = await page.evaluate(async (url) => {
    const { createTextField } = await import(/* @vite-ignore */ url);
    createTextField(document, () => {}, () => null).sync({ key: 'k', primitive: 'Input', role: 'input', rect: { x: 0, y: 0, w: 50, h: 20 }, z: 0, props: { text: '' } }, null);
    return parseFloat(getComputedStyle(document.querySelector('[data-testid="host-text-input"]')!).fontSize);
  }, TEXT);
  expect(size).toBeGreaterThanOrEqual(16);
  // Nothing of the browser's own over the canvas: no autofill list, no form history, no spell check.
  await expect(page.getByTestId('host-text-input')).toHaveAttribute('autocomplete', 'off');
  await expect(page.getByTestId('host-text-input')).toHaveAttribute('spellcheck', 'false');
});

test('Tab from the text field goes to the mirror element of its own host, not another host with the same key', async ({ page }) => {
  await page.goto('/');
  const hit = await page.evaluate(async (url) => {
    const { createTextField } = await import(/* @vite-ignore */ url);
    const mk = (id: string) => {
      const d = document.createElement('div');
      d.id = id;
      const b = document.createElement('button');
      b.dataset.key = 'k';
      d.append(b);
      document.body.append(d);
      return d;
    };
    const one = mk('one'), two = mk('two'); // `one` comes first in the document
    const f = createTextField(document, () => {}, () => 'k', two);
    f.sync({ key: 'k', primitive: 'Input', role: 'input', rect: { x: 0, y: 0, w: 50, h: 20 }, z: 0, props: { text: '' } }, null);
    document.querySelector<HTMLElement>('[data-testid="host-text-input"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    return document.activeElement === two.firstElementChild && document.activeElement !== one.firstElementChild;
  }, TEXT);
  expect(hit).toBe(true);
});

test('focus put on the mirror element of the bound Input comes back to the text field; the Tab pass and other nodes are left alone', async ({ page }) => {
  await page.goto('/');
  const out = await page.evaluate(async (url) => {
    const { createTextField } = await import(/* @vite-ignore */ url);
    const box = document.createElement('div');
    const mk = (key: string) => { const d = document.createElement('div'); d.tabIndex = 0; d.dataset.key = key; box.append(d); return d; };
    const mirror = mk('k'), other = mk('o');
    document.body.append(box);
    const events: unknown[] = [];
    let removed = 0; // focusin listeners taken off the scope
    const remove = box.removeEventListener.bind(box);
    box.removeEventListener = (type: string, ...rest: [EventListenerOrEventListenerObject]) => { if (type === 'focusin') removed++; remove(type, ...rest); };
    const f = createTextField(document, (e: unknown) => events.push(e), () => 'k', box);
    f.sync({ key: 'k', primitive: 'Input', role: 'input', rect: { x: 0, y: 0, w: 50, h: 20 }, z: 0, props: { text: '' } }, null);
    const el = document.querySelector<HTMLInputElement>('[data-testid="host-text-input"]')!;
    const at = () => (document.activeElement === el ? 'field' : document.activeElement === mirror ? 'mirror' : document.activeElement === other ? 'other' : 'elsewhere');
    mirror.focus(); // assistive tech or a script
    const back = at();
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true })); // the field hands focus over; the browser's Tab goes on from there
    const pass = at();
    el.focus();
    const quiet = events.splice(0); // the same node all along: Core hears nothing
    other.focus(); // another node: the field reports the blur and stays away
    const away = at();
    f.destroy();
    return { back, pass, quiet, away, removed, events };
  }, TEXT);
  expect(out).toEqual({ back: 'field', pass: 'mirror', quiet: [], away: 'other', removed: 1, events: [{ type: 'blur', key: 'k' }] });
});

test('two text fields bound to the same key in one scope (two hosts, no mirror scope) do not take focus from each other', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  const at = await page.evaluate(async (url) => {
    const { createTextField } = await import(/* @vite-ignore */ url);
    const node = { key: 'k', primitive: 'Input', role: 'input', rect: { x: 0, y: 0, w: 50, h: 20 }, z: 0, props: { text: '' } };
    createTextField(document, () => {}, () => 'k').sync(node, null);
    createTextField(document, () => {}, () => 'k').sync(node, null);
    const fields = [...document.querySelectorAll('[data-testid="host-text-input"]')];
    return [fields.length, fields.indexOf(document.activeElement!)];
  }, TEXT);
  expect(at).toEqual([2, 1]); // the second field keeps the focus it took
  expect(errors).toEqual([]);
});

test('Enter in the text field sends submit with its key; Shift+Enter, a held Enter and the Enter of an IME composition do not', async ({ page }) => {
  await page.goto('/');
  const sent = await page.evaluate(async (url) => {
    const { createTextField } = await import(/* @vite-ignore */ url);
    const events: { type: string; key: string }[] = [];
    createTextField(document, (e: { type: string; key: string }) => events.push(e), () => 'k')
      .sync({ key: 'k', primitive: 'Input', role: 'input', rect: { x: 0, y: 0, w: 50, h: 20 }, z: 0, props: { text: '' } }, null);
    const el = document.querySelector<HTMLElement>('[data-testid="host-text-input"]')!;
    const enter = (init: KeyboardEventInit = {}) => { el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, ...init })); return events.splice(0); };
    const plain = enter();
    const silent = [enter({ shiftKey: true }), enter({ repeat: true }), enter({ isComposing: true }), enter({ keyCode: 229 })];
    el.dispatchEvent(new CompositionEvent('compositionstart'));
    silent.push(enter()); // a browser that does not flag the keydown: the field's own composition state holds it
    el.dispatchEvent(new CompositionEvent('compositionend'));
    return { plain, silent, after: enter(), chords: [enter({ ctrlKey: true }), enter({ metaKey: true })] };
  }, TEXT);
  const submit = [{ type: 'submit', key: 'k' }];
  expect(sent).toEqual({ plain: submit, silent: [[], [], [], [], []], after: submit, chords: [submit, submit] });
});

test('page scroll memory: a Tab keeps the page still while the canvas is in view; a later focus does not restore it', async ({ page }) => {
  await tall(page);
  await page.evaluate(() => window.scrollTo({ top: 50, behavior: 'instant' }));
  await tab(page);
  await page.evaluate(() => { window.scrollTo({ top: 80, behavior: 'instant' }); document.querySelector<HTMLElement>('[data-key="a"]')!.focus({ preventScroll: true }); });
  expect(await page.evaluate(() => window.scrollY)).toBe(50); // restored
  await page.evaluate(() => { (document.activeElement as HTMLElement).blur(); window.scrollTo({ top: 50, behavior: 'instant' }); });
  await tab(page);
  await page.waitForTimeout(250); // no mirror focus followed: the memory is stale
  await page.evaluate(() => { window.scrollTo({ top: 80, behavior: 'instant' }); document.querySelector<HTMLElement>('[data-key="a"]')!.focus({ preventScroll: true }); });
  expect(await page.evaluate(() => window.scrollY)).toBe(80);
});

test('Tab with the canvas wholly out of the window: the page is not held, the canvas is brought into view', async ({ page }) => {
  await tall(page);
  await page.evaluate(() => window.scrollTo({ top: 2000, behavior: 'instant' }));
  await tab(page);
  await page.evaluate(() => document.querySelector<HTMLElement>('[data-key="a"]')!.focus({ preventScroll: true }));
  const inView = await page.evaluate(() => { const r = window.hbox.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; });
  expect(inView).toBe(true);
});

// A real Tab (Chrome scrolls the focused element into view before `focus` fires), canvas wholly below the window.
const bounds = (page: Page) => page.evaluate(() => { const r = window.hbox.getBoundingClientRect(); return { inView: r.bottom > 0 && r.top < innerHeight, y: scrollY }; });

test('a real Tab from a Button with the canvas wholly out of the window brings the canvas into view', async ({ page }) => {
  await tall(page);
  await page.evaluate(() => window.scrollTo({ top: 2000, behavior: 'instant' }));
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.activeElement?.getAttribute('data-key'))).toBe('a');
  expect((await bounds(page)).inView).toBe(true);
});

test('a real Tab from an Input text field with the canvas wholly out of the window brings the canvas into view', async ({ page }) => {
  await tall(page);
  await page.evaluate(async (url) => {
    const { createTextField } = await import(/* @vite-ignore */ url);
    const f = createTextField(document, () => {}, () => null);
    f.sync({ key: 'a', primitive: 'Input', role: 'input', rect: { x: 0, y: 0, w: 100, h: 20 }, z: 0, props: { text: '' } }, null);
    document.querySelector<HTMLElement>('[data-testid="host-text-input"]')!.focus({ preventScroll: true });
    window.scrollTo({ top: 2000, behavior: 'instant' });
  }, TEXT);
  await page.keyboard.press('Tab');
  expect((await bounds(page)).inView).toBe(true);
});

test('a real Tab with the canvas partly in the window leaves the page where it is', async ({ page }) => {
  await tall(page);
  await page.evaluate(() => window.scrollTo({ top: 50, behavior: 'instant' }));
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.activeElement?.getAttribute('data-key'))).toBe('a');
  expect((await bounds(page)).y).toBe(50);
});
