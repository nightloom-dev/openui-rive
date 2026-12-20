// b49.44 (ADR-0016): a kit with its own text font gets its own metrics.json, and Core lays text out by it.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { themeFont } from '../../kits/kitgen/build.ts';
import { BLUEPRINT } from '../../kits/kitgen/themes.ts';
import { themeKit, type Theme } from '../../kits/kitgen/theme.ts';
import { checkCoverage, fontMetrics } from '../../kits/kitgen/metrics.ts';
import { createCore } from '../../src/index';
import { stubKit } from '../../src/modules/core/layout/index';
import { createMeasure, createRunWidth, type KitMetrics } from '../../src/modules/web/kit/measure';
import type { Kit } from '../../src/contracts/index';

const FONT = { file: 'jetbrains-mono/JetBrainsMono-Regular.ttf', name: 'JetBrainsMono-Regular' };
const NOTO = { file: 'NotoSans-Regular.ttf', name: 'NotoSans-Regular' };
const noto = readFileSync(new URL('../../kits/kitgen/fonts/NotoSans-Regular.ttf', import.meta.url));
/** Blueprint's look in the shared Noto Sans (no `font`), the kit a theme without its own font gets. */
const PLAIN: Theme = { ...BLUEPRINT, font: undefined };
const mono: Theme = { ...PLAIN, font: FONT };
// Own font that passes checkCoverage: Noto under a theme font. JetBrains Mono lacks U+02C2..02C5, which the Select chevron no longer needs (a path).
const own: Theme = { ...PLAIN, font: NOTO };

describe('kit font', () => {
  it('own font: metrics come from it, the .riv embeds it', () => {
    const k = themeKit({ ...own, font: { ...NOTO, name: 'Other-Regular' } }, readFileSync(themeFont(NOTO.file)));
    expect(k.metrics.font).toBe('Other-Regular');
    expect(Buffer.from(k.riv).includes('Other')).toBe(true); // FontAsset name = family part of the theme font name
    expect(Buffer.from(themeKit(PLAIN, noto).riv).includes('Other')).toBe(false);
    expect(k.metrics.advances.W).toBe(themeKit(PLAIN, noto).metrics.advances.W);
  });

  it('JetBrains Mono: monospace metrics, and a kit accepts it without the arrowheads (the chevron is a path)', () => {
    const m = fontMetrics(readFileSync(themeFont(FONT.file)), FONT.name, PLAIN.type);
    expect(m.unitsPerEm).toBe(1000);
    expect(new Set(['a', 'W', 'Ж', '.'].map((c) => m.advances[c]))).toEqual(new Set([600]));
    expect(m.advances['\u02c5']).toBeUndefined();
    expect(() => checkCoverage(m)).not.toThrow();
    expect(() => themeKit(mono, readFileSync(themeFont(FONT.file)))).not.toThrow();
    expect(() => checkCoverage({ ...m, advances: Object.fromEntries(Object.entries(m.advances).filter(([c]) => c !== 'a')) })).toThrow(/no glyph U\+0061/);
  });

  it('monospace font: no kerning pairs, Noto Sans has them', () => {
    const none = fontMetrics(readFileSync(themeFont(FONT.file)), FONT.name, {}).kerning;
    expect(none.values).toEqual({});
    expect(Object.keys(fontMetrics(noto, NOTO.name, {}).kerning.values).length).toBeGreaterThan(0);
  });

  it('Core measures text by the kit font', () => {
    const text = 'iiii iiii iiii iiii iiii iiii iiii iiii iiii iiii';
    const kit = (font: Uint8Array, name: string): Kit => ({ tokens: stubKit().tokens,
      measure: createMeasure(fontMetrics(font, name, PLAIN.type)) });
    const height = (k: Kit) => {
      const c = createCore({ ghosts: false });
      c.setKit(k);
      c.reset(`root = Stack([TextContent("${text}")])\n`);
      return c.layout(150).nodes.find((n) => n.primitive === 'Text')!.rect.h;
    };
    const monoK = kit(readFileSync(themeFont(FONT.file)), FONT.name);
    const shared = kit(noto, NOTO.name);
    expect(height(monoK)).toBeCloseTo(monoK.measure('body', text, 150).h, 1);
    expect(height(shared)).toBeCloseTo(shared.measure('body', text, 150).h, 1);
    expect(Math.abs(height(monoK) - height(shared))).toBeGreaterThan(20); // monospace i is as wide as W: more lines
  });

  it('Cyrillic is optional, Latin is not', () => {
    const m = fontMetrics(noto, 'Latin-only', {});
    for (const c of Object.keys(m.advances)) if (c >= '\u0400' && c <= '\u04ff') delete m.advances[c];
    expect(() => checkCoverage(m)).not.toThrow();
    delete m.advances['W'];
    expect(() => checkCoverage(m)).toThrow(/Latin-only has no glyph U\+0057 in required range U\+0020\.\.U\+007E/);
    expect(() => checkCoverage(fontMetrics(noto, 'Noto', {}))).not.toThrow();
  });
});

