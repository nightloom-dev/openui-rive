// Which components of the library a program calls: `Name(` outside strings and comments (`//`, `#`), names the library knows.
// ponytail: a regex, not the parser; a call spelled across a line break or inside a template is not seen. Fine for the gallery.
export function coverage(program: string, components: string[]) {
  const known = new Set(components);
  const calls = program.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|(?:\/\/|#)[^\n]*/g, ' ').matchAll(/\b([A-Z][A-Za-z0-9]*)\s*\(/g);
  const used = [...new Set([...calls].map((m) => m[1]!).filter((n) => known.has(n)))];
  return { used, missing: components.filter((c) => !used.includes(c)), total: components.length };
}

export const statusLine = (used: number, total: number, errors: number) =>
  `${used} of ${total} library components used by the gallery program (spec/openui-library.json) · errors: ${errors}`;
