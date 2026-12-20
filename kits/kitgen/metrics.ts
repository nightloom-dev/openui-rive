// <kit>.metrics.json: what the kit's text needs for Kit.measure and the Input caret (host) and the kit stub (tests),
// read from the same TrueType font the .riv embeds. Width of a line = sum(shaped(advances[ch] ?? fallback))
// * size / 2048: the runtime shapes at 2048 units per em; `shaped` is its scaling of a font unit to that grid
// (src/modules/web/kit/measure.ts).
// Height of n lines = firstLine + (n - 1) * lineHeight, as rive-runtime d729d2a3 lays out a style with a fixed
// lineHeight L (src/text/line_breaker.cpp GlyphLine::ComputeLineSpacing; Text::measure = bottom of the last line):
// the first baseline sits at the font's real ascent, size * A / upm, each line then reaches L * D / (A + D) below
// its baseline, and the next baseline is L further down. A = ascender, D = |descender|. So
// firstLine = size * A / upm + L * D / (A + D). paragraphSpacing (0 in our kits) is added between paragraphs.
// ponytail: no kerning — Noto Sans keeps it in GPOS only, so measured widths run wide: up to 3.9% on capitals
// against HarfBuzz; parse GPOS PairPos if layout needs it.

export type TextStyle = { size: number; lineHeight: number };
/** px; firstLine = height of one line, see the formula above. */
export type StyleMetrics = TextStyle & { firstLine: number };
export type Metrics = {
  font: string;
  unitsPerEm: number;
  ascender: number;
  descender: number;
  /** Advance width in font units per character the font has: printable ASCII, Latin-1, Cyrillic, General Punctuation,
   *  arrows, math operators, shapes and dingbats. */
  advances: Record<string, number>;
  /** Advance for characters not listed: the widest one, so measure errs wide. */
  fallback: number;
  /** Advance of glyph 0 (.notdef), the box the runtime draws for a character the font lacks. */
  notdef: number;
  /** Text.style values (h1…code) and primitives with text runs (Button, …). */
  styles: Record<string, StyleMetrics>;
  /** Present when the kit has a monospace font for style `code`: that font's own advances; `styles.code` is from it. */
  code?: { font: string; unitsPerEm: number; advances: Record<string, number>; fallback: number; notdef: number };
};

// The last five: the symbols a host replaces when a font lacks them (src/modules/web/kit/glyphs.ts) and the arrowheads
// it replaces some of them with, so a font that has them says so.
export const RANGES = [[0x20, 0x7e], [0xa0, 0xff], [0x400, 0x4ff], [0x2010, 0x2027],
  [0x2c2, 0x2c5], [0x2190, 0x21ff], [0x2200, 0x22ff], [0x25a0, 0x25ff], [0x2600, 0x27ff]] as const;

/** What a kit's own font must have (ADR-0016): ASCII, Latin-1 (no soft hyphen), Russian Cyrillic with Ё/ё, the
 *  punctuation of running text, and what the kit draws itself (the Select chevron U+02C5) or a host substitutes
 *  (src/modules/web/kit/glyphs.ts: ˄ ˅ ‣). The rest of RANGES is optional. */
export const REQUIRED = [[0x20, 0x7e], [0xa0, 0xac], [0xae, 0xff], [0x401, 0x401], [0x410, 0x44f], [0x451, 0x451],
  [0x2c2, 0x2c5], [0x2013, 0x2014], [0x2018, 0x2019], [0x201c, 0x201d], [0x2026, 0x2026], [0x2023, 0x2023]] as const;

/** Throws with the font name and the first missing range when `m` lacks a REQUIRED character. */
export function checkCoverage(m: Metrics, required: readonly (readonly [number, number])[] = REQUIRED): void {
  for (const [from, to] of required) {
    for (let cp = from; cp <= to; cp++) {
      if (!(String.fromCodePoint(cp) in m.advances)) {
        throw new Error(`font ${m.font} has no glyph U+${cp.toString(16).toUpperCase().padStart(4, '0')} in required range `
          + `U+${from.toString(16).toUpperCase().padStart(4, '0')}..U+${to.toString(16).toUpperCase().padStart(4, '0')}`);
      }
    }
  }
}

