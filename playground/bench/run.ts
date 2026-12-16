// `npm run bench -- [--kit file.riv] [--metrics file.json] [--n 300] [--sec 10]`: the bench page (playground/bench/) in
// (`--all`: all nodes on screen at once; BENCH_STRICT=1: exit 1 under 58 fps) headed Chromium 1223 (real GPU if the machine has one), JSON report on stdout.
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const arg = (k: string) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? undefined : process.argv[i + 1]; };
const exe = process.env.CHROMIUM ?? `${homedir()}/.cache/ms-playwright/chromium-1223/chrome-linux64/chrome`;
if (!existsSync(exe)) {
  console.log(`bench: Chromium 1223 not found at ${exe} (set CHROMIUM=<path>); skipped`);
  process.exit(0);
}
const server = await createServer({ server: { port: 0, strictPort: false }, logLevel: 'error' });
await server.listen();
const base = server.resolvedUrls!.local[0]!;
const browser = await chromium.launch({ executablePath: exe, headless: false, args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
try {
  const page = await browser.newPage();
  const kit = arg('kit');
  const metrics = arg('metrics');
  if (kit) await page.route('**/__bench/kit.riv', (r) => readFile(kit).then((body) => r.fulfill({ body, contentType: 'application/octet-stream' })));
  if (metrics) await page.route('**/__bench/metrics.json', (r) => readFile(metrics).then((body) => r.fulfill({ body, contentType: 'application/json' })));
  const q = new URLSearchParams({ n: arg('n') ?? '300', sec: arg('sec') ?? '10', ...(process.argv.includes('--all') && { all: '1' }), kit: kit ? `${base}__bench/kit.riv` : '' });
  if (!kit) q.delete('kit');
  if (metrics) q.set('metrics', `${base}__bench/metrics.json`);
  await page.goto(`${base}playground/bench/index.html?${q}`);
  await page.waitForFunction(() => 'benchDone' in window);
  const r = (await page.evaluate(() => (window as unknown as { benchDone: Promise<unknown> }).benchDone)) as { kit: string };
  const gl = await page.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'); const e = g?.getExtension('WEBGL_debug_renderer_info'); return e ? String(g!.getParameter(e.UNMASKED_RENDERER_WEBGL)) : null; });
  console.log(JSON.stringify({ ...r, kit: kit ?? r.kit, gpu: gl }));
  if (process.env.BENCH_STRICT === '1' && (r as unknown as { fps: number }).fps < 58) process.exitCode = 1;
} finally {
  await browser.close();
  await server.close();
}
