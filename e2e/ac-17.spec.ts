import { expect, test, type Page } from '@playwright/test';
import { center, frameAt, onScreen, openSettings, playOnRive } from './sandbox';

// AC-17 on the Rive host in the sandbox: a click in an Input on the canvas binds the host's hidden <input> to it; the
// browser edits and every change of value or caret reaches Core as HostEvent.input, which the scene carries to the VM.

const field = async (page: Page) => {
  await playOnRive(page, 'form');
  await expect(page.getByTestId('source')).toHaveAttribute('data-ended', '1');
  return onScreen(page, 'input');
};

test('AC-17: click in an Input on the canvas — the hidden <input> takes focus at its rect; typing, paste and arrows reach Core', async ({ page }) => {
  const dialogs: string[] = [];
  page.on('dialog', (d) => { dialogs.push(d.message()); void d.dismiss(); });
  const { key, rect } = await field(page);
  await page.mouse.click(...center(rect));
  const input = page.getByTestId('host-text-input');
  await expect(input).toBeFocused();
  const box = (await input.boundingBox())!;
  for (const [a, b] of [[box.x, rect.x], [box.y, rect.y], [box.width, rect.w], [box.height, rect.h]]) expect(a).toBeCloseTo(b!, 0);

  const dom = () => input.evaluate((i: HTMLInputElement) => ({ text: i.value, caret: i.selectionStart }));
  const core = () => page.evaluate((k) => window.sandbox.then((s) => {
    const n = s.core()!.layout(720).nodes.find((x) => x.key === k)!;
    return { text: n.props.text, caret: n.props.caret };
  }), key);
  const same = async (want: { text: string; caret: number }) => {
    expect(await dom()).toEqual(want);
    await expect.poll(core).toEqual(want);
  };
  await page.keyboard.type('Ada');
  await same({ text: 'Ada', caret: 3 });
  await page.keyboard.insertText(' Lovelace'); // as a paste or an IME commit: one input event, no key events
  await same({ text: 'Ada Lovelace', caret: 12 });
  for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowLeft'); // caret only: selectionchange
  await same({ text: 'Ada Lovelace', caret: 3 });
  await page.keyboard.type('!');
  await same({ text: 'Ada! Lovelace', caret: 4 });
  await page.keyboard.press('Home');
  await same({ text: 'Ada! Lovelace', caret: 0 });

  // A press elsewhere on the canvas ends the edit; the text stays in Core.
  await page.mouse.click(rect.x + 4, rect.y - 8); // the field label: not interactive
  await expect(input).not.toBeFocused();
  expect(await page.evaluate(() => window.sandbox.then((s) => s.core()!.focusedKey()))).toBe(null);
  await same({ text: 'Ada! Lovelace', caret: 0 });
  expect(dialogs).toEqual([]);
});

test('AC-17: text Core changes on its own reaches the bound field; typing goes on from there', async ({ page }) => {
  const { key, rect } = await field(page);
  await page.mouse.click(...center(rect));
  const input = page.getByTestId('host-text-input');
  await expect(input).toBeFocused();
  await page.keyboard.type('Ada');
  await expect.poll(() => page.evaluate((k) => window.sandbox.then((s) => s.core()!.layout(720).nodes.find((x) => x.key === k)!.props.text), key)).toBe('Ada');
  // Not from the field (a reset, a patch): the field takes Core's text and caret.
  await page.evaluate((k) => window.sandbox.then((s) => s.core()!.dispatch({ type: 'input', key: k, value: 'Grace', caret: 2 })), key);
  await expect(input).toHaveValue('Grace');
  expect(await input.evaluate((i: HTMLInputElement) => i.selectionStart)).toBe(2);
  await page.keyboard.type('!');
  await expect(input).toHaveValue('Gr!ace');
  await expect(input).toBeFocused();
});

test('AC-17: a composition (IME) is not overwritten by Core mid-way; after the commit the field and Core agree', async ({ page }) => {
  const { key, rect } = await field(page);
  await page.mouse.click(...center(rect));
  const input = page.getByTestId('host-text-input');
  await expect(input).toBeFocused();
  await page.keyboard.type('Ada');
  const ime = await page.context().newCDPSession(page);
  await ime.send('Input.imeSetComposition', { text: 'ラ', selectionStart: 1, selectionEnd: 1 });
  await expect(input).toHaveValue('Adaラ');
  await page.evaluate((k) => window.sandbox.then((s) => s.core()!.dispatch({ type: 'input', key: k, value: 'Grace', caret: 5 })), key);
  await expect(page.getByTestId('dom-mirror').getByRole('textbox')).toHaveText('Grace'); // the scene went to the host
  await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))); // and its frame ran
  await expect(input).toHaveValue('Adaラ');
  await ime.send('Input.insertText', { text: 'ラ' }); // commit
  const both = () => Promise.all([input.inputValue(), page.evaluate((k) => window.sandbox.then((s) => s.core()!.layout(720).nodes.find((x) => x.key === k)!.props.text), key)]);
  await expect.poll(async () => { const [dom, core] = await both(); return dom === core; }).toBe(true);
});

