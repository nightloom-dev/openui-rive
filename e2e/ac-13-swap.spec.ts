import { expect, test, type Page } from '@playwright/test';
import { center, frameAt, inView, onScreen, playOnRive, pickReplay, pickKit } from './sandbox';

// AC-13 hot-swap in the sandbox (/, playground/main.ts, host.setKit): a kit dropped mid-stream, then the theme select
// through all four kits (kits/editorial, arcade, blueprint, hud). Core, the DOM mirror and the hidden <input> are not
// touched: $state, text and caret, slider, tab, Core focus and document.activeElement stay; the host re-creates every
// node from the new kit, and the frame changes. The `settings` replay stands in for Q4: Q4 has no Input and no Tabs.
// Time (R-18): 300 nodes, the whole swap to two frames later (`data-swap-ms`) under 450 ms headless (software GL), under
// 150 ms under BENCH (headed, GPU; also `npm run bench -- --swap`). The canvas is the viewport, the host scrolls the
// scene inside it: a frame does not grow with the scene.

type W = Window & { ae?: Element | null };

/** Everything a swap must leave alone, plus the host's instance count. */
const snap = (page: Page) => page.evaluate(() => window.sandbox.then((s) => {
  const core = s.core()!;
  const nodes = core.layout(720).nodes;
  const ae = document.activeElement as HTMLInputElement;
  return {
    state: core.state(), focused: core.focusedKey(), keys: nodes.map((n) => n.key),
    tab: nodes.find((n) => n.primitive === 'Tab' && n.props.active === true)?.key,
    active: { key: ae.dataset.key, value: ae.value, caret: ae.selectionStart, same: ae === (window as W).ae },
    ended: !!document.querySelector<HTMLElement>('[data-testid="source"]')!.dataset.ended,
    // the scene the host has (Core may be a chunk ahead of it mid-stream)
    drawn: Number(document.querySelector('[data-testid="node-count"]')!.textContent), instances: s.host()!.stats().instances,
  };
}));

/** The settled frame inside the canvas rect of the Text node saying `text`. */
const textFrame = async (page: Page, text: string) => frameAt(page, (await inView(page, { primitive: 'Text', text })).rect, true);

const timing = async (page: Page) => {
  const o = page.getByTestId('overlay');
  return { ms: Number(await o.getAttribute('data-swap-ms')), cpuMs: Number(await o.getAttribute('data-swap-cpu-ms')) };
};

// The page colour behind each theme (the sandbox's table): bare Text, Divider and Dot ink must stay visible on it.
const PAGE: Record<string, string> = { editorial: 'rgb(255, 255, 255)', arcade: 'rgb(0, 0, 0)', blueprint: 'rgb(11, 47, 85)', hardware: 'rgb(14, 15, 16)', hud: 'rgb(10, 42, 51)' }; // BG in playground/main.ts

/** Swap by `how`; check that nothing but the kit changed. Returns the state after and the swap times. */
async function swapKeeps(page: Page, how: () => Promise<unknown>, name: string) {
  await page.evaluate(() => { (window as W).ae = document.activeElement; });
  const before = await snap(page);
  const title = await textFrame(page, 'Settings');
  await how();
  await page.evaluate(() => window.sandbox.then((s) => s.swapped()));
  await expect(page.getByTestId('toast')).toHaveAttribute('data-kind', 'ok');
  await expect(page.getByTestId('toast')).toContainText(`${name}: 21/21 KIT.md artboards`);
  await expect(page.getByTestId('rive-stage')).toHaveCSS('background-color', PAGE[name.replace('.riv', '')]!); // a dropped arcade.riv too
  const after = await snap(page);
  expect(after.state).toEqual(before.state);
  expect(after.focused).toBe(before.focused);
  expect(after.tab).toBe(before.tab);
  expect(after.active).toEqual({ ...before.active, same: true });
  if (before.ended) expect(after.keys).toEqual(before.keys);
  else expect(after.keys).toEqual(expect.arrayContaining(before.keys.filter((k) => !k.endsWith('~ghost'))));
  expect(after.instances).toBe(after.drawn); // every node re-created from the new kit
  expect(await textFrame(page, 'Settings')).not.toBe(title); // the frame really changes
  const t = await timing(page);
  test.info().annotations.push({ type: `swap to ${name}`, description: `${t.cpuMs.toFixed(1)} ms cpu, ${t.ms.toFixed(1)} ms to two frames` });
  return { before, after, ...t };
}

