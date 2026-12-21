// Sandbox (/, playground/main.ts) helpers for the input scenarios AC-16 and AC-17: pointer and keys go through the
// real browser into the Rive host's input (src/modules/web), then Core.
import type { Page } from '@playwright/test';
import type { Rect, Role } from '../src/contracts';

/** The Dev popover (speed, 2D debug, errors()) is closed on load: open it (or close it) before touching them. */
export async function openSettings(page: Page, open = true) {
  const d = page.getByTestId('settings');
  if ((await d.evaluate((e: HTMLDetailsElement) => e.open)) !== open) await page.getByTestId('settings-toggle').click();
}

/** The key popover (Anthropic key for live requests) of the dock: open it (or close it) before touching `key-input`. */
export async function openKey(page: Page, open = true) {
  const d = page.getByTestId('key-pop');
  if ((await d.evaluate((e: HTMLDetailsElement) => e.open)) !== open) await page.getByTestId('key-toggle').click();
}

/** The dock's mode menu: «New UI» makes Send stream a new program (Patch sends the program on screen to be patched). */
export async function useNewUi(page: Page) {
  await page.getByTestId('mode-button').click();
  await page.getByTestId('mode-option-new').click();
}

/** Pick a scenario in the top bar's menu. */
export async function pickReplay(page: Page, name: string) {
  await page.getByTestId('replay-select').click();
  await page.locator(`[data-testid="replay-option"][data-name="${name}"]`).click();
}

/** Pick a kit in the top bar's segment. */
export const pickKit = (page: Page, name: string) => page.getByTestId(`kit-${name}`).click();

/** Scenario names of the menu, in its order. */
export const replayNames = (page: Page) => page.locator('[data-testid="replay-option"]').evaluateAll((os) => os.map((o) => (o as HTMLElement).dataset.name!));

/** Open the sandbox on the Rive host (kits/blueprint.riv) and play `replay` at `speed` from the start. */
export async function playOnRive(page: Page, replay: string, speed = 1) {
  await page.goto('/');
  await page.evaluate(() => window.sandbox);
  await pickReplay(page, replay);
  await openSettings(page);
  await page.getByTestId('speed-select').selectOption(String(speed));
  await openSettings(page, false);
  await page.getByTestId('play-button').click();
}

/** Core's current scene: the one the sandbox hands the host on its next frame. */
export const nodes = (page: Page) => page.evaluate(() => window.sandbox.then((s) => s.core()!.layout(720).nodes));

/**
 * In one round trip: the first node of Core's current scene whose fields (`primitive`, `role`, `label`) or props (`text`)
 * equal `match`, scrolled into view: the page to its top, the host (a wheel on the canvas, the canvas is the viewport)
 * to put the node 200 px below the canvas top. Its key, its rect in viewport CSS px and the keys of the whole scene.
 * Waits, frame by frame, until the host has entered the node: Core has it one frame before the sandbox hands the scene
 * over, and the host neither draws it nor gives it the pointer before its stagger step (a click sent earlier is lost).
 * A node that does not enter within 20 s (no match, or no artboard for it in the kit) is an error naming `match`.
 */
export const inView = (page: Page, match: Record<string, unknown>) =>
  page.evaluate((match) => window.sandbox.then(async (s) => {
    const find = () => {
      const ns = s.core()!.layout(720).nodes;
      return { ns, n: ns.find((x) => Object.entries(match).every(([k, v]) => (k in x ? (x as unknown as Record<string, unknown>)[k] : x.props[k]) === v)) };
    };
    const t0 = performance.now();
    let { ns, n } = find();
    while (!n || !s.host()!.entered(n.key)) { // the host is read every frame: a renderer switch makes a new one
      if (performance.now() - t0 > 20_000) throw new Error(`inView: no node entered the host for ${JSON.stringify(match)}`);
      await new Promise(requestAnimationFrame);
      ({ ns, n } = find());
    }
    const c = document.querySelector('[data-testid="rive-stage"]')!;
    const host = s.host()!;
    window.scrollTo(0, 0);
    c.dispatchEvent(new WheelEvent('wheel', { deltaY: n.rect.y - 200 - host.stats().scrollY, cancelable: true }));
    const b = c.getBoundingClientRect();
    const y = b.top + n.rect.y - host.stats().scrollY;
    return { key: n.key, keys: ns.map((x) => x.key), rect: { x: b.left + n.rect.x, y, w: n.rect.w, h: n.rect.h } };
  }), match);

/** `inView` of the first node with `role` (and `label`). */
export const onScreen = (page: Page, role: Role, label: string | null = null) => inView(page, label === null ? { role } : { role, label });

export const center = (r: Rect) => [r.x + r.w / 2, r.y + r.h / 2] as const;

/**
 * Hash of the Rive canvas pixels inside `r` (viewport CSS px), drawn and read in one task: equal hashes = same frame
 * there. `settle`: read until two reads a few frames apart agree (enter animations and springs done).
 */
export const frameAt = (page: Page, r: Rect, settle = false) =>
  page.evaluate(async ([r, settle]) => {
    const s = await window.sandbox;
    const c = document.querySelector<HTMLCanvasElement>('[data-testid="rive-stage"]')!;
    const gl = c.getContext('webgl2')!;
    const read = () => {
      s.host()!.frame(0); // the WebGL buffer is not preserved
      const b = c.getBoundingClientRect();
      const dpr = c.width / b.width;
      const [x, y, w, h] = [r.x - b.left, r.y - b.top, r.w, r.h].map((v) => Math.round(v * dpr)) as [number, number, number, number];
      const px = new Uint8Array(w * h * 4);
      gl.readPixels(x, c.height - y - h, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return px.reduce((hash, v) => Math.imul(hash ^ v, 16777619) >>> 0, 2166136261);
    };
    const frames = () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(ok))));
    for (let h = read(); ; ) {
      if (!settle) return h;
      await frames();
      const next = read();
      if (next === h) return h;
      h = next;
    }
  }, [r, settle] as const);
