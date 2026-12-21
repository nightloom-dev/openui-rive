// b49.170 (AC-30, ADR-0021 p.3): Hardware's own Slider, Progress, Bar, Segment and Dot after the reference
// (kits/kitgen/design/hardware): what the view model's values light, read off the drawing's look. The kit file is
// checked against the generator by kitgen.test.ts, the pixels by `npm run kit-compare -- hardware`.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { K } from '../../kits/kitgen/draw.ts';
import { HARDWARE as th } from '../../kits/kitgen/themes.ts';
import { drawn } from './hardware-drawn.ts';
import { openArtboard, riveNode } from './rive-node.ts';

const ACCENT = th.tones.accent!.mark >>> 0;
const TONES = ['accent', 'positive', 'negative', 'warning'];
const colors = (keys: [number, number, string, number][]) => keys.map(([, , , v]) => v >>> 0);

describe('Hardware Slider', () => {
  const { look, layer, named } = drawn('Slider');

  it('the ladder glows in accent under the cursor and dims at rest', () => {
    expect(layer('hover', { hover: true, disabled: false })).toContain(ACCENT);
    expect(layer('hover', { hover: false })).not.toContain(ACCENT);
    expect(layer('hover', { hover: true, disabled: true })).not.toContain(ACCENT);
  });

  it('a press lights the cap\'s light pipe in accent', () => {
    expect(layer('pressed', { pressed: true, disabled: false })).toContain(ACCENT);
    expect(layer('pressed', { pressed: false }).every((v) => v >>> 24 === 0)).toBe(true);
  });

  it('the focus ring is the system\'s, around the cap, not the artboard', () => {
    const [ring, , , on] = look.switches!.focused!('true')[0]!;
    expect(on >>> 0).toBe(th.focus.color >>> 0);
    expect((look.switches!.focused!('false')[0]![3] >>> 24)).toBe(0);
    expect(ring).toBeGreaterThan(named('knob'));
    expect(ring).toBeLessThan(named('cap'));
  });

  it('the lit LEDs are drawn over the dim ones (the earlier sibling layout is on top)', () => {
    expect(named('on')).toBeLessThan(named('off'));
  });

  // b49.187: the cap rose into the label's line and covered its letters.
  it.each([[320, 32], [240, 48]])('the cap stands under the label\'s line (real runtime, %i×%i)', async (w, h) => {
    const o = await openArtboard(await riveNode(), readFileSync('kits/hardware.riv'), 'Slider');
    o.ab.width = w;
    o.ab.height = h;
    o.step();
    const top = (n: string) => o.ab.node(n).worldTransform().ty;
    // The label's row is from its top to the rail; its line (firstLine tall, metrics.ts) is centered in it.
    const { firstLine } = JSON.parse(readFileSync('kits/hardware.metrics.json', 'utf8')).styles.label;
    const lineBottom = (top('label') + top('rail') + firstLine) / 2;
    expect(top('face')).toBeGreaterThan(lineBottom);
    o.dispose();
  });
});

describe('Hardware Progress', () => {
  const { named } = drawn('Progress');

  it('the lit LEDs are drawn over the dim ones', () => {
    expect(named('on')).toBeLessThan(named('off'));
  });
});

describe('Hardware Bar', () => {
  const { look, named } = drawn('Bar');

  it('rows of LEDs in the tone, the peak hotter, a wash of it behind', () => {
    for (const t of ['neutral', ...TONES]) {
      const mark = th.tones[t]!.mark >>> 0;
      const set = colors(look.switches!.tone!(t) as [number, number, string, number][]);
      expect(set, t).toContain(mark);
      expect(set.filter((v) => v !== mark && v >>> 24 === 255).length, t).toBeGreaterThan(0);
      expect(set.some((v) => v >>> 24 > 0 && v >>> 24 < 255), t).toBe(true);
    }
  });

  it('`horizontal` shows the row of columns and hides the column of rows', () => {
    const display = (on: string, id: number) =>
      look.switches!.horizontal!(on).find(([o, k]) => o === id + 1 && k === K.display)?.[3];
    expect([display('false', named('v')), display('false', named('h'))]).toEqual([0, 1]);
    expect([display('true', named('v')), display('true', named('h'))]).toEqual([1, 0]);
  });

  it('the peak line is drawn over the rows', () => {
    expect(named('fill')).toBeLessThan(named('base'));
    expect(named('end')).toBeLessThan(named('fill', 1));
  });
});

describe('Hardware Segment and Dot', () => {
  for (const name of ['Segment', 'Dot'] as const) {
    const { look } = drawn(name);
    it(`${name} lights in the tone with a hot core`, () => {
      for (const t of TONES) {
        const set = colors(look.switches!.tone!(t) as [number, number, string, number][]);
        expect(set, t).toContain(th.tones[t]!.mark >>> 0);
        expect(new Set(set).size, t).toBeGreaterThan(1);
      }
    });
  }
});