const dropKit = (page: Page, name: string) => page.evaluate(async (name) => {
  const dt = new DataTransfer();
  for (const f of [`${name}.riv`, `${name}.metrics.json`]) dt.items.add(new File([await (await fetch(`/kits/${f}`)).arrayBuffer()], f));
  document.body.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  document.querySelector<HTMLElement>('[data-testid="drop-as-kit"]')!.click(); // a .riv asks: kit or component
}, name);

test('AC-13: kit dropped mid-stream, then every theme — $state, text and caret, slider, tab, focus kept; the frame changes', async ({ page }) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await playOnRive(page, 'settings', 0.5);
  await expect(page.getByTestId('source')).toContainText('emailField =', { timeout: 60_000 }); // the name Input is whole
  const field = await onScreen(page, 'input');
  await page.mouse.click(...center(field.rect));
  const input = page.getByTestId('host-text-input');
  await expect(input).toBeFocused();
  await page.keyboard.type('Ada Lovelace');
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowLeft');
  await expect.poll(() => page.evaluate(() => window.sandbox.then((s) => s.core()!.state().$displayName))).toBe('Ada Lovelace');

  const mid = await swapKeeps(page, () => dropKit(page, 'arcade'), 'arcade.riv');
  expect(mid.before.ended).toBe(false); // the swap came mid-stream
  expect(mid.after.active).toMatchObject({ key: field.key, value: 'Ada Lovelace', caret: 8 });
  expect(mid.after.focused).toBe(field.key);
  await page.keyboard.type('!'); // the field is still bound: typing goes on at the caret
  await expect.poll(() => page.evaluate(() => window.sandbox.then((s) => s.core()!.state().$displayName))).toBe('Ada Love!lace');

  await expect(page.getByTestId('source')).toHaveAttribute('data-ended', '1', { timeout: 60_000 }); // the stream went on
  const tab = await onScreen(page, 'tab', 'Notifications');
  await frameAt(page, tab.rect, true); // the pointer hits rects as drawn: let the springs of the last layout settle
  await page.mouse.click(...center(tab.rect));
  await expect.poll(() => snap(page).then((s) => s.tab)).toBe(tab.key);
  await expect(page.getByTestId('dom-mirror').getByRole('slider')).toHaveCount(1); // the host has the tab's scene too
  const slider = await onScreen(page, 'slider');
  const { rect: r } = slider;
  await frameAt(page, r, true);
  await page.mouse.move(r.x + r.w * 0.5, r.y + r.h / 2);
  await page.mouse.down();
  await page.mouse.move(r.x + r.w * 0.8, r.y + r.h / 2, { steps: 3 });
  await page.mouse.up();
  await expect.poll(() => page.evaluate(() => window.sandbox.then((s) => (s.core()!.state().$volume as number[])[0]))).toBeGreaterThan(70);
  await expect.poll(() => page.evaluate(() => (document.activeElement as HTMLElement).dataset.key)).toBe(slider.key);

  for (const theme of ['blueprint', 'hud', 'editorial', 'arcade']) {
    const s = await swapKeeps(page, () => pickKit(page, theme), theme);
    expect(s.after.focused).toBe(slider.key);
    expect(s.after.state.$displayName).toBe('Ada Love!lace');
  }
  expect(errors).toEqual([]);
});

