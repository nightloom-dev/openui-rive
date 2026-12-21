// b49.116 (AC-30, ADR-0019): the Atelier kit — chart1…chart6 in Tokens read by the real runtime, contrast, font.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ATELIER } from '../../kits/kitgen/themes.ts';
import { contrast, lstar } from './color.ts';
import { openArtboard, riveNode } from './rive-node.ts';

const kit = (name: string) => new URL(`../../kits/${name}`, import.meta.url);

describe('Atelier kit', () => {
  it('Tokens carries chart1…chart6 as colors, chart1 = accent (real runtime)', async () => {
    const rive = await riveNode();
    const file = await rive.load(new Uint8Array(readFileSync(kit('atelier.riv'))));
    const inst = file.viewModelByName('Tokens')!.defaultInstance();
    const read = [1, 2, 3, 4, 5, 6].map((i) => inst.color(`chart${i}`)!.value >>> 0);
    expect(read).toEqual(ATELIER.chart);
    expect(read[0]).toBe(ATELIER.tones.accent!.mark);
    expect(inst.number('springStiffness')!.value).toBe(150);
    expect(inst.number('springDamping')!.value).toBe(13);
    expect(JSON.parse(readFileSync(kit('atelier.manifest.json'), 'utf8')).tokens.chart6).toBe('color');
  });

  it('series colors: ≥3:1 on the card, distinct; warning ≥4.5:1 on card and inset', () => {
    const card = ATELIER.surfaces.card!.bg;
    for (const c of ATELIER.chart!) expect(contrast(c, card)).toBeGreaterThanOrEqual(3);
    expect(new Set(ATELIER.chart).size).toBe(6);
    // distinguishable in grayscale: pairwise CIE L* difference >= 8
    const Ls = ATELIER.chart!.map(lstar);
    for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) expect(Math.abs(Ls[i]! - Ls[j]!), `chart${i + 1} vs chart${j + 1}`).toBeGreaterThanOrEqual(8);
    for (const bg of [card, ATELIER.surfaces.inset!.bg]) expect(contrast(ATELIER.tones.warning!.mark, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it('type scale from the brand book in the metrics', () => {
    const m = JSON.parse(readFileSync(kit('atelier.metrics.json'), 'utf8'));
    expect(m.styles.body).toMatchObject({ size: 14, lineHeight: 22 });
    expect(m.styles.h1).toMatchObject({ size: 32, lineHeight: 36 });
    expect(m.styles.caption).toMatchObject({ size: 12, lineHeight: 16 });
    expect(m.advances['Ж']).toBeGreaterThan(0); // Geist has Cyrillic
    expect(m.styles.code.size).toBe(13);
  });
});

// b49.165 (ADR-0021): the keys of the controls family, driven in the real runtime (Node draws nothing: positions only).
describe('Atelier controls', () => {
  const open = async (name: string, w: number, h: number) => {
    const o = await openArtboard(await riveNode(), new Uint8Array(readFileSync(kit('atelier.riv'))), name);
    o.ab.width = w;
    o.ab.height = h;
    const settle = () => { for (let i = 0; i < 60; i++) o.step(); };
    settle();
    return { ...o, settle, at: (node: string) => o.ab.node(node).worldTransform() };
  };

  it.each([['Button', 3, 40], ['Tab', 2, 32], ['MenuItem', 2, 36]] as const)(
    '%s: a press brings the top of the key down %i px, release brings it back',
    async (name, sink, h) => {
      const o = await open(name, 160, h);
      const idle = o.at('face').ty;
      o.vmi.boolean('pressed').value = true;
      o.settle();
      expect(o.at('face').ty - idle).toBeCloseTo(sink, 5);
      o.vmi.boolean('pressed').value = false;
      o.settle();
      expect(o.at('face').ty).toBeCloseTo(idle, 5);
      o.dispose();
    });

  it('Toggle switch: the knob travels to the far end of the track when checked', async () => {
    const o = await open('Toggle', 160, 24);
    o.vmi.enum('kind').value = 'switch';
    o.settle();
    const off = o.at('mark').tx;
    o.vmi.boolean('checked').value = true;
    o.settle();
    expect(o.at('mark').tx - off).toBeGreaterThan(8);
    o.dispose();
  });

  // b49.185: the brand book's ticks of a slider without detents (design/atelier showcase, buildTicks): 25, evenly from
  // the thumb's center at value 0 to its center at value 1.
  it('Slider: 25 ticks, the first and the last under the thumb\'s center at the ends', async () => {
    const o = await open('Slider', 240, 48);
    const center = (v: number) => {
      o.vmi.number('value').value = v;
      o.settle();
      return o.at('thumb').tx + 11;
    };
    const tick = (i: number) => o.at(`tick${i}`).tx + 0.5;
    expect(o.ab.node('tick25')).toBeNull();
    expect(tick(0)).toBeCloseTo(center(0), 3);
    expect(tick(24)).toBeCloseTo(center(1), 3);
    for (let i = 1; i < 25; i++) expect(tick(i) - tick(i - 1)).toBeCloseTo((tick(24) - tick(0)) / 24, 3);
    o.dispose();
  });
});
