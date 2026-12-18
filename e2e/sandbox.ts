// Sandbox (/, playground/main.ts) helpers for the input scenarios AC-16 and AC-17: pointer and keys go through the
// real browser into the Rive host's input (src/modules/web), then Core.
import type { Page } from '@playwright/test';
import type { Rect, Role, Scene } from '../src/contracts';

/**
 * Open the sandbox on the Rive host and play `replay` at `speed` from the start. Until the sandbox kit has `Fallback`
 * (Editorial, K1–K3) the kitgen Button kit draws every node as a `Button` artboard, roles kept (as in AC-11 sandbox).
 */
export async function playOnRive(page: Page, replay: string, speed = 1) {
  await page.goto('/');
  await page.evaluate(() => window.sandbox);
  await page.getByTestId('replay-select').selectOption(replay);
  await page.getByTestId('speed-select').selectOption(String(speed));
  await page.evaluate(async () => {
    const s = await window.sandbox;
    const host = s.host()!;
    const setScene = host.setScene;
    host.setScene = (scene: Scene) =>
      setScene(s.kit!.resolve('Fallback') ? scene : { ...scene, nodes: scene.nodes.map((n) => ({ ...n, primitive: 'Button' as const })) });
    document.querySelector<HTMLButtonElement>('[data-testid="play-button"]')!.click();
  });
}

/** Core's current scene: the one the sandbox hands the host on its next frame. */
export const nodes = (page: Page) => page.evaluate(() => window.sandbox.then((s) => s.core()!.layout(720).nodes));

/**
 * In one round trip: the first node of Core's current scene with `role` (and `label`), scrolled into view. Its key, its
 * rect in viewport CSS px and the keys of the whole scene.
 */
export const onScreen = (page: Page, role: Role, label: string | null = null) =>
  page.evaluate(([role, label]) => window.sandbox.then((s) => {
    const ns = s.core()!.layout(720).nodes;
    const n = ns.find((x) => x.role === role && (label === null || x.label === label))!;
    const c = document.querySelector('[data-testid="rive-stage"]')!;
    window.scrollTo(0, c.getBoundingClientRect().top + window.scrollY + n.rect.y - 200);
    const b = c.getBoundingClientRect();
    return { key: n.key, keys: ns.map((x) => x.key), rect: { x: b.left + n.rect.x, y: b.top + n.rect.y, w: n.rect.w, h: n.rect.h } };
  }), [role, label] as const);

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
