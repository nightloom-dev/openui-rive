// b49.124 (AC-30, ADR-0019): the Blueprint kit — chart1…chart6 in Tokens read by the real runtime, contrast, font.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BLUEPRINT } from '../../kits/kitgen/themes.ts';
import { contrast, lstar } from './color.ts';
import { riveNode } from './rive-node.ts';

const kit = (name: string) => new URL(`../../kits/${name}`, import.meta.url);

describe('Blueprint kit', () => {
  it('Tokens carries chart1…chart6 as colors, chart1 = accent (real runtime)', async () => {
    const rive = await riveNode();
    const file = await rive.load(new Uint8Array(readFileSync(kit('blueprint.riv'))));
    const inst = file.viewModelByName('Tokens')!.defaultInstance();
    const read = [1, 2, 3, 4, 5, 6].map((i) => inst.color(`chart${i}`)!.value >>> 0);
    // ADR-0021 п.4 (b49.157): the chart style as string fields
    expect([inst.string('chartArea')?.value, inst.string('chartGrid')?.value]).toEqual([BLUEPRINT.chartArea, BLUEPRINT.chartGrid]);
    expect(BLUEPRINT.chartArea && BLUEPRINT.chartGrid).toBeTruthy();
    expect([inst.number('chartLine')?.value, inst.number('chartGlow')?.value ?? null]).toEqual([1.5, null]); // the reference's chart-stroke (x6j)
    expect(read).toEqual(BLUEPRINT.chart);
    expect(read[0]).toBe(BLUEPRINT.tones.accent!.mark);
    expect(inst.number('springStiffness')!.value).toBe(520);
    expect(inst.number('springDamping')!.value).toBe(42);
    // the page under the canvas (ADR-0021 п.4): the reference's backdrop colour and pattern
    expect([inst.color('bg')!.value >>> 0, inst.enum('backdrop')!.value, inst.color('backdropInk')!.value >>> 0]).toEqual([0xff0b2f55, 'grid', BLUEPRINT.backdropInk]);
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