test('AC-17: scenes lagging behind typing (here by 100 ms) do not undo it', async ({ page }) => {
  const { key, rect } = await field(page);
  await page.evaluate(() => window.sandbox.then((s) => {
    const host = s.host()!;
    const setScene = host.setScene;
    host.setScene = (scene) => { setTimeout(() => setScene(scene), 100); };
  }));
  await page.mouse.click(...center(rect));
  const input = page.getByTestId('host-text-input');
  await expect(input).toBeFocused();
  await page.keyboard.type('Lovelace', { delay: 30 }); // scenes come back mid-typing, each a few keys behind
  await page.waitForTimeout(300);
  await expect(input).toHaveValue('Lovelace');
  expect(await page.evaluate((k) => window.sandbox.then((s) => s.core()!.layout(720).nodes.find((x) => x.key === k)!.props.text), key)).toBe('Lovelace');
});

test('AC-17: focus leaving the field for the page blurs the Input in Core and hides the field until the next click', async ({ page }) => {
  const { rect } = await field(page);
  await page.mouse.click(...center(rect));
  const input = page.getByTestId('host-text-input');
  await expect(input).toBeFocused();
  await openSettings(page);
  await page.getByTestId('speed-select').focus();
  await expect.poll(() => page.evaluate(() => window.sandbox.then((s) => s.core()!.focusedKey()))).toBe(null);
  await expect(input).toBeHidden();
  await openSettings(page, false); // the Dev popover opens over the canvas
  const [cx, cy] = center(rect);
  const diag = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x!, y!) as HTMLElement | null; const st = document.querySelector('[data-testid="rive-stage"]')!.getBoundingClientRect(); return JSON.stringify({ at: e && [e.tagName, e.className, e.dataset.testid], sy: scrollY, st: [st.x, st.y, st.width, st.height], x, y, vh: innerHeight, dock: document.querySelector<HTMLElement>('.dock')!.offsetHeight, ot: (document.querySelector('[data-testid="rive-stage"]') as HTMLElement).offsetTop, sh: document.documentElement.scrollHeight, r: ['.main', '.col', '.canvas', '.dk1', '.dk2', '.shelf', '.sheet'].map((q) => { const b = document.querySelector(q)?.getBoundingClientRect(); return b && [q, Math.round(b.y), Math.round(b.height)]; }) }); }, [cx, cy]);
  await page.mouse.click(...center(rect)); // and back
  await page.waitForTimeout(1000); expect(await input.evaluate((e) => document.activeElement === e), diag).toBe(true);
  await expect(input).toBeFocused();
  await expect(input).toBeVisible();
});

test('AC-17: focus put on the Input\'s own mirror element (assistive tech, a script) comes back to the field; typing goes on', async ({ page }) => {
  const { key, rect } = await field(page);
  await page.mouse.click(...center(rect));
  const input = page.getByTestId('host-text-input');
  await expect(input).toBeFocused();
  await page.keyboard.type('Ad');
  const role = await page.evaluate((k) => {
    const el = [...document.querySelectorAll<HTMLElement>(`[data-key="${CSS.escape(k)}"]`)].find((x) => x.dataset.testid !== 'host-text-input')!;
    el.focus();
    return el.getAttribute('role');
  }, key);
  expect(role).toBe('textbox');
  await expect(input).toBeFocused();
  await page.keyboard.type('a');
  await expect.poll(() => page.evaluate((k) => window.sandbox.then((s) => s.core()!.layout(720).nodes.find((x) => x.key === k)!.props.text), key)).toBe('Ada');
  expect(await page.evaluate(() => window.sandbox.then((s) => s.core()!.focusedKey()))).toBe(key);
});

// The whole path of a caret: DOM selection, Core's `caret` index, the host's `caretX`, the kit's frame.
test('AC-17: the Input artboard draws the VM text and caret the DOM has', async ({ page }) => {
  const { rect } = await field(page);
  await page.mouse.click(...center(rect));
  const slow = { timeout: 60_000 };
  const empty = await frameAt(page, rect, true);
  await page.keyboard.type('Ada');
  await expect.poll(() => frameAt(page, rect), slow).not.toBe(empty);
  const typed = await frameAt(page, rect, true);
  await page.keyboard.press('ArrowLeft'); // same text, the caret moves
  await expect.poll(() => frameAt(page, rect), slow).not.toBe(typed);
});

// Decision openui_rive-771: the host sends `submit` with the Input's key; Core finds the form and runs its action.
test('AC-17: Enter in a form field sends the form', async ({ page }) => {
  const actions: unknown[] = [];
  page.on('console', async (m) => {
    if (m.text().startsWith('host action')) actions.push(await m.args()[1]!.jsonValue());
  });
  const { rect } = await field(page);
  await page.mouse.click(...center(rect));
  await page.keyboard.type('Ada');
  await page.keyboard.press('Enter');
  await expect.poll(() => actions).toEqual([expect.objectContaining({ action: 'ToAssistant', args: ['send', undefined] })]);
});
