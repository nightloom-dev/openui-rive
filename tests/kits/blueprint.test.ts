// b49.124 (AC-30, ADR-0019): the Blueprint kit — chart1…chart6 in Tokens read by the real runtime, contrast, font.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BLUEPRINT } from '../../kits/kitgen/themes.ts';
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

describe('Blueprint kit', () => {
  it('Tokens carries chart1…chart6 as colors, chart1 = accent (real runtime)', async () => {
    const rive = await riveNode();
    const file = await rive.load(new Uint8Array(readFileSync(kit('blueprint.riv'))));
    const inst = file.viewModelByName('Tokens')!.defaultInstance();
    const read = [1, 2, 3, 4, 5, 6].map((i) => inst.color(`chart${i}`)!.value >>> 0);
    expect(read).toEqual(BLUEPRINT.chart);
    expect(read[0]).toBe(BLUEPRINT.tones.accent!.mark);
    expect(inst.number('springStiffness')!.value).toBe(520);
    expect(inst.number('springDamping')!.value).toBe(42);
    expect(JSON.parse(readFileSync(kit('blueprint.manifest.json'), 'utf8')).tokens.chart6).toBe('color');
  });

  it('series colors: ≥3:1 on the card, distinct; warning ≥4.5:1 on card and inset, apart from accent by lightness', () => {
    const card = BLUEPRINT.surfaces.card!.bg;
    for (const c of BLUEPRINT.chart!) expect(contrast(c, card)).toBeGreaterThanOrEqual(3);
    expect(new Set(BLUEPRINT.chart).size).toBe(6);
    // distinguishable in grayscale: pairwise CIE L* difference >= 8
    const Ls = BLUEPRINT.chart!.map(lstar);
    for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) expect(Math.abs(Ls[i]! - Ls[j]!), `chart${i + 1} vs chart${j + 1}`).toBeGreaterThanOrEqual(8);
    expect(Math.abs(lstar(BLUEPRINT.tones.warning!.mark) - lstar(BLUEPRINT.tones.accent!.mark))).toBeGreaterThanOrEqual(8);
    for (const bg of [card, BLUEPRINT.surfaces.inset!.bg]) expect(contrast(BLUEPRINT.tones.warning!.mark, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it('type scale from the brand book in the metrics', () => {
    const m = JSON.parse(readFileSync(kit('blueprint.metrics.json'), 'utf8'));
    expect(m.styles.body).toMatchObject({ size: 13, lineHeight: 22 });
    expect(m.styles.h1).toMatchObject({ size: 28, lineHeight: 36 });
    expect(m.styles.caption).toMatchObject({ size: 11, lineHeight: 16 });
    expect(m.styles.h2).toMatchObject({ size: 18, lineHeight: 24 });
    expect(m.styles.label).toMatchObject({ size: 11, lineHeight: 16 });
  });
});
