// b49.169 (AC-30, ADR-0021 p.3): Hardware's own Button, Tab, Toggle, Tag and MenuItem after the reference
// (kits/kitgen/design/hardware): what the view model's values show, read off the drawing's look. The kit file is
// checked against the generator by kitgen.test.ts, the pixels by `npm run kit-compare -- hardware`.
import { describe, expect, it } from 'vitest';
import { K, PILL, type Key } from '../../kits/kitgen/draw.ts';
import { defs } from '../../kits/kitgen/riv.ts';
import { HARDWARE as th } from '../../kits/kitgen/themes.ts';
import { alpha, drawn } from './hardware-drawn.ts';

const MARGIN_TOP = defs.LayoutComponentStyle.props.marginTop[0];
const STOP = defs.GradientStop.props.colorValue[0];
const SCALE_X = defs.Shape.props.scaleX[0];
const ACCENT = th.tones.accent!.mark >>> 0;
const values = (keys: Key[], object: number, key: number) =>
  keys.filter(([o, k]) => o === object && k === key).map(([, , , v]) => v);
/** The colors `keys` set: paints and gradient stops. */
const colors = (keys: Key[]) => keys.filter(([, k]) => k === K.color || k === STOP).map(([, , , v]) => v >>> 0);
const dark = (cs: number[]) => cs.every((v) => v >>> 24 === 0);

describe('Hardware Button', () => {
  const { look, keys, layer, named } = drawn('Button');
  const cap = named('cap') + 1;

  it('a press takes the cap 2.6 px down onto its wall', () => {
    expect(values(keys('pressed', { pressed: true, disabled: false }), cap, MARGIN_TOP)).toEqual([2.6]);
    expect(values(keys('pressed', { pressed: false }), cap, MARGIN_TOP)).toEqual([0]);
  });

  it('the LED warms to 55 % accent on hover and burns in full on a press', () => {
    expect(layer('hover', { hover: true, disabled: false })).toContain(alpha(ACCENT, 0.55));
    expect(dark(layer('hover', { hover: false }))).toBe(true);
    expect(layer('pressed', { pressed: true, disabled: false })).toContain(ACCENT);
  });

  it('primary a light key, secondary the dark one, danger the negative key, ghost no cap', () => {
    const stops = (variant: string) =>
      look.switches!.variant!(variant).filter(([, k]) => k === STOP).map(([, , , v]) => v >>> 0);
    expect(stops('primary')).toHaveLength(3);
    expect(stops('primary')[1]).toBe(th.ink >>> 0);
    expect(stops('secondary')[1]).toBe(th.buttons.secondary!.bg >>> 0);
    expect(stops('danger')[1]).toBe(th.tones.negative!.mark >>> 0);
    expect(dark(stops('tertiary'))).toBe(true);
  });
});

describe('Hardware Tab', () => {
  const { look } = drawn('Tab');

  it('the active tab lights its LED in accent and its label in ink; the others are dark and muted', () => {
    expect(colors(look.switches!.active!('true'))).toEqual(expect.arrayContaining([ACCENT, th.ink >>> 0]));
    const idle = colors(look.switches!.active!('false'));
    expect(idle).toContain(th.muted >>> 0);
    expect(idle).not.toContain(ACCENT);
  });
});

describe('Hardware Toggle', () => {
  const { look, named } = drawn('Toggle');
  const shown = (kind: string) => {
    const keys = look.switches!.kind!(kind);
    const display = (n: string) => values(keys, named(n) + 1, K.display)[0];
    return { lever: display('lever') === 0, cell: display('cell') === 0,
      round: values(keys, named('cell') + 1, K.radius)[0] === PILL };
  };

  it('switch is a lever; checkbox a square cell, radio a round one', () => {
    expect(shown('switch')).toMatchObject({ lever: true, cell: false });
    expect(shown('checkbox')).toEqual({ lever: false, cell: true, round: false });
    expect(shown('radio')).toEqual({ lever: false, cell: true, round: true });
  });

  it('checked throws the lever (its shadow and shine too) to the other side and lights the LEDs in positive', () => {
    const lever = (v: string) =>
      ['shaft', 'tip', 'cast', 'shine'].map((n) => values(look.switches!.checked!(v), named(n), SCALE_X)[0]);
    expect(lever('true')).toEqual([-1, -1, -1, -1]);
    expect(lever('false')).toEqual([1, 1, 1, 1]);
    expect(colors(look.switches!.checked!('true'))).toContain(th.tones.positive!.mark >>> 0);
    expect(colors(look.switches!.checked!('false'))).not.toContain(th.tones.positive!.mark >>> 0);
  });
});

describe('Hardware Tag and MenuItem', () => {
  it('a Tag lights its LED in the tone; neutral leaves it dark', () => {
    const { look } = drawn('Tag');
    expect(dark(colors(look.switches!.tone!('neutral')))).toBe(true);
    for (const t of ['accent', 'positive', 'negative', 'warning']) {
      expect(colors(look.switches!.tone!(t)), t).toContain(th.tones[t]!.mark >>> 0);
    }
  });

  it('the selected MenuItem lights its LED in accent', () => {
    const { look } = drawn('MenuItem');
    expect(colors(look.switches!.selected!('true'))).toContain(ACCENT);
    expect(colors(look.switches!.selected!('false'))).not.toContain(ACCENT);
  });
});
