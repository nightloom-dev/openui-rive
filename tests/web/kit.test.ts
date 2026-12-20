import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { RANGES } from '../../kits/kitgen/metrics';
import { SUBSTITUTES } from '../../src/modules/web/kit/glyphs';
import { createDrawable, createMeasure, loadKit, createRunWidth, imageReady, pickArtboard, type KitMetrics } from '../../src/modules/web/kit';

const metrics = JSON.parse(readFileSync('playground/probe/gen/button.metrics.json', 'utf8')) as KitMetrics;
const measure = createMeasure(metrics);

test('artboard choice: active, then base, then Fallback, else skip', () => {
  const active = new Set(['Button']);
  const base = new Set(['Button', 'Text', 'Fallback']);
  expect(pickArtboard('Button', active, base)).toEqual({ source: 'active', artboard: 'Button' });
  expect(pickArtboard('Text', active, base)).toEqual({ source: 'base', artboard: 'Text' });
  expect(pickArtboard('Tag', active, base)).toEqual({ source: 'base', artboard: 'Fallback' });
  expect(pickArtboard('Tag', new Set(['Fallback']), new Set())).toEqual({ source: 'active', artboard: 'Fallback' });
  expect(pickArtboard('Tag', active, new Set(['Text']))).toBeNull();
  // Fallback order: active before base; a primitive in base beats Fallback in active
  expect(pickArtboard('Tag', new Set(['Fallback']), new Set(['Fallback']))).toEqual({ source: 'active', artboard: 'Fallback' });
  expect(pickArtboard('Tag', new Set(['Fallback']), new Set(['Tag']))).toEqual({ source: 'base', artboard: 'Tag' });
  // a designer helper artboard is simply never asked for
  expect(pickArtboard('Text', new Set(['Guides']), new Set(['Text']))?.source).toBe('base');
});

test('measure: one line is firstLine high, width is the sum of advances on the runtime shaping grid', () => {
  const r = measure('body', 'AB', 1000);
  const s = metrics.styles.body!;
  const grid = (ch: string) => Math.round((metrics.advances[ch]! * 2048) / metrics.unitsPerEm);
  expect(r.h).toBe(s.firstLine);
  expect(r.w).toBe(((grid('A') + grid('B')) * s.size) / 2048);
});

test('measure: width matches the formula by hand (advances rounded to 2048 units per em; these strings have no kerned pairs)', () => {
  // body = 16px, Noto Sans advances A=639, B=650, space=260 of 1000: 1309, 1331 and 532 of 2048 (1308.67, 1331.2,
  // 532.48 rounded, as the runtime shapes). 'AB', 'A B' and 'Apr' have no kerning pairs, so the formula is exact.
  expect(measure('body', 'AB', 1000).w).toBe(((1309 + 1331) * 16) / 2048);
  expect(measure('body', 'A B', 1000).w).toBe(((1309 + 532 + 1331) * 16) / 2048);
  // The plain sum (639 + 615 + 413) * 12 / 1000 = 20.004 is narrower than the runtime's line: "Ap" / "r".
  const editorial = JSON.parse(readFileSync('kits/editorial.metrics.json', 'utf8')) as KitMetrics;
  expect(createMeasure(editorial)('caption', 'Apr', 1000).w).toBe(((1309 + 1260 + 846) * 12) / 2048);
  // The runtime's multiplier is truncated 16.16 fixed point: 698 * 2.048 = 1429.504 comes out as 1429 (Cyrillic Che).
  expect(editorial.advances['\u0427']).toBe(698);
  expect(createMeasure(editorial)('caption', '\u0427'.repeat(4), 1000).w).toBe((4 * 1429 * 12) / 2048);
});

test('measure and runWidth: kerned pairs are narrower by the font\'s GPOS value on the shaping grid, never across a space', () => {
  const editorial = JSON.parse(readFileSync('kits/editorial.metrics.json', 'utf8')) as KitMetrics;
  const plain = { ...editorial, kerning: undefined };
  // Noto Sans: To = -70 and r. = -160 font units of 1000 -> -143 and -328 of 2048 (truncated 16.16 multiplier).
  for (const [text, units] of [['To', -143], ['r.', -328]] as const) {
    const size = editorial.styles.caption!.size;
    const drop = (f: (m: KitMetrics) => number) => f(plain) - f(editorial);
    const w = (m: KitMetrics) => createMeasure(m)('caption', text, 1e6).w;
    expect(drop(w), text).toBeCloseTo((-units * size) / 2048, 9);
    expect(drop((m) => createRunWidth(m)('caption', text)), text).toBeGreaterThan(0);
  }
  const w = (t: string) => createMeasure(editorial)('caption', t, 1e6).w;
  const adv = (t: string) => createMeasure(plain)('caption', t, 1e6).w;
  expect(adv('T o') - w('T o')).toBe(0);
});