/** `base` with style `code` taken from the monospace font `mono` (ADR-0016). */
export function withMono(base: Metrics, mono: Uint8Array, name: string, code: TextStyle): Metrics {
  const m = fontMetrics(mono, name, { code });
  // Code is text: neither the chevron (U+02C2..02C5, Select) nor ‣ (U+2023, a host substitution) is needed from the monospace face.
  checkCoverage(m, REQUIRED.filter(([from]) => from !== 0x2c2 && from !== 0x2023));
  const { font, unitsPerEm, advances, fallback, notdef } = m;
  return { ...base, styles: { ...base.styles, code: m.styles.code! }, code: { font, unitsPerEm, advances, fallback, notdef } };
}

export function fontMetrics(font: Uint8Array, name: string, styles: Record<string, TextStyle>): Metrics {
  const v = new DataView(font.buffer, font.byteOffset, font.byteLength);
  const tables = new Map<string, number>();
  for (let i = 0, n = v.getUint16(4); i < n; i++) {
    const rec = 12 + 16 * i;
    tables.set(String.fromCharCode(...font.subarray(rec, rec + 4)), v.getUint32(rec + 8));
  }
  const table = (tag: string) => {
    const at = tables.get(tag);
    if (at === undefined) throw new Error(`font has no ${tag} table`);
    return at;
  };
  const head = table('head');
  const hhea = table('hhea');
  const hmtx = table('hmtx');
  const longMetrics = v.getUint16(hhea + 34);
  const advance = (glyph: number) => v.getUint16(hmtx + 4 * Math.min(glyph, longMetrics - 1));
  const glyphOf = cmap4(v, table('cmap'));

  const advances: Record<string, number> = {};
  for (const [from, to] of RANGES) {
    for (let cp = from; cp <= to; cp++) {
      const g = glyphOf(cp);
      if (g) advances[String.fromCodePoint(cp)] = advance(g);
    }
  }
  const unitsPerEm = v.getUint16(head + 18);
  const ascender = v.getInt16(hhea + 4);
  const descender = v.getInt16(hhea + 6);
  const below = -descender / (ascender - descender);
  const round = (x: number) => Math.round(x * 1e4) / 1e4;
  return {
    font: name,
    unitsPerEm,
    ascender,
    descender,
    advances,
    fallback: Math.max(...Object.values(advances)),
    notdef: advance(0),
    styles: Object.fromEntries(Object.entries(styles).map(([k, s]) => [k,
      { ...s, firstLine: round((s.size * ascender) / unitsPerEm + s.lineHeight * below) }])),
  };
}

/** Glyph lookup from the Windows Unicode BMP cmap subtable (platform 3, encoding 1, format 4). 0 = no glyph. */
function cmap4(v: DataView, cmap: number): (cp: number) => number {
  let sub = -1;
  for (let i = 0, n = v.getUint16(cmap + 2); i < n; i++) {
    const rec = cmap + 4 + 8 * i;
    if (v.getUint16(rec) === 3 && v.getUint16(rec + 2) === 1) sub = cmap + v.getUint32(rec + 4);
  }
  if (sub < 0 || v.getUint16(sub) !== 4) throw new Error('font has no format 4 Unicode cmap');
  const segs = v.getUint16(sub + 6) / 2;
  const ends = sub + 14;
  const starts = ends + 2 * segs + 2;
  const deltas = starts + 2 * segs;
  const rangeOffsets = deltas + 2 * segs;
  return (cp) => {
    for (let i = 0; i < segs; i++) {
      if (cp > v.getUint16(ends + 2 * i)) continue;
      const start = v.getUint16(starts + 2 * i);
      if (cp < start) return 0;
      const delta = v.getUint16(deltas + 2 * i);
      const ro = v.getUint16(rangeOffsets + 2 * i);
      if (ro === 0) return (cp + delta) & 0xffff;
      const g = v.getUint16(rangeOffsets + 2 * i + ro + 2 * (cp - start));
      return g === 0 ? 0 : (g + delta) & 0xffff;
    }
    return 0;
  };
}
