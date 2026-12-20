import { PRIMITIVES } from '../../contracts';
import type { ChartPayload, Primitive, Rect, Scene } from '../../contracts';

const color = (primitive: Primitive) => `hsl(${(PRIMITIVES.indexOf(primitive) * 47) % 360} 70% 45%)`;

/** Рисует тело `Chart` (ADR-0019). Модуль не импортирует web (INV-6): `drawChart` из `src/modules/web` передаёт вызывающий. */
export type ChartDrawer = (ctx: CanvasRenderingContext2D, chart: ChartPayload, rect: Rect) => void;

/** Рисует ровно то, что в сцене: контур rect, подпись «primitive key» и главный текст props. */
export function drawScene(ctx: CanvasRenderingContext2D, scene: Scene, chart?: ChartDrawer): void {
  ctx.clearRect(0, 0, scene.width, scene.height);
  ctx.font = '10px monospace';
  ctx.textBaseline = 'top';
  // sort стабилен: при равном z остаётся порядок в nodes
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
    // подпись не выходит за ширину rect узла: соседи в ряду не накладываются; по высоте не режем — текст
    // рисуется от y+14 шрифтом 10px, а Text body ниже 17 px (иначе в 2D-виде строка почти не видна)
    ctx.beginPath();
    ctx.rect(-w / 2, -1e4, w, 2e4);
    ctx.clip();
    ctx.fillText(`${n.primitive} ${n.key}`, -w / 2 + 2, -h / 2 + 2);
    const main = n.props.text ?? n.props.label ?? n.props.value ?? (n.primitive === 'Icon' ? n.props.name : undefined);
    if (main !== undefined) ctx.fillText(String(main), -w / 2 + 2, -h / 2 + 14);
    if (n.custom) {
      // компонент из .riv: имя по центру рамки, ниже — артборд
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
