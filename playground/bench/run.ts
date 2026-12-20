// `npm run bench -- [--kit file.riv] [--metrics file.json] [--n 300] [--sec 10]`: the bench page (playground/bench/) in
// (`--all`: all nodes on screen at once; BENCH_STRICT=1: exit 1 under 58 fps) headed Chromium 1223 (real GPU if the machine has one), JSON report on stdout and, without --swap, in playground/bench/report.json (the sandbox's FPS and remounts badges read it).
// `--swap`: instead, the sandbox plays nodes-300 and swaps through the four kits; per swap the time to two frames after
// it (`ms`) and its own work (`cpuMs`), as in its overlay (SPEC §6.3, AC-13; BENCH_STRICT=1: exit 1 at 150 ms or more).
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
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
  const gpu = () => page.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'); const e = g?.getExtension('WEBGL_debug_renderer_info'); return e ? String(g!.getParameter(e.UNMASKED_RENDERER_WEBGL)) : null; });
  if (process.argv.includes('--swap')) {
    type Sandbox = { sandbox: Promise<{ host(): { stats(): { instances: number } } | undefined; core(): { layout(w: number): { nodes: unknown[] } } | undefined; swapped(): Promise<void> }> };
    await page.goto(`${base}?debug`);
    await page.evaluate(() => (window as unknown as Sandbox).sandbox);
    await page.getByTestId('replay-select').click();
    await page.locator('[data-testid="replay-option"][data-name="nodes-300"]').click();
    await page.getByTestId('play-button').click();
    await page.waitForSelector('[data-testid="source"][data-ended="1"]');
    await page.waitForFunction(() => (window as unknown as Sandbox).sandbox.then((s) => s.host()!.stats().instances === s.core()!.layout(720).nodes.length));
    const swaps = [];
    for (const theme of ['atelier', 'hardware', 'blueprint']) { // from the default Blueprint, each a real swap
      await page.getByTestId(`kit-${theme}`).click();
      await page.evaluate(() => (window as unknown as Sandbox).sandbox.then((s) => s.swapped()));
      const o = page.getByTestId('overlay');
      swaps.push({ theme, ms: Number(await o.getAttribute('data-swap-ms')), cpuMs: Number(await o.getAttribute('data-swap-cpu-ms')) });
    }
    console.log(JSON.stringify({ swaps, gpu: await gpu() }));
    if (process.env.BENCH_STRICT === '1' && swaps.some((x) => x.ms >= 150)) process.exitCode = 1;
  } else {
    await page.goto(`${base}playground/bench/index.html?${q}`);
    await page.waitForFunction(() => 'benchDone' in window);
    const r = (await page.evaluate(() => (window as unknown as { benchDone: Promise<unknown> }).benchDone)) as { kit: string };
    const out = JSON.stringify({ ...r, kit: kit ?? r.kit, gpu: await gpu() });
    console.log(out);
    await writeFile(new URL('./report.json', import.meta.url), `${out}\n`);
    if (process.env.BENCH_STRICT === '1' && (r as unknown as { fps: number }).fps < 58) process.exitCode = 1;
  }
} finally {
  await browser.close();
  await server.close();
}