test('runWidth: AV narrows the run, AVAV counts AV+VA+AV, a pair split by a glyph outside the font is not kerned (every kit)', () => {
  for (const kit of ['editorial', 'arcade', 'blueprint', 'hud']) {
    const m = JSON.parse(readFileSync(`kits/${kit}.metrics.json`, 'utf8')) as KitMetrics;
    const kerning = m.kerning!;
    const cls = (lists: string[], c: string) => lists.findIndex((chars) => [...chars].includes(c));
    const pair = (a: string, b: string) => kerning.values[`${cls(kerning.left, a)},${cls(kerning.right, b)}`] ?? 0;
    const shaped = (a: string, b: string) => (Math.round((pair(a, b) * 2048) / m.unitsPerEm) * m.styles.Input!.size) / 2048;
    const plain = createRunWidth({ ...m, kerning: undefined });
    const kerned = createRunWidth(m);
    const drop = (t: string) => kerned('Input', t) - plain('Input', t);
    expect(pair('A', 'V'), kit).toBeLessThan(0);
    expect(pair('V', 'A'), kit).toBeLessThan(0);
    expect(drop('AV'), kit).toBeCloseTo(shaped('A', 'V'), 9);
    expect(drop('AVAV'), kit).toBeCloseTo(2 * shaped('A', 'V') + shaped('V', 'A'), 9);
    expect(drop('A\u2603V'), kit).toBe(0);
  }
});

test('measure: wraps greedily, adds lineHeight per line, respects newlines and long words', () => {
  const s = metrics.styles.body!;
  const one = measure('body', 'hello', 1000);
  const two = measure('body', 'hello hello', one.w + 1);
  expect(two.h).toBeCloseTo(s.firstLine + s.lineHeight, 6);
  expect(two.w).toBeLessThanOrEqual(one.w + 1);
  expect(measure('body', 'a\nb', 1000).h).toBeCloseTo(s.firstLine + s.lineHeight, 6);
  expect(measure('body', 'hello', one.w / 2).h).toBeGreaterThan(s.firstLine);
  expect(measure('toString', 'hi', 100).h).toBe(s.firstLine); // prototype keys are not styles
  expect(measure('nope', 'hi', 100).h).toBe(s.firstLine); // unknown style -> body
  expect(measure('body', '', 100)).toEqual({ w: 0, h: s.firstLine });
});

test('measure: a style the metrics lack falls back to body; Number falls back to h1 first', () => {
  const st = (size: number) => ({ size, lineHeight: size * 1.25, firstLine: size });
  const m = (styles: KitMetrics['styles']) => createMeasure({ unitsPerEm: 1000, advances: { '1': 500 }, fallback: 500, styles })('Number', '1', 1000);
  expect(m({ body: st(16), h1: st(32), Number: st(40) })).toEqual({ w: 20, h: 40 });
  expect(m({ body: st(16), h1: st(32) })).toEqual({ w: 16, h: 32 });
  expect(m({ body: st(16) })).toEqual({ w: 8, h: 16 });
  expect(createMeasure({ unitsPerEm: 1000, advances: {}, fallback: 500, styles: { body: st(16), h1: st(32) } })('toString', '1', 1000)).toEqual({ w: 8, h: 16 });
});

test('measure: a metrics file with the type styles only measures every primitive as the shipped kits do', () => {
  const TYPE = ['h1', 'h2', 'h3', 'body', 'caption', 'label', 'code'];
  for (const kit of ['editorial', 'arcade', 'blueprint', 'hud']) {
    const full = JSON.parse(readFileSync(`kits/${kit}.metrics.json`, 'utf8')) as KitMetrics;
    const runs = Object.keys(full.styles).filter((k) => !TYPE.includes(k));
    expect(runs.length, kit).toBe(10);
    const bare = createMeasure({ ...full, styles: Object.fromEntries(TYPE.map((k) => [k, full.styles[k]!])) });
    for (const run of runs) expect(bare(run, 'Quarterly revenue 1,204', 90), `${kit} ${run}`).toEqual(createMeasure(full)(run, 'Quarterly revenue 1,204', 90));
  }
});

