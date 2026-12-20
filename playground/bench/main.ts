// Bench page: renders N nodes from Core on the Rive host while scrolling every frame; reports metrics in window.__bench.
// Options: ?n=300  ?kit=<url of .riv> (default the kitgen Button)  ?metrics=<url of metrics json>  ?warm=1  ?sec=5 (seconds)
// ?all=1: the nodes in a grid inside the canvas, so all of them are on screen (no culling); `drawn` in the report is the
// number of nodes the host drew in the last frame.
import { createCore } from '../../src/index';
import { createHost, loadKit, type KitMetrics } from '../../src/modules/web';
import { getRive } from '../probe/rive.ts';
import buttonUrl from '../probe/gen/button.riv?url';
import buttonMetrics from '../probe/gen/button.metrics.json';

export interface BenchReport { fps: number; p95FrameMs: number; submitMs: number; nodes: number; drawn: number; kit: string; remounts: number }

const q = new URLSearchParams(location.search);
const n = Number(q.get('n')) || 300;
const warm = Number(q.get('warm') ?? 1) * 1000;
const sec = Number(q.get('sec')) || 5;
const all = q.get('all') === '1';
const kitName = q.get('kit') ?? 'button.riv';
const canvas = document.querySelector<HTMLCanvasElement>('#stage')!;
const raf = () => new Promise<number>((r) => requestAnimationFrame(r));

async function run(): Promise<BenchReport> {
  const rive = await getRive();
  const riv = new Uint8Array(await (await fetch(q.get('kit') ?? buttonUrl)).arrayBuffer());
  const metrics = q.get('metrics') ? await (await fetch(q.get('metrics')!)).json() : buttonMetrics;
  const kit = await loadKit(rive, { riv, metrics: metrics as KitMetrics });
  const core = createCore({ ghosts: false });
  core.setKit(kit.kit);
  core.push(`root = Stack([${Array.from({ length: n }, (_, i) => `TextContent("Item ${i + 1}")`).join(', ')}])\n`);
  core.end();
  const scene = core.layout(canvas.width);
  // A node whose primitive the kit does not draw (the Button kit has only Button) is drawn as Button: the cost stays.
  // all: re-lay the same nodes in a grid of cells that fits the canvas (the kit's own sizes are kept out of it)
  const cols = Math.ceil(Math.sqrt(n * canvas.width / canvas.height));
  const cell = { w: canvas.width / cols, h: canvas.height / Math.ceil(n / cols) };
  if (all) scene.nodes.forEach((s, i) => { s.rect = { x: (i % cols) * cell.w, y: Math.floor(i / cols) * cell.h, w: cell.w - 2, h: cell.h - 2 }; });
  const host = createHost(canvas, { rive, kit, dpr: 1, height: canvas.height });
  const nodes = scene.nodes.map((s) => (kit.resolve(s.primitive) ? s : { ...s, primitive: 'Button' as const }));
  const grid = { ...scene, height: canvas.height };
  host.setScene(all ? { ...grid, nodes } : { ...scene, nodes });

  const created0 = host.stats().created;
  // The host's own rAF loop draws; the page scrolls it every frame (wheel up and down) or, with ?all, moves every node and watches the intervals.
  const dts: number[] = [];
  let last = await raf();
  const start = last;
  let dir = 1;
  while (last - start < warm + sec * 1000) {
    const dy = 40 * dir;
    // all: no scroll; every node's rect moves each frame (the springs animate toward it)
    if (all) host.setScene({ ...grid, nodes: nodes.map((s) => ({ ...s, rect: { ...s.rect, y: s.rect.y + 4 * Math.sin((last - start) / 300 + s.rect.x) } })) });
    else canvas.dispatchEvent(Object.assign(new Event('wheel', { cancelable: true }), { deltaY: dy, deltaMode: 0 }));
    const s = host.stats().scrollY;
    if ((dir > 0 && s >= scene.height - canvas.height) || (dir < 0 && s <= 0)) dir = -dir;
    const now = await raf();
    if (now - start > warm) dts.push(now - last);
    last = now;
  }
  // Main-thread cost of one frame (update + draw submission), with the loop idle between calls.
  const sub: number[] = [];
  for (let i = 0; i < 60; i++) { const t = performance.now(); host.frame(0); sub.push(performance.now() - t); await raf(); }
  const { drawn, created } = host.stats();
  host.destroy();
  const sorted = [...dts].sort((a, b) => a - b);
  const mean = dts.reduce((a, b) => a + b, 0) / dts.length;
  return {
    fps: 1000 / mean,
    p95FrameMs: sorted[Math.floor(sorted.length * 0.95)]!,
    submitMs: sub.reduce((a, b) => a + b, 0) / sub.length,
    nodes: scene.nodes.length,
    drawn,
    kit: kitName,
    remounts: created - created0, // instances created after the first scene: kept keys must reuse theirs
  };
}

declare global { interface Window { __bench: BenchReport; benchDone: Promise<BenchReport> } }
window.benchDone = run().then((r) => (window.__bench = r));
