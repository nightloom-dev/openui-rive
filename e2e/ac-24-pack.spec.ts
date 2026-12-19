import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { expect, test } from '@playwright/test';

// AC-24: npm pack -> install into a Vite project -> the example replays Q4 through createCore and draws it on a canvas.
// scripts/pack-check builds the tarball, checks its contents and builds examples/vite-q4; the page is served statically.
test.setTimeout(180_000);

const work = path.resolve('.longhaul/tmp/pack-check-e2e');
const dist = path.join(work, 'app/dist');
let server: Server;

test.beforeAll(async () => {
  execFileSync('scripts/pack-check', [work], { stdio: 'inherit', timeout: 150_000 });
  server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x').pathname;
    const file = path.join(dist, url === '/' ? 'index.html' : url);
    if (!file.startsWith(dist)) return void res.writeHead(403).end();
    readFile(file).then(
      (body) => res.writeHead(200, { 'content-type': file.endsWith('.js') ? 'text/javascript' : 'text/html' }).end(body),
      () => res.writeHead(404).end(),
    );
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
});
test.afterAll(() => server?.close());

test('the packed example replays Q4 and draws a non-empty canvas', async ({ page }) => {
  await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
  await page.waitForFunction(() => (window as unknown as { done?: unknown }).done, undefined, { timeout: 30_000 });
  const done = await page.evaluate(() => (window as unknown as { done: { nodes: number } }).done);
  expect(done.nodes).toBeGreaterThanOrEqual(50); // q4-revenue at 720 px: 75 nodes
  const opaque = await page.evaluate(() => {
    const c = document.getElementById('c') as HTMLCanvasElement;
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i]! > 0) n++;
    return n;
  });
  expect(opaque).toBeGreaterThan(100);
});
