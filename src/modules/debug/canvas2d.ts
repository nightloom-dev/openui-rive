import { PRIMITIVES } from '../../contracts';
import type { ChartPayload, Primitive, Rect, Scene } from '../../contracts';

const color = (primitive: Primitive) => `hsl(${(PRIMITIVES.indexOf(primitive) * 47) % 360} 70% 45%)`;

/** Draws the body of a `Chart` node. This module does not import `web`; the caller passes `drawChart` from `src/modules/web`. */
export type ChartDrawer = (ctx: CanvasRenderingContext2D, chart: ChartPayload, rect: Rect) => void;

/** Draws the scene literally: rect outline, "primitive key" label, and primary text prop. */
export function drawScene(ctx: CanvasRenderingContext2D, scene: Scene, chart?: ChartDrawer): void {
  ctx.clearRect(0, 0, scene.width, scene.height);
  ctx.font = '10px monospace';
  ctx.textBaseline = 'top';
  // sort is stable: ties in z preserve the order in scene.nodes
  for (const n of [...scene.nodes].sort((a, b) => a.z - b.z)) {
    const { x, y, w, h } = n.rect;
    ctx.save();
    if (n.clip) {
      ctx.beginPath();
      ctx.rect(n.clip.x, n.clip.y, n.clip.w, n.clip.h);
      ctx.clip();
    }
    if (n.chart) chart?.(ctx, n.chart, n.rect);
    ctx.translate(x + w / 2, y + h / 2);
    if (n.rotate) ctx.rotate(n.rotate);
    ctx.strokeStyle = ctx.fillStyle = color(n.primitive);
    ctx.strokeRect(-w / 2, -h / 2, w, h);
    // Clip labels horizontally to the node rect width so neighbors in a row don't overlap; don't clip vertically
    // since text is drawn at y+14 in 10px font while body Text can be shorter than 17px (otherwise barely visible in 2D view).
    ctx.beginPath();
    ctx.rect(-w / 2, -1e4, w, 2e4);
    ctx.clip();
    ctx.fillText(`${n.primitive} ${n.key}`, -w / 2 + 2, -h / 2 + 2);
    const main = n.props.text ?? n.props.label ?? n.props.value ?? (n.primitive === 'Icon' ? n.props.name : undefined);
    if (main !== undefined) ctx.fillText(String(main), -w / 2 + 2, -h / 2 + 14);
    if (n.custom) {
      // Custom .riv component: component name centered in the frame, artboard name below
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(n.custom.component, 0, -6);
      ctx.fillText(`[${n.custom.artboard}]`, 0, 8);
      ctx.textAlign = 'start';
      ctx.textBaseline = 'top';
    }
    ctx.restore();
  }
}
