// Regenerates every kit: `npm run kitgen`. Each kit writes <out>.riv, <out>.manifest.json, <out>.metrics.json.
// tests/kits/kitgen.test.ts checks that the committed files equal this output byte for byte.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buttonKit, type KitOutput } from './button.ts';
import { editorialKit } from './editorial.ts';

export const FONT = new URL('./fonts/NotoSans-Regular.ttf', import.meta.url);

export const KITS: { out: URL; build: (font: Uint8Array) => KitOutput }[] = [
  { out: new URL('../../playground/probe/gen/button', import.meta.url), build: buttonKit },
  { out: new URL('../editorial-wip', import.meta.url), build: editorialKit },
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
  }
  return files;
}

if (import.meta.main) {
  for (const [file, bytes] of kitFiles()) {
    writeFileSync(file, bytes);
    console.log(`wrote ${file} (${bytes.length} bytes)`);
  }
}
