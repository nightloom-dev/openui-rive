/** Word reveal: the first `floor(words × reveal)` words of `text`, preserving whitespace. */
const WORD = /\s*\S+/g;

export const wordCount = (text: string): number => text.match(WORD)?.length ?? 0;

export function revealWords(text: string, reveal: number): string {
  if (reveal >= 1) return text;
  return (text.match(WORD) ?? []).slice(0, Math.floor(wordCount(text) * Math.max(reveal, 0))).join('');
}
