// Regenerates every kit: `npm run kitgen`. Each kit writes <out>.riv, <out>.manifest.json, <out>.metrics.json.
// tests/kits/kitgen.test.ts checks that the committed files equal this output byte for byte.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buttonKit, type KitOutput } from './button.ts';
import { editorialKit, themeKit } from './editorial.ts';
import { componentFiles } from './components.ts';
import { iconTable } from './icons.ts';
import { THEMES } from './themes.ts';

export const FONT = new URL('./fonts/NotoSans-Regular.ttf', import.meta.url);

/** `Theme.font.file` → its URL under fonts/. */
export const themeFont = (file: string) => new URL(`./fonts/${file}`, import.meta.url);

export const KITS: { out: URL; build: (font: Uint8Array) => KitOutput }[] = [
  { out: new URL('../../playground/probe/gen/button', import.meta.url), build: buttonKit },
  { out: new URL('../editorial', import.meta.url), build: editorialKit },
  ...Object.entries(THEMES).map(([name, theme]) => ({ out: new URL(`../${name}`, import.meta.url),
    build: (font: Uint8Array) => themeKit(theme, theme.font ? readFileSync(themeFont(theme.font.file)) : font,
      theme.mono ? readFileSync(themeFont(theme.mono.file)) : undefined) })),
];

/** Path → bytes of everything the kits write. */
export function kitFiles(): Map<string, Uint8Array> {
  const font = readFileSync(FONT);
  const files = new Map<string, Uint8Array>();
  const json = (v: unknown) => new TextEncoder().encode(`${JSON.stringify(v, null, 2)}\n`);
  for (const { out, build } of KITS) {
    const kit = build(font);
    const base = fileURLToPath(out);
    files.set(`${base}.riv`, kit.riv);
    files.set(`${base}.manifest.json`, json(kit.manifest));
    files.set(`${base}.metrics.json`, json(kit.metrics));
    if ('Icon' in kit.manifest.artboards) files.set(`${base}.icons.json`, json(iconTable()));
  }
  for (const [file, bytes] of componentFiles(font, new URL('../components/', import.meta.url))) files.set(file, bytes);
  return files;
}

if (import.meta.main) {
  for (const [file, bytes] of kitFiles()) {
    writeFileSync(file, bytes);
    console.log(`wrote ${file} (${bytes.length} bytes)`);
  }
}
