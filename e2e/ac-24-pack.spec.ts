import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { expect, test } from '@playwright/test';

// AC-24 (ADR-0015): npm pack -> install into a Vite project -> the example streams Q4 through `mount` of openui-rive/web and
// the real Rive runtime draws it on a WebGL2 canvas. scripts/pack-check builds the tarball, checks its contents and builds
// examples/vite-q4; the page is served statically.
test.setTimeout(180_000);

const work = path.resolve('.longhaul/tmp/pack-check-e2e');
const dist = path.join(work, 'app/dist');
const TYPES: Record<string, string> = { '.js': 'text/javascript', '.wasm': 'application/wasm' };
let server: Server;

test.beforeAll(async () => {
  execFileSync('scripts/pack-check', [work], { stdio: 'inherit', timeout: 150_000 });
  server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x').pathname;
    if (url === '/favicon.ico') return void res.writeHead(204).end();
    const file = path.join(dist, url === '/' ? 'index.html' : url);
    if (!file.startsWith(dist)) return void res.writeHead(403).end();
    readFile(file).then(
      (body) => res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'text/html' }).end(body),
      () => res.writeHead(404).end(),
    );
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
});
test.afterAll(() => server?.close());

test('the packed example streams Q4 and the real Rive runtime draws it on a WebGL2 canvas', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
  await page.waitForFunction(() => (window as unknown as { done?: unknown }).done, undefined, { timeout: 30_000 });
  const done = await page.evaluate(() => (window as unknown as { done: { nodes: number } }).done);
  expect(done.nodes).toBeGreaterThanOrEqual(50); // q4-revenue at 720 px: 75 nodes
  // Rive drew: the host made instances for the nodes and drew some of them in a frame after the stream ended.
  type Ui = { host: { stats(): { created: number; drawn: number } }; core: { layout(w: number): { nodes: unknown[] } } };
  await page.waitForFunction(() => (window as unknown as { ui: Ui }).ui.host.stats().drawn > 0, undefined, { timeout: 15_000 });
  const seen = await page.evaluate(() => {
    const ui = (window as unknown as { ui: Ui }).ui;
    const c = document.getElementById('c') as HTMLCanvasElement;
    return { ...ui.host.stats(), nodes: ui.core.layout(720).nodes.length, webgl2: !!c.getContext('webgl2'), twoD: c.getContext('2d') !== null };
  });
  expect(seen.created).toBeGreaterThan(0);
  expect(seen.drawn).toBeGreaterThan(0);
  expect(seen.nodes).toBeGreaterThanOrEqual(50);
  expect(seen.webgl2).toBe(true); // the canvas already has a WebGL2 context: asking for it again returns it
  expect(seen.twoD).toBe(false); // ...and so a 2D context cannot be had: nothing drew with Canvas 2D
  // ponytail: пиксели — по размеру PNG (холст одного цвета сжимается в единицы КБ); точнее — разброс цветов, если станет мало
  expect((await page.locator('#c').screenshot()).length).toBeGreaterThan(20_000);
  expect(problems).toEqual([]);
});