test('AC-13: 300 nodes swap through all four kits in time; instances keep their keys', async ({ page }) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/?debug');
  await page.evaluate(() => window.sandbox);
  await pickReplay(page, 'nodes-300');
  await page.getByTestId('play-button').click();
  await expect(page.getByTestId('source')).toHaveAttribute('data-ended', '1');
  const n = await page.evaluate(() => window.sandbox.then((s) => s.core()!.layout(720).nodes.length));
  expect(n).toBeGreaterThanOrEqual(300);
  await expect.poll(() => page.evaluate(() => window.sandbox.then((s) => s.host()!.stats().instances)), { timeout: 60_000 }).toBe(n);
  // The canvas is the viewport below the bar, not the scene: the wheel scrolls the scene inside it, the page stays.
  const box = (await page.getByTestId('rive-stage').boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  expect(box.height).toBeLessThan(1000);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 1000);
  await expect.poll(() => page.evaluate(() => window.sandbox.then((s) => s.host()!.stats().scrollY))).toBe(1000);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  const times = [];
  for (const theme of ['arcade', 'blueprint', 'hud', 'editorial']) {
    const created = await page.evaluate(() => window.sandbox.then((s) => s.host()!.stats().created));
    await pickKit(page, theme);
    await page.evaluate(() => window.sandbox.then((s) => s.swapped()));
    await expect(page.getByTestId('toast')).toHaveAttribute('data-kind', 'ok');
    const stats = await page.evaluate(() => window.sandbox.then((s) => s.host()!.stats()));
    expect(stats).toMatchObject({ instances: n, exiting: 0, created: created + n }); // each node once, from the new kit
    times.push(await timing(page));
  }
  await expect(page.getByTestId('overlay')).toContainText(/kit swap [\d.]+ ms \(cpu [\d.]+ ms\)/);
  test.info().annotations.push({ type: 'swap 300 nodes', description: JSON.stringify(times) });
  // The frames right after a swap draw only the first nodes to enter (stagger); a frame with every node in: logged.
  const full = await page.evaluate(() => window.sandbox.then(async (s) => {
    await new Promise((ok) => setTimeout(ok, 1000));
    const gl = document.querySelector<HTMLCanvasElement>('[data-testid="rive-stage"]')!.getContext('webgl2')!;
    const t = performance.now();
    s.host()!.frame(0);
    gl.finish();
    return { ms: performance.now() - t, drawn: s.host()!.stats().drawn };
  }));
  test.info().annotations.push({ type: 'full viewport frame', description: JSON.stringify(full) });
  const ms = times.map((t) => t.ms).sort((a, b) => a - b);
  if (process.env.BENCH) for (const t of times) expect(t.ms).toBeLessThan(150);
  else expect((ms[1]! + ms[2]!) / 2).toBeLessThan(450); // the median: one swap slowed by a loaded machine does not fail it
  expect(await page.evaluate(() => window.sandbox.then((s) => s.host()!.stats().scrollY))).toBe(1000); // a swap keeps the scroll
  expect(errors).toEqual([]);
});

// SPEC §6.3: a swap re-creates the scene with `enter` staggered in scene order by the new kit's Tokens.enterStagger.
// After the sandbox's swap the host swaps to the same kit once more on its own clock (frames of 5 ms in one task): the
// moment each node is first drawn.
test('AC-13: after a swap the nodes enter one by one, each kit at its own enterStagger', async ({ page }) => {
  test.setTimeout(120_000);
  await playOnRive(page, 'form', 4);
  await expect(page.getByTestId('source')).toHaveAttribute('data-ended', '1');
  const enters = async (theme: string) => {
    await pickKit(page, theme);
    await page.evaluate(() => window.sandbox.then((s) => s.swapped()));
    return page.evaluate(() => window.sandbox.then((s) => {
      const host = s.host()!;
      host.setKit(s.kit!);
      const drawn: number[] = [];
      for (let k = 0; k <= 100; k++) { host.frame(k ? 0.005 : 0); drawn.push(host.stats().drawn); }
      const at = Array.from({ length: drawn.at(-1)! }, (_, i) => 5 * drawn.findIndex((d) => d > i)); // ms, i-th node drawn
      return { stagger: s.kit!.kit.tokens.enterStagger, at };
    }));
  };
  const arcade = await enters('arcade');
  const blueprint = await enters('blueprint');
  test.info().annotations.push({ type: 'enter ms', description: JSON.stringify({ arcade, blueprint }) });
  expect([arcade.stagger, blueprint.stagger]).toEqual([50, 20]);
  for (const k of [arcade, blueprint]) {
    expect(k.at.length).toBeGreaterThanOrEqual(5);
    expect(k.at.slice(0, 5)).toEqual([0, 1, 2, 3, 4].map((i) => i * k.stagger));
  }
});
