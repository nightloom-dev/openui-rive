// Characters the kit font has no glyph for come out as empty boxes, and the shipped kits' font (Noto Sans) has no
// arrows, shapes, check marks or math operators, which models write all the time. The common ones are replaced by what
// the font does have. A character the kit's metrics list in `advances` is the kit's own and stays.
// ponytail: a fixed table. Any other missing character (emoji, U+2B06/2B07) still draws the box, and an Input's caret
// stands past it (the metrics' fallback advance is the widest of the listed characters, about twice the box). A
// replacement the kit's font lacks too is not applied. Upgrade: a symbols font through setFallbackFontCallback (ADR).
// Every key lies in kitgen's RANGES (tests/web/kit.test.ts), so a font that has the character says so in its metrics.
export const SUBSTITUTES: Record<string, string> = {
  '→': '->', '←': '<-', '↔': '<->', '⇒': '=>', '⇐': '<=', '⟶': '->', '➔': '->', '➜': '->',
  '↑': '˄', '↓': '˅', '▲': '˄', '▼': '˅', '▶': '‣', '►': '‣', '▸': '‣', '◀': '<', '◄': '<', '◂': '<',
  '−': '-', '≈': '~', '≠': '!=', '≤': '<=', '≥': '>=',
  '✓': '+', '✔': '+', '✗': '×', '✘': '×', '✕': '×', '✖': '×',
  '●': '•', '■': '•', '▪': '•', '★': '*', '☆': '·',
  '✅': '+', '❌': '×', '⚠': '!', '↗': '˄', '↘': '˅', '↖': '˄', '↙': '˅', '○': 'o', '◆': '•', '◇': '·', '△': '˄', '▽': '˅',
  '∞': 'inf',
};

/** `text` as the kit can draw it. `advances`: the characters the kit's font has (metrics.json). */
export function createDrawable(advances: Record<string, number>): (text: string) => string {
  const swap = new Map(Object.entries(SUBSTITUTES).filter(([ch, to]) =>
    !Object.hasOwn(advances, ch) && [...to].every((c) => Object.hasOwn(advances, c))));
  if (!swap.size) return (text) => text;
  // U+FE0E/U+FE0F after a symbol picks its text or emoji form; it goes with the symbol.
  const missing = new RegExp(`[${[...swap.keys()].join('')}][\\uFE0E\\uFE0F]?`, 'gu');
  return (text) => text.replace(missing, (m) => swap.get(String.fromCodePoint(m.codePointAt(0)!))!);
}
