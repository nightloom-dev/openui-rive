import { expect, test } from '@playwright/test';
import type { HostEvent } from '../src/contracts';
import { center, frameAt, nodes, onScreen, playOnRive } from './sandbox';

// AC-16 on the Rive host in the sandbox: the pointer goes through the host's hit test into the instance state machine
// (hover drawn by the kit's listeners) and to Core as HostEvents (focus, change from the slider drag, click).
// The Q4 replay (playground/streams/q4-revenue.jsonl) has no @ToAssistant: its button is Reset; the host action is
// checked on the `form` replay. In this recording the chart does not read the sliders; the projected revenue does.

type Sent = Window & { sent?: (HostEvent & { ended?: boolean })[] };

test('AC-16: Q4 on Rive — slider drag mid-stream drives $state, keys and focus kept; hover changes the frame; click reaches Core', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await playOnRive(page, 'q4-revenue', 0.5);
  // Every HostEvent the sandbox hands Core, marked with whether the stream had ended by then.
  await page.evaluate(() => window.sandbox.then((s) => {
    const core = s.core()!;
    const dispatch = core.dispatch;
    const sent: (HostEvent & { ended: boolean })[] = ((window as Sent).sent = []);
    core.dispatch = (e) => {
      sent.push({ ...e, ended: !!document.querySelector<HTMLElement>('[data-testid="source"]')!.dataset.ended });
      dispatch(e);
    };
  }));
  // The price slider's statement is complete once the next one starts; the stream has ~5 s to go.
  await expect(page.getByTestId('source')).toContainText('growthCol =', { timeout: 60_000 });
  const slider = await onScreen(page, 'slider');
  const { rect: r } = slider;
  await page.mouse.move(r.x + 2, r.y + r.h / 2);
  await page.mouse.down();
  await page.mouse.move(r.x + r.w * 0.9, r.y + r.h / 2, { steps: 3 });
  await page.mouse.up();
  const sent = await page.evaluate(() => (window as Sent).sent!);
  expect(sent[0]).toEqual({ type: 'focus', key: slider.key, ended: false });
  expect(sent[1]).toMatchObject({ type: 'change', key: slider.key, ended: false }); // mid-stream

  const state = () => page.evaluate(() => window.sandbox.then((s) => ({ vars: s.core()!.state(), focused: s.core()!.focusedKey() })));
  const price = ((await state()).vars.$price as number[])[0]!;
  expect(price).toBeGreaterThan(10); // -10..20 by 1: ~90 % of the track

  await expect(page.getByTestId('source')).toHaveAttribute('data-ended', '1', { timeout: 30_000 });
  const after = await nodes(page);
  const keys = new Set(after.map((n) => n.key));
  expect(slider.keys.filter((k) => !k.endsWith('~ghost') && !keys.has(k))).toEqual([]);
  expect((await state()).focused).toBe(slider.key);
  const texts = after.map((n) => String(n.props.text ?? ''));
  expect(texts).toContain(`Price change: ${price}%`);
  // projected = baseline · (1 + price / 100) · (1 + (growth · mult − 0.4 · price) / 100), base scenario, growth 5
  const projected = 17.8 * (1 + price / 100) * (1 + (5 - 0.4 * price) / 100);
  expect(texts).toContain(`$${Math.round(projected * 10) / 10}M`);

  // Hover: the Reset button's listeners draw it hovered (kitgen Button: another fill); leaving draws it as before.
  const { rect: b } = await onScreen(page, 'button', 'Reset');
  const slow = { timeout: 60_000 }; // a read-back waits for the software-GL frames in flight
  const idle = await frameAt(page, b, true);
  await page.mouse.move(...center(b));
  await expect.poll(() => frameAt(page, b), slow).not.toBe(idle);
  await page.mouse.move(b.x + b.w + 100, b.y + b.h / 2); // the card around the button: not interactive
  await expect.poll(() => frameAt(page, b, true), slow).toBe(idle);

  // Click: HostEvent.click -> Core runs the button's Action (@Reset) -> $state back to the defaults.
  await page.mouse.click(...center(b));
  await expect.poll(async () => (await state()).vars.$price).toEqual([0]);
  expect(errors).toEqual([]);
});

// The mirror holds DOM focus for Core's focused node: a press on the canvas must not move it to the page, whose blur
// would take Core's focus away from the node the press is on.
test('AC-16: pressing the focused node again keeps Core focus — a button clicks twice, a slider drags twice', async ({ page }) => {
  await playOnRive(page, 'q4-revenue', 4);
  await expect(page.getByTestId('source')).toHaveAttribute('data-ended', '1', { timeout: 60_000 });
  await page.evaluate(() => window.sandbox.then((s) => {
    const core = s.core()!;
    const dispatch = core.dispatch;
    const sent: HostEvent[] = ((window as Sent).sent = []);
    core.dispatch = (e) => { sent.push(e); dispatch(e); };
  }));
  const sent = () => page.evaluate(() => (window as Sent).sent!.map((e) => `${e.type} ${e.key}`));
  const focus = () => page.evaluate(() => window.sandbox.then((s) => [s.core()!.focusedKey(), (document.activeElement as HTMLElement).dataset.key]));

  const button = await onScreen(page, 'button', 'Reset');
  await page.mouse.click(...center(button.rect));
  await expect.poll(focus).toEqual([button.key, button.key]); // the mirror took DOM focus
  await page.mouse.click(...center(button.rect));
  expect(await focus()).toEqual([button.key, button.key]);
  expect(await sent()).toEqual([`focus ${button.key}`, `click ${button.key}`, `click ${button.key}`]);

  const slider = await onScreen(page, 'slider');
  const { rect: r } = slider;
  const drag = async (from: number, to: number) => {
    await page.mouse.move(r.x + r.w * from, r.y + r.h / 2);
    await page.mouse.down();
    await page.mouse.move(r.x + r.w * to, r.y + r.h / 2, { steps: 3 });
    await page.mouse.up();
  };
  await drag(0.1, 0.9);
  await expect.poll(focus).toEqual([slider.key, slider.key]);
  await drag(0.9, 0.3);
  expect(await focus()).toEqual([slider.key, slider.key]);
  const events = (await sent()).slice(3);
  expect(events[0]).toBe(`focus ${slider.key}`);
  expect(events).not.toContain(`blur ${slider.key}`); // (the mirror reports the Reset element's DOM blur: Core ignores it)
  expect(events.filter((e) => e === `change ${slider.key}`).length).toBeGreaterThanOrEqual(2);
  expect((await page.evaluate(() => window.sandbox.then((s) => s.core()!.state().$price as number[])))[0]).toBeLessThan(5); // ~30 %: -10..20
});

test('AC-16: a click on a canvas button reaches onHostAction (@ToAssistant, logged by the sandbox)', async ({ page }) => {
  const actions: unknown[] = [];
  page.on('console', async (m) => {
    if (m.text().startsWith('host action')) actions.push(await m.args()[1]!.jsonValue());
  });
  await playOnRive(page, 'form');
  await expect(page.getByTestId('source')).toHaveAttribute('data-ended', '1');
  await page.mouse.click(...center((await onScreen(page, 'button', 'Send')).rect));
  // objectContaining: the host action also carries `event` (ADR-0007). 15 s: this poll times out in CI now and then (bug openui_rive-flg).
  await expect.poll(() => actions, { timeout: 15_000 }).toEqual([expect.objectContaining({ action: 'ToAssistant', args: ['send', undefined] })]);
});