describe('kit mono font (code style)', () => {
  const monoBytes = readFileSync(themeFont(FONT.file));
  const theme: Theme = { ...PLAIN, mono: FONT };

  it('metrics.code and styles.code come from the monospace font, other styles from the text font', () => {
    const k = themeKit(theme, noto, monoBytes);
    const plain = themeKit(PLAIN, noto);
    expect(k.metrics.font).toBe('NotoSans-Regular');
    expect(k.metrics.code?.font).toBe('JetBrainsMono-Regular');
    expect(k.metrics.code?.advances.W).toBe(600);
    expect(k.metrics.styles.body).toEqual(plain.metrics.styles.body);
    const jb = fontMetrics(monoBytes, FONT.name, { code: PLAIN.type.code! });
    expect(k.metrics.styles.code).toEqual(jb.styles.code);
    expect(k.metrics.styles.code).not.toEqual(plain.metrics.styles.code);
    expect(k.riv.length).toBeGreaterThan(plain.riv.length + monoBytes.length - 1000);
  });

  it('Kit.measure uses the monospace advances for code only', () => {
    const { metrics } = themeKit(theme, noto, monoBytes);
    const measure = createMeasure(metrics);
    const text = 'iiiiiiiiii';
    const s = PLAIN.type.code!.size;
    expect(measure('code', text, 1000).w).toBeCloseTo((10 * 1229 * s) / 2048, 0); // 600/1000 em → 1228.8 → 1229 of 2048
    expect(measure('body', text, 1000).w).toBeLessThan(measure('body', 'WWWWWWWWWW', 1000).w);
  });

  it('a mono theme without the font bytes fails', () => {
    expect(() => themeKit(theme, noto)).toThrow(/mono font/);
  });
});

describe('kerning in runWidth', () => {
  const KITS = ['atelier']; // Blueprint and Hardware are monospace: no kerning
  const load = (n: string) => JSON.parse(readFileSync(new URL(`../../kits/${n}.metrics.json`, import.meta.url), 'utf8')) as KitMetrics;

  it('a monospace font has no kerning classes, and the code face of a mono theme is not kerned', () => {
    const k = fontMetrics(readFileSync(themeFont(FONT.file)), FONT.name, {}).kerning;
    expect(k.values).toEqual({});
    const { metrics } = themeKit({ ...PLAIN, mono: FONT }, noto, readFileSync(themeFont(FONT.file)));
    const w = createRunWidth(metrics);
    expect(w('code', 'AVAV')).toBeCloseTo(2 * w('code', 'AV'), 9);
    expect(w('code', 'AV')).toBeCloseTo(w('code', 'A') + w('code', 'V'), 9);
  });

  it.each(KITS)('%s: AV narrows, AVAV = AV + VA + AV, a pair torn by a glyph the font lacks is not kerned', (name) => {
    const m = load(name);
    const w = createRunWidth(m);
    const plain = createRunWidth({ ...m, kerning: undefined });
    const style = 'body';
    expect(plain(style, 'AV')).toBeCloseTo(plain(style, 'A') + plain(style, 'V'), 9);
    expect(w(style, 'AV')).toBeLessThan(plain(style, 'AV'));
    // AVAV has the pairs AV, VA, AV: each kerned, the sum of the runs less the letters counted twice
    expect(w(style, 'AVAV')).toBeCloseTo(w(style, 'AV') + w(style, 'VA') + w(style, 'AV') - w(style, 'V') - w(style, 'A'), 9);
    expect(w(style, 'AVAV')).toBeLessThan(plain(style, 'AVAV'));
    // U+2603 is no glyph of the font: A and V are not neighbours, so no pair applies
    expect(Object.hasOwn(m.advances, '☃')).toBe(false);
    expect(w(style, 'A☃V')).toBeCloseTo(plain(style, 'A☃V'), 9);
  });
});
