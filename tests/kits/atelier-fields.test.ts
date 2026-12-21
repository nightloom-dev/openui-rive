// b49.167 (ADR-0021): Atelier's own Number and Select in the real runtime. Node draws nothing, so the colors, the inset
// fill and its inner shadow are checked by kit-compare frames; here the motion: the Number reel and the Select chevron.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ATELIER } from '../../kits/kitgen/themes.ts';
import { openArtboard, riveNode } from './rive-node.ts';

const open = async (name: string, width: number, height: number) => {
  const o = await openArtboard(await riveNode(), new Uint8Array(readFileSync(new URL('../../kits/atelier.riv', import.meta.url))), name);
  o.ab.width = width;
  o.ab.height = height;
  o.step();
  return o;
};

describe('Atelier Number', () => {
  const line = ATELIER.type.h1!.lineHeight;
  it.each(['enter', 'patched'])('on %s the value rolls in a line from below and lands', async (trigger) => {
    const o = await open('Number', 160, line);
    const reel = () => o.ab.node('reel').worldTransform().ty;
    expect(reel()).toBe(0);
    o.vmi.trigger(trigger)!.trigger();
    o.step(1 / 60);
    expect(reel()).toBeGreaterThan(line * 0.8);
    const seen = [reel()];
    for (let i = 0; i < 40; i++) {
      o.step(1 / 60);
      seen.push(reel());
    }
    expect(seen.every((y, i) => i === 0 || y <= seen[i - 1]!)).toBe(true); // up only, no bounce
    expect(reel()).toBe(0);
    o.dispose();
  });
});

describe('Atelier Select', () => {
  it('open flips the chevron, closed turns it back', async () => {
    const o = await open('Select', 200, 40);
    const turn = () => {
      const t = o.ab.node('chevron-shape').worldTransform();
      return Math.atan2(t.yx, t.xx);
    };
    expect(turn()).toBe(0);
    const settle = () => {
      for (let i = 0; i < 30; i++) o.step(1 / 60);
    };
    o.vmi.boolean('open')!.value = true;
    settle();
    expect(Math.abs(turn())).toBeCloseTo(Math.PI, 3);
    o.vmi.boolean('open')!.value = false;
    settle();
    expect(turn()).toBeCloseTo(0, 3);
    o.dispose();
  });
});
