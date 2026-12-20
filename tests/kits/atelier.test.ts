// b49.116 (AC-30, ADR-0019): the Atelier kit — chart1…chart6 in Tokens read by the real runtime, contrast, font.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ATELIER } from '../../kits/kitgen/themes.ts';
import { riveNode } from './rive-node.ts';

const kit = (name: string) => new URL(`../../kits/${name}`, import.meta.url);
const lum = (argb: number) => {
  const c = [16, 8, 0].map((s) => ((argb >>> s) & 255) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
};
const lstar = (argb: number) => {
  const y = lum(argb);
  return y > 216 / 24389 ? 116 * Math.cbrt(y) - 16 : (y * 24389) / 27;
};
const contrast = (a: number, b: number) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);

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
