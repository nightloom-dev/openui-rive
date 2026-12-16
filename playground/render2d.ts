// Temporary Canvas2D scene renderer: labelled boxes. Swapped for the Rive host later (same `SceneRenderer` shape).
import type { Scene, SceneNode } from '../src/contracts';

export interface Theme { name: string; bg: string; fg: string; box: string; accent: string }

export const themes: Theme[] = [
  { name: 'light', bg: '#ffffff', fg: '#111111', box: '#e6e8ee', accent: '#3b6cf6' },
  { name: 'dark', bg: '#14161c', fg: '#eceef3', box: '#2a2e3a', accent: '#7aa2ff' },
];

export interface SceneRenderer {
  render(scene: Scene, theme: Theme): void;
  /** Topmost interactive node under a scene-space point. */
  hit(x: number, y: number): SceneNode | undefined;
}

const text = (n: SceneNode) => String(n.label ?? n.props.text ?? n.props.value ?? n.props.label ?? '');

export function createCanvasRenderer(canvas: HTMLCanvasElement): SceneRenderer {
  let last: Scene | undefined;
  return {
    hit(x, y) {
      const hits = (last?.nodes ?? []).filter((n) => n.role && x >= n.rect.x && x <= n.rect.x + n.rect.w && y >= n.rect.y && y <= n.rect.y + n.rect.h);
      return hits.sort((a, b) => a.z - b.z).at(-1);
    },
    render(scene, theme) {
      last = scene;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = scene.width * dpr;
      canvas.height = scene.height * dpr;
      canvas.style.width = `${scene.width}px`;
      canvas.style.height = `${scene.height}px`;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = theme.bg;
      ctx.fillRect(0, 0, scene.width, scene.height);
      ctx.font = '12px sans-serif';
      ctx.textBaseline = 'top';
      // stable sort: equal z keeps node order (contract)
      for (const n of [...scene.nodes].sort((a, b) => a.z - b.z)) {
        const { x, y, w, h } = n.rect;
        ctx.save();
        if (n.clip) { ctx.beginPath(); ctx.rect(n.clip.x, n.clip.y, n.clip.w, n.clip.h); ctx.clip(); }
        if (n.rotate) { ctx.translate(x + w / 2, y + h / 2); ctx.rotate(n.rotate); ctx.translate(-(x + w / 2), -(y + h / 2)); }
        if (n.primitive === 'Ghost') {
          ctx.setLineDash([4, 4]);
          ctx.strokeStyle = theme.accent;
          ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
        } else {
          ctx.fillStyle = n.role ? theme.accent : theme.box;
          ctx.globalAlpha = n.primitive === 'Surface' ? 0.4 : 1;
          ctx.fillRect(x, y, w, h);
          ctx.globalAlpha = 1;
        }
        ctx.fillStyle = theme.fg;
        const t = text(n);
        if (t && w > 0) ctx.fillText(t, x + 4, y + 4, Math.max(0, w - 8));
        ctx.restore();
      }
    },
  };
}
