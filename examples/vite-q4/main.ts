// Minimal consumer of the npm package: replay a recorded Q4 stream into Core and draw the scene on Canvas 2D.
// The package ships Core only; the Rive host is not part of it, so this page draws rectangles and text itself.
import { createCore } from 'openui-rive';
import type { Scene } from 'openui-rive';
import q4 from './q4-revenue.jsonl?raw';

declare global { interface Window { done?: { nodes: number } } }

const chunks = q4.trim().split('\n').map((l) => (JSON.parse(l) as { t: number; chunk: string }).chunk);
const canvas = document.getElementById('c') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const core = createCore();

function draw(scene: Scene) {
  canvas.height = Math.max(1, Math.ceil(scene.height));
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.textBaseline = 'top';
  ctx.font = '14px sans-serif';
  for (const n of [...scene.nodes].sort((a, b) => a.z - b.z)) {
    const { x, y, w, h } = n.rect;
    ctx.strokeStyle = '#8a8f98';
    ctx.strokeRect(x + 0.5, y + 0.5, w, h);
    const text = n.props.text ?? n.props.title ?? n.label;
    if (text !== undefined && text !== '') {
      ctx.fillStyle = '#111';
      ctx.fillText(String(text), x + 4, y + 4, Math.max(w - 8, 1));
    }
  }
}

let i = 0;
const timer = setInterval(() => {
  if (i < chunks.length) {
    core.push(chunks[i++]!);
    draw(core.layout(canvas.width));
    return;
  }
  clearInterval(timer);
  core.end();
  const scene = core.layout(canvas.width);
  draw(scene);
  window.done = { nodes: scene.nodes.length };
}, 5);
