import type { Rect, Scene, SceneNode } from '../../../contracts';

type Props = SceneNode['props'];

/** What the host does with a new scene, by key (SPEC §6.1, §5.5). */
export interface SceneDiff {
  /** New keys, in scene order: create the instance, write props, fire `enter`. */
  enter: SceneNode[];
  /** Kept keys whose node changed. `props` holds only the changed values (empty when only rect, z, rotate or clip moved). */
  update: { node: SceneNode; props: Props }[];
  /** Keys gone from the scene: fire `exit`, remove after the animation. */
  exit: string[];
}

const sameRect = (a?: Rect, b?: Rect) => a === b || (!!a && !!b && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h);

/** `prev` = the previous scene's nodes by key. Kept keys are never re-created: one key is one primitive (contract). */
export function diffScene(prev: ReadonlyMap<string, SceneNode>, next: Scene): SceneDiff {
  const out: SceneDiff = { enter: [], update: [], exit: [] };
  const keys = new Set<string>();
  for (const node of next.nodes) {
    keys.add(node.key);
    const old = prev.get(node.key);
    if (!old) {
      out.enter.push(node);
      continue;
    }
    const props: Props = {};
    for (const [k, v] of Object.entries(node.props)) if (old.props[k] !== v) props[k] = v;
    // Core drops `selectionEnd` when the selection ends (-1 there): the host must hear it, a missing prop keeps its value.
    if ('selectionEnd' in old.props && !('selectionEnd' in node.props)) props.selectionEnd = -1;
    const moved = !sameRect(old.rect, node.rect) || !sameRect(old.clip, node.clip) || old.z !== node.z || old.rotate !== node.rotate;
    if (moved || Object.keys(props).length) out.update.push({ node, props });
  }
  for (const key of prev.keys()) if (!keys.has(key)) out.exit.push(key);
  return out;
}

/**
 * `r` (CSS px) in device px with both edges rounded: x0 = round(x·dpr), x1 = round((x + w)·dpr). Rects that share
 * an edge share it after snapping too, so a fractional dpr leaves no seam and no overlap between them.
 */
export function snap({ x, y, w, h }: Rect, dpr: number): Rect {
  const x0 = Math.round(x * dpr);
  const y0 = Math.round(y * dpr);
  return { x: x0, y: y0, w: Math.round((x + w) * dpr) - x0, h: Math.round((y + h) * dpr) - y0 };
}

/**
 * Artboard-to-canvas matrix `[xx, xy, yx, yy, tx, ty]` (Rive Mat2D: x' = xx·x + yx·y + tx, y' = xy·x + yy·y + ty)
 * for the device-px rect `d` (`snap`). The artboard is `d.w/dpr` × `d.h/dpr` CSS px (Fit.layout), scaled by `dpr`,
 * turned `rotate` radians clockwise (y down) around the rect center. Unturned, it covers `d` exactly (a text-only
 * artboard is laid out a little wider, `size` in index.ts: its origin is the same).
 */
export function nodeMatrix(d: Rect, rotate: number, dpr: number): [number, number, number, number, number, number] {
  const cos = Math.cos(rotate);
  const sin = Math.sin(rotate);
  const tx = d.x + (d.w - cos * d.w + sin * d.h) / 2;
  const ty = d.y + (d.h - sin * d.w - cos * d.h) / 2;
  return [cos * dpr, sin * dpr, -sin * dpr, cos * dpr, tx, ty];
}

/** Inverse of `nodeMatrix`: canvas device px (`x`, `y`) to artboard px of the node drawn in `d`. */
export function toLocal(d: Rect, rotate: number, dpr: number, x: number, y: number): { x: number; y: number } {
  const [, , , , tx, ty] = nodeMatrix(d, rotate, dpr);
  const cos = Math.cos(rotate);
  const sin = Math.sin(rotate);
  const u = (x - tx) / dpr;
  const v = (y - ty) / dpr;
  return { x: cos * u + sin * v, y: cos * v - sin * u };
}

/** Axis-aligned bounds of `r` turned `rotate` radians around its center. */
export function turnedBounds(r: Rect, rotate: number): Rect {
  const cos = Math.abs(Math.cos(rotate));
  const sin = Math.abs(Math.sin(rotate));
  const w = cos * r.w + sin * r.h;
  const h = sin * r.w + cos * r.h;
  return { x: r.x + (r.w - w) / 2, y: r.y + (r.h - h) / 2, w, h };
}

export const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
