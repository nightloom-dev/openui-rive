// b49.116 (AC-30, ADR-0019): the Atelier kit — chart1…chart6 in Tokens read by the real runtime, contrast, font.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { themeFont } from '../../kits/kitgen/build.ts';
import { K, type Draw, type Look } from '../../kits/kitgen/draw.ts';
import { defs } from '../../kits/kitgen/riv.ts';
import { themeKit } from '../../kits/kitgen/theme.ts';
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
    // ADR-0021 п.4 (b49.157): the chart style as string fields
    expect([inst.string('chartArea')?.value, inst.string('chartGrid')?.value]).toEqual([ATELIER.chartArea, ATELIER.chartGrid]);
    expect(ATELIER.chartArea && ATELIER.chartGrid).toBeTruthy();
    expect([inst.number('chartLine')?.value, inst.number('chartGlow')?.value ?? null]).toEqual([1.75, null]); // the reference's chart-stroke (x6j)
    expect(read).toEqual(ATELIER.chart);
    expect(read[0]).toBe(ATELIER.tones.accent!.mark);
    expect(inst.number('springStiffness')!.value).toBe(150);
    expect(inst.number('springDamping')!.value).toBe(13);
    // the page under the canvas (ADR-0021 п.4): the reference's backdrop colour and pattern
    expect([inst.color('bg')!.value >>> 0, inst.enum('backdrop')!.value, inst.color('backdropInk')!.value >>> 0]).toEqual([0xfff3f0e9, 'dots', ATELIER.backdropInk]);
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

  // b49.164: Atelier draws Surface itself. `inset` is a sunk cell (radius-md, not the card's Tokens.radius); the card's
  // highlight, hairline and contact band show on card and modal only, the hairline on the clipped `rim` (so the round
  // corners cut its outer half too); no Feather: runtime 2.60 draws nothing for one.
  it('Surface: card and modal carry the rim and its hairline, inset is a sunk cell of radius-md, no Feather', () => {
    let look: Look | undefined;
    const styles = new Map<number, string>(); // a layout's style id → the layout's name
    let radius = NaN;
    let feathers = -1;
    const strokeOn: { name?: string; clip?: boolean }[] = []; // the layouts that carry a Stroke
    const Surface: Draw = (c) => {
      const start = c.f.objects.length;
      look = ATELIER.draw!.Surface!(c);
      const added = c.f.objects.slice(start);
      let id = -1; // slot ids from the artboard (0) on, in file order
      const byId = new Map<number, { name?: string; clip?: boolean }>();
      for (const [n, o] of added.entries()) {
        if ((defs[o.kind] as { id?: string }).id !== 'slot') continue;
        id++;
        const { name } = o.props as { name?: string };
        if (o.kind === 'LayoutComponent' && name) styles.set(id + 1, name);
        byId.set(id, o.props as { name?: string; clip?: boolean });
        if (o.kind === 'Stroke') strokeOn.push(byId.get((o.props as { parentId: number }).parentId)!);
        if (name === 'cell') radius = (added[n + 1]!.props as { cornerRadiusTL?: number }).cornerRadiusTL!;
      }
      feathers = added.filter((o) => o.kind === 'Feather').length;
      return look;
    };
    const font = (file: string) => readFileSync(themeFont(file));
    themeKit({ ...ATELIER, draw: { ...ATELIER.draw, Surface } }, font(ATELIER.font!.file), font(ATELIER.mono!.file));
    const shown = (variant: string) => Object.fromEntries(look!.switches!.variant!(variant)
      .filter(([, key]) => key === K.display).map(([style, , , display]) => [styles.get(style), display === 0]));
    for (const v of ['card', 'modal']) expect(shown(v), v).toEqual({ rim: true, cell: false });
    expect(shown('inset')).toEqual({ rim: false, cell: true });
    for (const v of ['panel', 'header', 'clear']) expect(shown(v), v).toEqual({ rim: false, cell: false });
    expect(radius).toBe(10);
    // `pulse`: the light of Surface.pulse (kits/kitgen/pulse.ts), over the card and clear until the trigger.
    expect(strokeOn.map(({ name, clip }) => [name, clip === true])).toEqual([['rim', true], ['cell', false], ['pulse', false]]);
    expect(feathers).toBe(0);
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
