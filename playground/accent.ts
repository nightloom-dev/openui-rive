// Shell accent (docs/design/studio/README.md): hue and chroma of the active kit's main data colour, lightness is the shell's own.
import type { KitTokens } from '../src/contracts';

/** ARGB (0xAARRGGBB, as the Rive colour property gives it) to OKLCH: hue in degrees, chroma. */
export function oklchOf(argb: number): { h: number; c: number } {
  const lin = (v: number) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  const [r, g, b] = [(argb >>> 16) & 255, (argb >>> 8) & 255, argb & 255].map(lin) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { h: ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360, c: Math.hypot(a, bb) };
}

/** Hue and chroma of the shell accent: from `chart[0]`, else from `bg`; a kit with neither gives none (the accent stays). */
export const accentOf = (tokens: Pick<KitTokens, 'chart' | 'bg'>) => {
  const argb = tokens.chart?.[0] ?? tokens.bg;
  return argb === undefined ? undefined : oklchOf(argb);
};
