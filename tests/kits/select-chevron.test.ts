// ADR-0016 (ibn): the Select chevron is a path, not a glyph; a kit font needs no U+02C5 for it.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { openArtboard, riveNode } from './rive-node.ts';

describe.each(['editorial', 'arcade', 'blueprint', 'hud'])('%s Select chevron', (kit) => {
  it('a Shape centered in a 12x12 box that the row centers, at the right padding', async () => {
    const o = await openArtboard(await riveNode(), new Uint8Array(readFileSync(new URL(`../../kits/${kit}.riv`, import.meta.url))), 'Select');
    o.ab.width = 200;
    o.ab.height = 40;
    o.step();
    const at = (name: string) => {
      const t = o.ab.node(name).worldTransform();
      return [t.tx, t.ty] as [number, number];
    };
    const [bx = 0, by = 0] = at('chevron');
    const [sx = 0, sy = 0] = at('chevron-shape');
    expect([sx - bx, sy - by]).toEqual([6, 6]);
    expect(by + 6).toBeCloseTo(20, 0); // the middle of the 40 px artboard
    expect(bx + 12).toBeLessThan(200);
    expect(bx + 12).toBeGreaterThan(170);
  });
});
