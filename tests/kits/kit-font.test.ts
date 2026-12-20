// b49.44 (ADR-0016): a kit with its own text font gets its own metrics.json, and Core lays text out by it.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { themeFont } from '../../kits/kitgen/build.ts';
import { BLUEPRINT } from '../../kits/kitgen/themes.ts';
import { editorialKit, themeKit, type Theme } from '../../kits/kitgen/editorial.ts';
import { checkCoverage, fontMetrics } from '../../kits/kitgen/metrics.ts';
import { createCore } from '../../src/index';
import { stubKit } from '../../src/modules/core/layout/index';
import { createMeasure } from '../../src/modules/web/kit/measure';
import type { Kit } from '../../src/contracts/index';

const FONT = { file: 'jetbrains-mono/JetBrainsMono-Regular.ttf', name: 'JetBrainsMono-Regular' };
const noto = readFileSync(new URL('../../kits/kitgen/fonts/NotoSans-Regular.ttf', import.meta.url));
const mono: Theme = { ...BLUEPRINT, font: FONT };
const monoKit = () => themeKit(mono, readFileSync(themeFont(FONT.file)));

describe('kit font', () => {
  it('own font: metrics come from it, the .riv embeds it', () => {
    const own = monoKit();
    expect(own.metrics.font).toBe('JetBrainsMono-Regular');
    expect(own.metrics.unitsPerEm).toBe(1000);
    expect(new Set(['a', 'W', 'Ж', '.'].map((c) => own.metrics.advances[c]))).toEqual(new Set([600])); // monospace
    const shared = themeKit(BLUEPRINT, noto);
    expect(shared.metrics.font).toBe('NotoSans-Regular');
    expect(own.metrics.advances.W).not.toBe(shared.metrics.advances.W);
    expect(own.metrics.styles.body!.firstLine).not.toBe(shared.metrics.styles.body!.firstLine);
    expect(own.riv.length).toBeLessThan(editorialKit(noto).riv.length); // 264 KB font instead of 501 KB
  });

  it('Core measures text by the kit font', () => {
    const text = 'iiii iiii iiii iiii iiii iiii iiii iiii iiii iiii';
    const kit = (th: Theme, font: Uint8Array): Kit => ({ tokens: stubKit().tokens,
      measure: createMeasure(themeKit(th, font).metrics) });
    const height = (k: Kit) => {
      const c = createCore({ ghosts: false });
      c.setKit(k);
      c.reset(`root = Stack([TextContent("${text}")])\n`);
      return c.layout(150).nodes.find((n) => n.primitive === 'Text')!.rect.h;
    };
    const own = kit(mono, readFileSync(themeFont(FONT.file)));
    const shared = kit(BLUEPRINT, noto);
    expect(height(own)).toBeCloseTo(own.measure('body', text, 150).h, 1);
    expect(height(shared)).toBeCloseTo(shared.measure('body', text, 150).h, 1);
    expect(Math.abs(height(own) - height(shared))).toBeGreaterThan(20); // monospace i is as wide as W: more lines
  });

  it('a font without a required glyph fails with its name and the range', () => {
    const m = fontMetrics(noto, 'Latin-only', {});
    delete m.advances['Ж'];
    expect(() => checkCoverage(m)).toThrow(/Latin-only has no glyph U\+0416 in required range U\+0410\.\.U\+044F/);
    expect(() => checkCoverage(fontMetrics(noto, 'Noto', {}))).not.toThrow();
  });
});
