// b49.105 (ADR-0016): the Text artboard of a mono theme draws `code` in the monospace font, the other styles in the
// text font; the runtime lays the artboard out by the font it draws, so `Kit.measure` and the drawing agree.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createMeasure } from '../../src/modules/web/kit/measure';
import { openArtboard, riveNode } from './rive-node.ts';

const read = (name: string) => new Uint8Array(readFileSync(new URL(`../../kits/${name}`, import.meta.url)));

/** Height of the artboard hugging `text` at 100 px: more lines when the glyphs are wider. */
async function height(kit: string, style: string, text: string) {
  const o = await openArtboard(await riveNode(), read(`${kit}.riv`), 'Text');
  o.vmi.string('text').value = text;
  o.vmi.enum('style').value = style;
  o.ab.width = 100;
  for (let i = 0; i < 10; i++) o.step(0.1); // the state machine applies `style` over the first steps
  const b = o.ab.bounds;
  o.dispose();
  return b.maxY - b.minY;
}

describe('Text style code in a mono theme (real runtime)', () => {
  const text = Array(12).fill('iiii').join(' ');
  it('hud: code wraps by monospace advances (more lines than label, as Kit.measure says)', async () => {
    const m = JSON.parse(readFileSync(new URL('../../kits/hud.metrics.json', import.meta.url), 'utf8'));
    const code = await height('hud', 'code', text);
    const label = await height('hud', 'label', text);
    expect(code).toBeGreaterThan(label * 1.5);
    expect(code).toBeCloseTo(createMeasure(m)('code', text, 100).h, 0);
  });

  it('a theme without mono draws code in the text font: same height as label', async () => {
    expect(await height('blueprint', 'code', text)).toBe(await height('blueprint', 'label', text));
  });
});