test('runWidth: one line as drawn, every space counted (measure drops the ones a line breaker would)', () => {
  for (const kit of ['editorial', 'arcade', 'blueprint', 'hud']) {
    const m = JSON.parse(readFileSync(`kits/${kit}.metrics.json`, 'utf8')) as KitMetrics;
    const px = (t: string) => ([...t].reduce((a, ch) => a + Math.round((m.advances[ch]! * 2048) / m.unitsPerEm), 0) * m.styles.Input!.size) / 2048; // none of these is a 698
    const runWidth = createRunWidth({ ...m, kerning: undefined });
    expect(runWidth('Input', 'Hi  there '), kit).toBeCloseTo(px('Hi  there '), 9);
    expect(runWidth('Input', 'Hi  there ')).toBeGreaterThan(createMeasure(m)('Input', 'Hi  there ', 1e6).w);
    expect(createRunWidth(m)('Input', 'Hi  there ')).toBeLessThan(runWidth('Input', 'Hi  there '));
    expect(runWidth('Input', '→')).toBeCloseTo(px('->'), 9);
    expect(runWidth('Input', '')).toBe(0);
    // A character outside the BMP is one glyph: one fallback advance, not one per UTF-16 unit.
    expect(runWidth('Input', '\u{1F600}')).toBeCloseTo(runWidth('Input', '\u2603'), 9);
  }
});

test('drawable: symbols the kit font lacks are replaced by characters it has; what the metrics list stays', () => {
  for (const kit of ['editorial', 'arcade', 'blueprint', 'hud']) {
    const m = JSON.parse(readFileSync(`kits/${kit}.metrics.json`, 'utf8')) as KitMetrics;
    const draw = createDrawable(m.advances);
    expect(draw('Growth (Oct → Dec)')).toBe('Growth (Oct -> Dec)'); // the q4-revenue replay
    expect(draw('↑ 12% ▼ 3% −4.2 ≥ 5 ★★★☆ ✔\uFE0F Done ✗ No')).toBe('˄ 12% ˅ 3% -4.2 >= 5 ***· + Done × No');
    expect(draw('▶ Play ◀ Back')).toBe('‣ Play < Back');
    expect(draw('Plain — text, «as is» 🙂')).toBe('Plain — text, «as is» 🙂'); // no table entry: untouched
    // Whatever the table holds, a replacement is made of characters the font has. Swept over the symbol blocks.
    let swapped = 0;
    for (let cp = 0x2190; cp <= 0x27ff; cp++) {
      const ch = String.fromCodePoint(cp);
      const out = draw(ch);
      if (out === ch) continue;
      swapped++;
      for (const c of out) expect(Object.hasOwn(m.advances, c), `${kit} U+${cp.toString(16)} -> ${out}`).toBe(true);
    }
    expect(swapped, kit).toBe(Object.keys(SUBSTITUTES).filter((c) => c.codePointAt(0)! >= 0x2190).length); // every entry of the table
    // The text is measured as it is drawn.
    const measure = createMeasure(m);
    expect(measure('body', 'Oct → Dec', 1000)).toEqual(measure('body', 'Oct -> Dec', 1000));
    expect(measure('body', '↑', 1000).w).toBeLessThan(measure('body', '\u2603', 1000).w); // the arrowhead's own advance, not the fallback
  }
  // A replacement the font lacks is not applied; the text form selector goes with the symbol.
  expect(createDrawable({ '-': 1, '>': 1 })('a → ↑ ✔\uFE0E')).toBe('a -> ↑ ✔\uFE0E');
  expect(createDrawable({ '+': 1 })('✔\uFE0E ✅')).toBe('+ +');
  // Every table key is a character kitgen lists in the metrics (a font that has it says so).
  for (const ch of Object.keys(SUBSTITUTES)) expect(RANGES.some(([a, b]) => ch.codePointAt(0)! >= a && ch.codePointAt(0)! <= b), ch).toBe(true);
  // A font without ˄ ˅ ‣ (Geist): the chain ends in ASCII, not a box.
  expect(createDrawable({ '^': 1, v: 1, '>': 1 })('↑ ↓ ▶ ˄ ˅ ‣')).toBe('^ v > ^ v >');
  expect(createDrawable({ '˄': 1, '^': 1 })('↑ ˄')).toBe('˄ ˄'); // the font's own ˄ wins
  const own = createDrawable({ '→': 500, '✓': 500, '˄': 500 }); // a kit whose font has them
  expect(own('a → b ✓ ↑')).toBe('a → b ✓ ˄');
  const all = createDrawable(Object.fromEntries([...'→←↔⇒⇐⟶➔➜↑↓▲▼▶►▸◀◄◂−≈≠≤≥✓✔✗✘✕✖●■▪★☆'].map((c) => [c, 1])));
  expect(all('→ ✔\uFE0F')).toBe('→ ✔\uFE0F');
});

