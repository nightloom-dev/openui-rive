// Drawing effects for kit code (ADR-0021): shadows, inner shadows, glow, gradient fills and strokes, dashed strokes.
// Each helper adds objects to a RivFile under a parent that takes a Shape (an Artboard or a LayoutComponent).
import { CLOCKWISE, RivFile } from './riv.ts';

/** A solid color (0xAARRGGBB) or a gradient: `from` and `to` in the Shape's space (radial: center, edge point);
 * `opacity` 0..1 (1 when not set). */
export type Paint = number | { kind: 'linear' | 'radial'; from: [number, number]; to: [number, number];
  stops: [position: number, color: number][]; opacity?: number };

/** The geometry of a Shape, added under it. */
export type Geometry = (f: RivFile, shape: number) => void;

export const rectangle = (width: number, height: number, radius: number | [number, number, number, number] = 0): Geometry =>
  (f, parentId) => {
    const [tl, tr, br, bl] = typeof radius === 'number' ? [radius, radius, radius, radius] : radius;
    f.add('Rectangle', { parentId, width, height, originX: 0, originY: 0, linkCornerRadius: false,
      cornerRadiusTL: tl, cornerRadiusTR: tr, cornerRadiusBR: br, cornerRadiusBL: bl });
  };

export const ellipse = (width: number, height: number): Geometry => (f, parentId) => {
  f.add('Ellipse', { parentId, width, height, originX: 0, originY: 0 });
};

/** Solid color or gradient (with its stops) under a Fill or Stroke. */
export function paintInto(f: RivFile, parentId: number, paint: Paint) {
  if (typeof paint === 'number') return void f.add('SolidColor', { parentId, colorValue: paint });
  const [startX, startY] = paint.from;
  const [endX, endY] = paint.to;
  const { opacity } = paint;
  const g = f.add(paint.kind === 'linear' ? 'LinearGradient' : 'RadialGradient', { parentId, startX, startY, endX, endY,
    ...(opacity === undefined ? {} : { opacity }) });
  for (const [position, colorValue] of paint.stops) f.add('GradientStop', { parentId: g, colorValue, position });
}

export type Blur = { strength: number; x?: number; y?: number; inner?: boolean };

const feather = (f: RivFile, parentId: number, { strength, x = 0, y = 0, inner = false }: Blur) =>
  f.add('Feather', { parentId, strength, offsetX: x, offsetY: y, inner });

/** A Fill of `parentId` with `paint`, blurred when `blur` is set. On a LayoutComponent it paints the layout's own
 * rounded rect at whatever size the layout gets: a shadow or inner shadow that follows the layout. Paints draw in the
 * order they are added. */
export function paintFill(f: RivFile, parentId: number, paint: Paint, blur?: Blur): number {
  const fill = f.add('Fill', blur ? { parentId, fillRule: CLOCKWISE } : { parentId });
  paintInto(f, fill, paint);
  if (blur) feather(f, fill, blur);
  return fill;
}

/** A Shape of `geometry` at (x, y) in `parentId`, filled with `paint`, blurred when `blur` is set: then by the clockwise
 * rule, the only one the runtime draws a Feather by (Rectangle and Ellipse run clockwise). */
export function filled(f: RivFile, parentId: number, geometry: Geometry, paint: Paint,
  at: { x?: number; y?: number } = {}, blur?: Blur): number {
  const shape = f.add('Shape', { parentId, x: at.x ?? 0, y: at.y ?? 0 });
  geometry(f, shape);
  paintFill(f, shape, paint, blur);
  return shape;
}

/** A Fill of a LayoutComponent's own (rounded) box in `paint`: unlike a Shape of fixed geometry, it keeps the size the
 *  host gives the artboard (a gradient's points are in the layout's space, from its top left corner). */
export function layoutFill(f: RivFile, layoutId: number, paint: Paint) {
  paintInto(f, f.add('Fill', { parentId: layoutId }), paint);
}

/** An outline of `geometry` with `paint`; `dash` = [dash, gap, ...] lengths in px; `blur` blurs it. */
export function stroked(f: RivFile, parentId: number, geometry: Geometry, paint: Paint, thickness: number,
  opts: { x?: number; y?: number; dash?: number[]; dashOffset?: number; blur?: Blur } = {}): number {
  const shape = f.add('Shape', { parentId, x: opts.x ?? 0, y: opts.y ?? 0 });
  geometry(f, shape);
  const stroke = f.add('Stroke', { parentId: shape, thickness });
  paintInto(f, stroke, paint);
  if (opts.dash) dashed(f, stroke, opts.dash, opts.dashOffset);
  if (opts.blur) feather(f, stroke, opts.blur);
  return shape;
}

/** Dashes any Stroke (a layout's too): `dash` = [dash, gap, ...] lengths in px. Returns the DashPath, whose `offset`
 * an animation may key (a crawling outline). */
export function dashed(f: RivFile, stroke: number, dash: number[], offset = 0): number {
  const dashes = f.add('DashPath', { parentId: stroke, offset, offsetIsPercentage: false });
  for (const length of dash) f.add('Dash', { parentId: dashes, length, lengthIsPercentage: false });
  return dashes;
}

/** A shadow: a copy of the shape in `color`, blurred by `blur` and moved by (dx, dy). Add it before the shape. */
export const shadow = (f: RivFile, parentId: number, geometry: Geometry, color: number,
  { blur, dx = 0, dy = 0, at }: { blur: number; dx?: number; dy?: number; at?: { x?: number; y?: number } }) =>
  filled(f, parentId, geometry, color, at, { strength: blur, x: dx, y: dy });

/** A glow: a shadow without offset, around the shape. */
export const glow = (f: RivFile, parentId: number, geometry: Geometry, color: number, blur: number,
  at?: { x?: number; y?: number }) => shadow(f, parentId, geometry, color, { blur, at });

/** An inner shadow: the blur lies inside the shape, moved by (dx, dy). Add it after the shape's own fill. */
export const innerShadow = (f: RivFile, parentId: number, geometry: Geometry, color: number,
  { blur, dx = 0, dy = 0, at }: { blur: number; dx?: number; dy?: number; at?: { x?: number; y?: number } }) =>
  filled(f, parentId, geometry, color, at, { strength: blur, x: dx, y: dy, inner: true });

/** Clips the drawables of `parentId` (its Shapes and their siblings) to a Shape of `geometry`. */
export function clipped(f: RivFile, parentId: number, geometry: Geometry, at: { x?: number; y?: number } = {}) {
  const source = f.add('Shape', { parentId, x: at.x ?? 0, y: at.y ?? 0 });
  geometry(f, source);
  f.add('ClippingShape', { parentId, sourceId: source, fillRule: 0, isVisible: true });
  return source;
}
