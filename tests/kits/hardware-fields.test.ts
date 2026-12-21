// b49.171 (AC-30, ADR-0021 p.3): Hardware's own Number, Input, Select and Icon after the reference
// (kits/kitgen/design/hardware): the digits the real runtime lights for the view model's values, and what the other
// fields' values switch, read off the drawing's look. The kit file is checked against the generator by kitgen.test.ts,
// the pixels by `npm run kit-compare -- hardware`.
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { K, type Key } from '../../kits/kitgen/draw.ts';
import { HARDWARE as th } from '../../kits/kitgen/themes.ts';
import { alpha, drawn } from './hardware-drawn.ts';
import { openArtboard, riveNode } from './rive-node.ts';

const lookOf = (name: Parameters<typeof drawn>[0]) => drawn(name).look;
const colors = (keys: Key[]) => keys.filter(([, , field]) => field === 'color').map(([, , , v]) => v >>> 0);

// The seven segments a…g each digit lights.
const GLYPHS: Record<string, string> = { abcdef: '0', bc: '1', abdeg: '2', abcdg: '3', bcfg: '4', acdfg: '5',
  acdefg: '6', abc: '7', abcdefg: '8', abcdfg: '9', '': ' ' };
const CELLS = ['sign', 'i6', 'i5', 'i4', 'i3', 'i2', 'i1', 'i0', 'point', 'f1', 'f2', 'f3', 'f4', 'after'];
const PITCH = 0.65 * 28; // one character of h1, Martian Mono 28 px

describe('Hardware Number (real runtime)', () => {
  let num: Awaited<ReturnType<typeof openArtboard>>;
  beforeAll(async () => {
    num = await openArtboard(await riveNode(), readFileSync('kits/hardware.riv'), 'Number');
  });
  afterAll(() => num.dispose());

  type Node = { scaleX: number; scaleY: number; worldTransform(): { tx: number } };
  const node = (n: string) => (num.ab.node(n) as unknown as Node | null) ?? expect.fail(`no ${n}`);
  const set = (value: number, decimals: number, seconds = 1) => {
    num.vmi.number('value')!.value = value;
    num.vmi.number('decimals')!.value = decimals;
    for (let t = 0; t < seconds; t += 0.016) num.step(0.016);
  };
  /** The row as it reads: each open cell (one pitch wide) as the character its lit segments draw. */
  const row = (negative = false) => {
    let out = '';
    for (let i = 0; i < CELLS.length - 1; i++) {
      const cell = CELLS[i]!;
      const width = node(CELLS[i + 1]!).worldTransform().tx - node(cell).worldTransform().tx;
      if (width < 0.5) continue;
      expect(width, cell).toBeCloseTo(PITCH, 1);
      const on = (n: string) => node(n).scaleX * node(n).scaleY > 0.5;
      if (cell === 'sign') out += on('minus') ? '-' : '?';
      else if (cell === 'point') out += '.';
      else out += GLYPHS[[...'abcdefg'].filter((s) => on(`${negative ? '-' : '+'}${cell}${s}`)).join('')] ?? '?';
    }
    return out;
  };

  it('lights the digits the host prints, rounded at decimals, with the minus and the point', () => {
    for (const [value, decimals, shown] of [[82745, 0, '82745'], [48250.8, 2, '48250.80'], [-3.25, 2, '-3.25'],
      [0.7, 1, '0.7'], [9.96, 1, '10.0'], [0, 0, '0'], [6, 0, '6']] as const) {
      set(value, decimals);
      expect(row(value < 0), `${value} ${decimals}`).toBe(shown);
      expect(row(value < 0)).toBe(value.toFixed(decimals));
    }
  });

  it('counts up to a new value at the width of the value set', () => {
    set(0, 0);
    set(82745, 0, 0.03);
    expect(row()).toMatch(/^ +[1-9]\d*$/); // five cells open, the leading ones blank, not 0
    expect(row()).not.toBe('82745');
    set(82745, 0);
    expect(row()).toBe('82745');
  });
});

describe('Hardware Number (look)', () => {
  it('the lamp test on enter: every unlit 8 lights in ink, then goes back to the dim glass', () => {
    const tracks = lookOf('Number').enter!.flatMap(([, t]) => t);
    expect(tracks).toHaveLength(11); // the 7 integer and 4 fraction cells
    const dim = alpha(th.ink, 0.055);
    for (const { key, frames } of tracks) {
      expect(key).toBe(K.color);
      expect(frames.map(([, v]) => v >>> 0)).toEqual([th.ink >>> 0, th.ink >>> 0, dim]);
      expect(frames.at(-1)![0]).toBe(th.motion.enter);
    }
  });
});

describe('Hardware Input, Select, Icon', () => {
  const NEGATIVE = th.tones.negative!.mark >>> 0;
  const ACCENT = th.tones.accent!.mark >>> 0;

  it('an invalid Input or Select lights the red LED; valid, it stays dark', () => {
    for (const name of ['Input', 'Select'] as const) {
      const invalid = lookOf(name).switches!.invalid!;
      expect(colors(invalid('true')), name).toContain(NEGATIVE);
      expect(colors(invalid('false')).every((v) => v >>> 24 === 0), name).toBe(true);
    }
  });

  it('an open Select lights its chevron in ink, closed it is muted', () => {
    const open = lookOf('Select').switches!.open!;
    expect(colors(open('true'))).toEqual([th.ink >>> 0]);
    expect(colors(open('false'))).toEqual([th.muted >>> 0]);
  });

  it('Icon: the glyph is silkscreen whatever the tone, the LED in accent or the tone\'s color', () => {
    const tone = lookOf('Icon').switches!.tone!;
    for (const t of ['neutral', 'accent', 'positive', 'negative', 'warning']) {
      const lit = colors(tone(t));
      expect(lit, t).toContain(th.tones[t === 'neutral' ? 'accent' : t]!.mark >>> 0);
      expect(lit.filter((v) => v >>> 24 === 0xff && v !== th.muted >>> 0).every((v) => v !== th.ink >>> 0), t).toBe(true);
      expect(lit, t).toContain(th.muted >>> 0);
    }
    expect(colors(tone('neutral'))).toContain(ACCENT);
  });
});
