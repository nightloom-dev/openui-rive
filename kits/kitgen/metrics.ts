// <kit>.metrics.json: what the kit's text needs for Kit.measure and the Input caret (host) and the kit stub (tests),
// read from the same TrueType font the .riv embeds. Width of a line = sum(shaped(advances[ch] ?? fallback))
// * size / 2048: the runtime shapes at 2048 units per em; `shaped` is its scaling of a font unit to that grid
// (src/modules/web/kit/measure.ts).
// Height of n lines = firstLine + (n - 1) * lineHeight, as rive-runtime d729d2a3 lays out a style with a fixed
// lineHeight L (src/text/line_breaker.cpp GlyphLine::ComputeLineSpacing; Text::measure = bottom of the last line):
// the first baseline sits at the font's real ascent, size * A / upm, each line then reaches L * D / (A + D) below
// its baseline, and the next baseline is L further down. A = ascender, D = |descender|. So
// firstLine = size * A / upm + L * D / (A + D). paragraphSpacing (0 in our kits) is added between paragraphs.
// Kerning: Noto Sans keeps it in GPOS only. `kerning` holds the PairPos x-advance of each pair of listed characters
// (font units); only the Input caret (runWidth) applies it, Kit.measure stays an upper bound.
// ponytail: GPOS 'kern' feature of every script, lookups 2 (PairPos 1 and 2) and 9 (extension) only; no contextual
// or mark positioning, no ligatures: pairs of the characters in RANGES.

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
  /** GPOS pair adjustment in font units for the two-character key ("AV": -80); only nonzero pairs. */
  kerning: Record<string, number>;
  /** Advance for characters not listed: the widest one, so measure errs wide. */
  fallback: number;
  /** Advance of glyph 0 (.notdef), the box the runtime draws for a character the font lacks. */
  notdef: number;
  /** Text.style values (h1…code) and primitives with text runs (Button, …). */
  styles: Record<string, StyleMetrics>;
  /** Present when the kit has a monospace font for style `code`: that font's own advances; `styles.code` is from it. */
  code?: { font: string; unitsPerEm: number; advances: Record<string, number>; kerning: Record<string, number>; fallback: number;
    notdef: number };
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
  const { font, unitsPerEm, advances, kerning, fallback, notdef } = m;
  return { ...base, styles: { ...base.styles, code: m.styles.code! }, code: { font, unitsPerEm, advances, kerning, fallback, notdef } };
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
  const glyphs = new Map<string, number>();
  for (const [from, to] of RANGES) {
    for (let cp = from; cp <= to; cp++) {
      const g = glyphOf(cp);
      if (g) { advances[String.fromCodePoint(cp)] = advance(g); glyphs.set(String.fromCodePoint(cp), g); }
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
    kerning: tables.has('GPOS') ? kernPairs(v, table('GPOS'), glyphs) : {},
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

const u16 = (v: DataView, at: number) => v.getUint16(at);

/** Glyph ids of a Coverage table → index (format 1 list, format 2 ranges). */
function coverage(v: DataView, at: number): Map<number, number> {
  const out = new Map<number, number>();
  const n = u16(v, at + 2);
  if (u16(v, at) === 1) for (let i = 0; i < n; i++) out.set(u16(v, at + 4 + 2 * i), i);
  else for (let i = 0; i < n; i++) {
    const r = at + 4 + 6 * i;
    for (let g = u16(v, r), end = u16(v, r + 2), idx = u16(v, r + 4); g <= end; g++) out.set(g, idx++);
  }
  return out;
}

/** Glyph id → class of a ClassDef table (unlisted glyphs: class 0). */
function classDef(v: DataView, at: number): (g: number) => number {
  const out = new Map<number, number>();
  const n = u16(v, at + (u16(v, at) === 1 ? 4 : 2));
  if (u16(v, at) === 1) for (let i = 0, g0 = u16(v, at + 2); i < n; i++) out.set(g0 + i, u16(v, at + 6 + 2 * i));
  else for (let i = 0; i < n; i++) {
    const r = at + 4 + 6 * i;
    for (let g = u16(v, r), end = u16(v, r + 2); g <= end; g++) out.set(g, u16(v, r + 4));
  }
  return (g) => out.get(g) ?? 0;
}

/** x-advance adjustment of the first glyph of a pair by the PairPos subtable at `at`; undefined: it says nothing
 *  about this pair (first glyph not covered, or format 1 without the pair). */
function pairPos(v: DataView, at: number): (a: number, b: number) => number | undefined {
  const format = u16(v, at);
  const cov = coverage(v, at + u16(v, at + 2));
  const vf1 = u16(v, at + 4);
  const vf2 = u16(v, at + 6);
  const bits = (f: number) => { let n = 0; for (; f; f &= f - 1) n++; return n; };
  const size1 = 2 * bits(vf1);
  const recSize = size1 + 2 * bits(vf2);
  // XAdvance is bit 2 of the value record, after XPlacement and YPlacement when present.
  const xAdvanceAt = 2 * bits(vf1 & 3);
  const xAdvance = (rec: number) => (vf1 & 4 ? v.getInt16(rec + xAdvanceAt) : 0);
  if (format === 1) {
    return (a, b) => {
      const i = cov.get(a);
      if (i === undefined) return undefined;
      const set = at + u16(v, at + 10 + 2 * i);
      for (let k = 0, n = u16(v, set); k < n; k++) {
        const rec = set + 2 + k * (2 + recSize);
        if (u16(v, rec) === b) return xAdvance(rec + 2);
      }
      return undefined;
    };
  }
  if (format !== 2) return () => undefined;
  const class1 = classDef(v, at + u16(v, at + 8));
  const class2 = classDef(v, at + u16(v, at + 10));
  const n2 = u16(v, at + 14);
  return (a, b) => (cov.has(a) ? xAdvance(at + 16 + (class1(a) * n2 + class2(b)) * recSize) : undefined);
}

/** Nonzero pair adjustments of the GPOS 'kern' lookups for the characters in `glyphs`, keyed by the two characters. */
function kernPairs(v: DataView, gpos: number, glyphs: Map<string, number>): Record<string, number> {
  const featureList = gpos + u16(v, gpos + 6);
  const lookupList = gpos + u16(v, gpos + 8);
  const lookups = new Set<number>();
  for (let i = 0, n = u16(v, featureList); i < n; i++) {
    const rec = featureList + 2 + 6 * i;
    if (String.fromCharCode(v.getUint8(rec), v.getUint8(rec + 1), v.getUint8(rec + 2), v.getUint8(rec + 3)) !== 'kern') continue;
    const feature = featureList + u16(v, rec + 4);
    for (let k = 0, m = u16(v, feature + 2); k < m; k++) lookups.add(u16(v, feature + 4 + 2 * k));
  }
  const passes: ((a: number, b: number) => number | undefined)[][] = [];
  for (const index of [...lookups].sort((a, b) => a - b)) {
    const lookup = lookupList + u16(v, lookupList + 2 + 2 * index);
    const type = u16(v, lookup);
    const subs: ((a: number, b: number) => number | undefined)[] = [];
    for (let k = 0, n = u16(v, lookup + 4); k < n; k++) {
      let sub = lookup + u16(v, lookup + 6 + 2 * k);
      let t = type;
      if (type === 9) { t = u16(v, sub + 2); sub += v.getUint32(sub + 4); }
      if (t === 2) subs.push(pairPos(v, sub));
    }
    if (subs.length) passes.push(subs);
  }
  const out: Record<string, number> = {};
  for (const [a, ga] of glyphs) {
    for (const [b, gb] of glyphs) {
      let sum = 0;
      // A lookup applies its first subtable that has an answer for the pair; lookups add up.
      for (const subs of passes) for (const sub of subs) { const x = sub(ga, gb); if (x !== undefined) { sum += x; break; } }
      if (sum) out[a + b] = sum;
    }
  }
  return out;
}
