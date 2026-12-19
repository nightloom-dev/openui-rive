// Characters the kit font has no glyph for come out as empty boxes, and the shipped kits' font (Noto Sans) has no
// arrows, shapes, check marks or math operators, which models write all the time. The common ones are replaced by what
// the font does have. A character the kit's metrics list in `advances` is the kit's own and stays.
// ponytail: a fixed table. Any other missing character (emoji) still draws the box, and an Input's caret stands past
// it (the metrics' fallback advance is the widest of the listed characters, about twice the box). Upgrade: a symbols
// font through the runtime's setFallbackFontCallback.
const SUBSTITUTES: Record<string, string> = {
  '→': '->', '←': '<-', '↔': '<->', '⇒': '=>', '⇐': '<=', '⟶': '->', '➔': '->', '➜': '->',
  '↑': '˄', '↓': '˅', '▲': '˄', '▼': '˅', '▶': '‣', '►': '‣', '▸': '‣', '◀': '<', '◄': '<', '◂': '<',
  '−': '-', '≈': '~', '≠': '!=', '≤': '<=', '≥': '>=',
  '✓': '+', '✔': '+', '✗': '×', '✘': '×', '✕': '×', '✖': '×',
  '●': '•', '■': '•', '▪': '•', '★': '*', '☆': '·',
};

/** `text` as the kit can draw it. `advances`: the characters the kit's font has (metrics.json). */
export function createDrawable(advances: Record<string, number>): (text: string) => string {
  const swap = new Map(Object.entries(SUBSTITUTES).filter(([ch]) => !Object.hasOwn(advances, ch)));
  if (!swap.size) return (text) => text;
  // U+FE0F after a symbol asks for its emoji form; it goes with the symbol.
  const missing = new RegExp(`[${[...swap.keys()].join('')}]\\uFE0F?`, 'gu');
  return (text) => text.replace(missing, (m) => swap.get(String.fromCodePoint(m.codePointAt(0)!))!);
}
