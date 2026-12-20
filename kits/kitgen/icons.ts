// The icon font of every kit (Lucide subset, ADR-0016) and the table icon name → glyph that goes next to each kit
// as <kit>.icons.json. The artboard `Icon` shows one glyph; the host maps the name.
import { readFileSync } from 'node:fs';

export const ICON_FONT = new URL('./fonts/lucide/lucide.ttf', import.meta.url);
/** Name of the glyph an unknown icon name falls back to. */
export const NEUTRAL = 'circle-help';

/** `{ neutral, names }`: glyph characters (one private use code point each), sorted by name. */
export function iconTable(): { neutral: string; names: Record<string, string> } {
  const codes = JSON.parse(readFileSync(new URL('./fonts/lucide/icons.json', import.meta.url), 'utf8')) as Record<string, number>;
  const glyph = (name: string) => String.fromCodePoint(codes[name] ?? fail(`icons.json has no ${name}`));
  return { neutral: glyph(NEUTRAL), names: Object.fromEntries(Object.keys(codes).sort().map((n) => [n, glyph(n)])) };
}

function fail(msg: string): never {
  throw new Error(msg);
}
