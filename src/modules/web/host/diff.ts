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
    const moved = !sameRect(old.rect, node.rect) || !sameRect(old.clip, node.clip) || old.z !== node.z || old.rotate !== node.rotate;
    if (moved || Object.keys(props).length) out.update.push({ node, props });
  }
  for (const key of prev.keys()) if (!keys.has(key)) out.exit.push(key);
  return out;
}

/**
 * Artboard-to-canvas matrix `[xx, xy, yx, yy, tx, ty]` (Rive Mat2D: x' = xx·x + yx·y + tx, y' = xy·x + yy·y + ty).
 * The artboard is sized to the rect in CSS px (Fit.layout), scaled by `dpr`, turned `rotate` radians clockwise
 * (y down) around the rect center; the offset is snapped to a device pixel.
 */
export function nodeMatrix({ x, y, w, h }: Rect, rotate: number, dpr: number): [number, number, number, number, number, number] {
  const c = Math.cos(rotate) * dpr;
  const s = Math.sin(rotate) * dpr;
  const cx = w / 2;
  const cy = h / 2;
  return [c, s, -s, c, Math.round((x + cx) * dpr - c * cx + s * cy), Math.round((y + cy) * dpr - s * cx - c * cy)];
}
