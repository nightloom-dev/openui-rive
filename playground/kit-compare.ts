// `npm run kit-compare -- <kit> [--object Slider]`: visual comparison frames for a kit. Captures the reference page
// kits/kitgen/design/<kit>/showcase/index.html (file://) beside the sandbox playing `showcase` with kits/<kit>.riv, both at
// 1280 px in headless Chromium with no network. Writes .tmp/kit-compare/<kit>/<Object>.png (reference left, rendered
// right, equal height, captions) and all.png (full page against full scene); prints the output paths.
import { existsSync, statSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { DISABLED, OBJECTS } from './showcase.ts';

const argv = process.argv.slice(2);
const at = argv.indexOf('--object');
const only = at < 0 ? undefined : argv[at + 1];
const kit = argv.find((a, i) => !a.startsWith('--') && (at < 0 || i !== at + 1));
const root = new URL('../', import.meta.url);
const reference = new URL(`kits/kitgen/design/${kit}/showcase/index.html`, root);
const picked = OBJECTS.filter((o) => !only || o.name === only);
if (!kit || !existsSync(reference) || !existsSync(new URL(`kits/${kit}.riv`, root)) || !picked.length) {
  console.error(`usage: npm run kit-compare -- <kit> [--object ${OBJECTS.map((o) => o.name).join('|')}]\n` +
    'the kit needs kits/<kit>.riv and kits/kitgen/design/<kit>/showcase/index.html');
  process.exit(1);
}
const out = fileURLToPath(new URL(`.tmp/kit-compare/${kit}/`, root));
await mkdir(out, { recursive: true });

const WAIT_MS = 1500; // the entrance animations of both pages
const server = await createServer({ server: { port: 0, strictPort: false }, logLevel: 'error' });
await server.listen();
// Prefer the local GPU for WebGL2 when available (software SwiftShader under heavy parallelism saturates CPU threads);
// set KIT_COMPARE_GL=swiftshader (or when /dev/dri/renderD128 is absent) to use SwiftShader, as in playwright.config.ts.
const gpu = process.env.KIT_COMPARE_GL !== 'swiftshader' && existsSync('/dev/dri/renderD128');
const browser = await chromium.launch({ args: gpu ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu']
  : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  // The reference does not change: its frames are cached in .tmp/kit-compare/ref/<kit>/, newer than the page.
  const cache = fileURLToPath(new URL(`.tmp/kit-compare/ref/${kit}/`, root));
  await mkdir(cache, { recursive: true });
  const since = statSync(reference).mtimeMs;
  const cached = async (name: string) => existsSync(`${cache}${name}.png`) && statSync(`${cache}${name}.png`).mtimeMs > since
    ? readFile(`${cache}${name}.png`) : undefined;
  const refShots: Buffer[] = [];
  for (const o of picked) { const b = await cached(o.name); if (b) refShots.push(b); }
  let refAll: Buffer | undefined = only ? undefined : await cached('all');
  if (refShots.length < picked.length || (!only && !refAll)) {
    const ref = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await ref.goto(reference.href);
    await ref.evaluate(() => document.fonts.ready);
    await ref.waitForTimeout(WAIT_MS);
    refShots.length = 0;
    for (const o of picked) { const b = await ref.locator(`#${o.section}`).screenshot(); refShots.push(b); await writeFile(`${cache}${o.name}.png`, b); }
    if (!only) { const b = await ref.screenshot({ fullPage: true }); refAll = b; await writeFile(`${cache}all.png`, b); } // its Live numbers move every 3 s
    await ref.close();
  }

  // Tall enough for the whole scene on the canvas: nothing scrolls, a card's scene rect is its place on the page.
  const ours = await browser.newPage({ viewport: { width: 1280, height: 2400 } });
  await ours.goto(`${server.resolvedUrls!.local[0]}?kit=${kit}#scenario=showcase`);
  await ours.waitForSelector('[data-testid="source"][data-ended="1"]', { timeout: 60_000 });
  await ours.evaluate(() => window.sandbox.then((s) => s.swapped()));
  if (await ours.getByTestId(`kit-${kit}`).getAttribute('aria-checked') !== 'true') throw new Error(`the sandbox did not swap to ${kit}`);
  // The reference's Disabled key: OpenUI's Button has no `disabled`, so the scene's Button labelled DISABLED gets it here,
  // as a disabled control gets it from Core (KIT.md: `SceneNode.props.disabled`); the sandbox's later layouts keep it.
  await ours.evaluate(async (label) => {
    const s = await window.sandbox;
    const core = s.core()!;
    const layout = core.layout;
    core.layout = (w) => {
      const scene = layout(w);
      return { ...scene, nodes: scene.nodes.map((n) => n.primitive === 'Button' && n.props.label === label ? { ...n, props: { ...n.props, disabled: true } } : n) };
    };
    s.host()?.setScene(core.layout(document.querySelector('[data-testid="rive-stage"]')!.getBoundingClientRect().width));
  }, DISABLED);
  await ours.evaluate(() => document.fonts.ready);
  await ours.waitForTimeout(WAIT_MS);
  const { stage, rects } = await ours.evaluate(async (keys) => {
    const s = await window.sandbox;
    if (!s.host()) throw new Error('no Rive host (WebGL2 or the wasm is unavailable)');
    const c = document.querySelector('[data-testid="rive-stage"]')!.getBoundingClientRect();
    const scene = s.core()!.layout(c.width);
    return { stage: { x: c.left, y: c.top, width: c.width, height: Math.min(c.height, scene.height) }, rects: keys.map((k) => scene.nodes.find((n) => n.key === k)!.rect) };
  }, picked.map((o) => o.key));
  const ourShots = [];
  for (const r of rects) ourShots.push(await ours.screenshot({ clip: { x: stage.x + r.x, y: stage.y + r.y, width: r.w, height: r.h } })); // one at a time: the canvas redraws

  // Side by side at one height: a page of two images, screenshotted.
  const sheet = await browser.newPage();
  const pair = async (name: string, left: Buffer, right: Buffer) => {
    const h = Math.max(left.readUInt32BE(20), right.readUInt32BE(20)); // PNG IHDR height
    const fig = (caption: string, png: Buffer) => `<figure><figcaption>${caption}</figcaption><img height="${h}" src="data:image/png;base64,${png.toString('base64')}"></figure>`;
    await sheet.setContent('<style>body{margin:0;font:14px/1.5 sans-serif}div{display:flex;gap:16px;padding:16px;width:max-content;background:#fff}figure{margin:0}img{display:block}</style>' +
      `<div>${fig(`reference · ${kit} · ${name}`, left)}${fig(`rendered · ${kit} · ${name}`, right)}</div>`);
    const file = `${out}${name}.png`;
    await sheet.locator('div').screenshot({ path: file });
    console.log(file);
  };
  for (const [i, o] of picked.entries()) await pair(o.name, refShots[i]!, ourShots[i]!);
  if (refAll) await pair('all', refAll, await ours.screenshot({ clip: stage }));
} finally {
  await browser.close();
  await server.close();
}