test('image src loads only when stable or after end', () => {
  expect(imageReady('h', 'ht', false)).toBe(false);
  expect(imageReady('ht', 'ht', false)).toBe(true);
  expect(imageReady('h', 'ht', true)).toBe(true);
  expect(imageReady(undefined, '', true)).toBe(false);
});

test('runWidth: a box uses metrics.notdef; U+FE0F and ZWJ after a box add nothing', () => {
  const m = JSON.parse(readFileSync('kits/editorial.metrics.json', 'utf8')) as KitMetrics;
  const w = createRunWidth({ ...m, notdef: 500 });
  const box = w('Input', '☃');
  expect(box).toBeCloseTo((Math.floor((500 * Math.trunc((2048 * 65536) / m.unitsPerEm) + 32768) / 65536) * m.styles.Input!.size) / 2048, 9);
  expect(box).toBeLessThan(createRunWidth(m)('Input', '☃'));
  expect(w('Input', '☃️‍☃')).toBeCloseTo(2 * box, 9);
  expect(w('Input', 'a️')).toBeGreaterThan(w('Input', 'a'));
});

test('fallback advance: a glyph outside the font takes metrics.fallback (runWidth without notdef, measure always)', () => {
  const m: KitMetrics = { unitsPerEm: 1000, advances: { a: 500 }, fallback: 900, styles: { body: { size: 16, lineHeight: 20, firstLine: 15 } } };
  const px = (units: number) => (units * 16) / 1000; // 1000 upm: 2048/1000 grid multiplier is exact enough to compare with toBeCloseTo
  expect(createRunWidth(m)('body', '☃')).toBeCloseTo(px(900), 1);
  expect(createRunWidth(m)('body', 'a☃')).toBeCloseTo(px(1400), 1);
  expect(createMeasure(m)('body', '☃', 1000).w).toBeCloseTo(px(900), 1);
  expect(createMeasure(m)('body', '☃', 1000).w).toBeGreaterThan(createMeasure(m)('body', 'a', 1000).w);
  // notdef, when the metrics have it, replaces the fallback for the run width only
  expect(createRunWidth({ ...m, notdef: 400 })('body', '☃')).toBeCloseTo(px(400), 1);
});

test('loadKit: a primitive the user kit leaves to the base kit is drawn and measured with the base metrics', async () => {
  const st = { body: { size: 10, lineHeight: 12, firstLine: 12 } };
  const baseM: KitMetrics = { unitsPerEm: 1000, advances: { '-': 250, '>': 750, '+': 500 }, fallback: 500, styles: st };
  const userM: KitMetrics = { unitsPerEm: 1000, advances: { '→': 900, '-': 250 }, fallback: 500, styles: st };
  const names = (...n: string[]) => ({ artboardCount: () => n.length, artboardByIndex: (i: number) => ({ name: n[i], delete() {} }), viewModelByName: () => null, unref() {} });
  const rive = { load: async (b: Uint8Array) => (b[0] === 1 ? names('Button') : names('Tag')) };
  const kit = await loadKit(rive as never, { riv: new Uint8Array([1]), metrics: baseM }, { riv: new Uint8Array([2]), metrics: userM });
  expect(kit.drawable('a → b', 'Tag')).toBe('a → b'); // the user font has the arrow
  expect(kit.drawable('a → b', 'Button')).toBe('a -> b'); // Button is drawn by the base font, which lacks it
  expect(kit.runWidth('Button', '→', 'Button')).toBeCloseTo(10, 9); // "->" in the base font: 2.5 + 7.5
  expect(kit.runWidth('Tag', '→', 'Tag')).toBeCloseTo(9, 2);
  expect(kit.kit.measure('Button', '→', 1e6).w).toBeCloseTo(10, 9);
  expect(kit.kit.measure('body', '→', 1e6).w).toBeCloseTo(9, 2);
});

test('measure: a word that fits kerned on one line is not cut by the unkerned sum (Atelier Button "Save" in a hugging row)', () => {
  const atelier = JSON.parse(readFileSync('kits/atelier.metrics.json', 'utf8')) as KitMetrics;
  const m = createMeasure(atelier);
  const one = m('Button', 'Save', 1000);
  expect(m('Button', 'Save', one.w + 0.01)).toEqual(one);
});
