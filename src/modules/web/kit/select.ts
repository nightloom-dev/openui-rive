import type { Primitive } from '../../../contracts';

export type Source = 'active' | 'base';
export interface Pick { source: Source; artboard: Primitive }

/** Active kit -> base kit -> `Fallback` (active, then base) -> null (skip the node). Unknown artboards never match. */
export function pickArtboard(primitive: Primitive, active: ReadonlySet<string>, base: ReadonlySet<string>): Pick | null {
  // KIT.md: without its own artboard an Icon stays empty (Fallback would draw its caption, not a glyph).
  for (const name of primitive === 'Icon' ? [primitive] : [primitive, 'Fallback'] as const) {
    if (active.has(name)) return { source: 'active', artboard: name };
    if (base.has(name)) return { source: 'base', artboard: name };
  }
  return null;
}
