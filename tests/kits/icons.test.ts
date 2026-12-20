import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { iconTable } from '../../kits/kitgen/icons.ts';
import { openArtboard, riveNode } from './rive-node.ts';

const read = (name: string) => new Uint8Array(readFileSync(new URL(`../../kits/${name}`, import.meta.url)));
const KITS = ['editorial', 'arcade', 'blueprint', 'hud'];
const table = iconTable();

describe('icon table', () => {
  it('known name → its own glyph, the neutral glyph is circle-help, an unknown name has none', () => {
    expect(Object.keys(table.names).length).toBeGreaterThanOrEqual(120);
    expect(table.names['arrow-right']).not.toBe(table.names.check);
    expect(table.names['circle-help']).toBe(table.neutral);
    expect(table.names['no-such-icon']).toBeUndefined();
  });

  it('every glyph is in the committed font subset (cmap lookup of the TrueType file)', () => {
    const font = readFileSync(new URL('../../kits/kitgen/fonts/lucide/lucide.ttf', import.meta.url));
    const v = new DataView(font.buffer, font.byteOffset, font.byteLength);
    // Format 4 cmap (platform 3, encoding 1): collect every code point the font maps.
    let at = 0;
    for (let i = 0, n = v.getUint16(4); i < n; i++) if (String.fromCharCode(...font.subarray(12 + 16 * i, 16 + 16 * i)) === 'cmap') at = v.getUint32(20 + 16 * i);
    let sub = 0;
    for (let i = 0; i < v.getUint16(at + 2); i++) if (v.getUint16(at + 4 + 8 * i) === 3) sub = at + v.getUint32(at + 8 + 8 * i);
    const segs = v.getUint16(sub + 6) / 2;
    const has = (cp: number) => Array.from({ length: segs }, (_, i) => i).some((i) =>
      cp >= v.getUint16(sub + 16 + 2 * segs + 2 * i) && cp <= v.getUint16(sub + 14 + 2 * i));
    for (const g of [table.neutral, ...Object.values(table.names)]) expect(has(g.codePointAt(0)!), g.codePointAt(0)!.toString(16)).toBe(true);
  });

  it('the committed <kit>.icons.json equal the table, the licence sits beside the font', () => {
    for (const kit of KITS) expect(JSON.parse(readFileSync(new URL(`../../kits/${kit}.icons.json`, import.meta.url), 'utf8'))).toEqual(table);
    expect(readFileSync(new URL('../../kits/kitgen/fonts/lucide/LICENSE', import.meta.url), 'utf8')).toMatch(/ISC License/);
  });
});

describe('Icon artboard in the real runtime', () => {
  it.each(KITS)('%s: artboard Icon with VM name, tone, size; name holds the glyph', async (kit) => {
    const o = await openArtboard(await riveNode(), read(`${kit}.riv`), 'Icon');
    const props = Object.fromEntries(o.vm.getProperties().map((p: { name: string; type: string }) => [p.name, p.type]));
    expect(props).toMatchObject({ name: 'string', tone: 'enumType', size: 'number' });
    // The kit writes no name on the run: '' is the unnamed one. It follows `name`.
    const run = o.ab.textRun('');
    o.vmi.string('name').value = table.names.check!;
    o.vmi.number('size').value = 32;
    o.step();
    expect(run.text).toBe(table.names.check);
    expect(o.vmi.number('size').value).toBe(32);
    o.dispose();
  });
});
