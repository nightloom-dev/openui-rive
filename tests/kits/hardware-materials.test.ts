// b49.168 (AC-30, ADR-0021 p.3): Hardware's own Surface and Text after the reference (kits/kitgen/design/hardware):
// what the view model's values show, read off the drawing's look. The kit file is checked against the generator by
// kitgen.test.ts, the pixels by `npm run kit-compare -- hardware`.
import { describe, expect, it } from 'vitest';
import { K } from '../../kits/kitgen/draw.ts';
import { HARDWARE as th } from '../../kits/kitgen/themes.ts';
import { alpha, drawn } from './hardware-drawn.ts';

describe('Hardware Surface', () => {
  const { look, named } = drawn('Surface');
  const shown = (variant: string) => {
    const keys = look.switches!.variant!(variant);
    const display = (id: number) => keys.find(([o, k]) => o === id + 1 && k === K.display)?.[3];
    return { module: display(named('module')) === 0, inset: display(named('inset')) === 0 };
  };
  const led = (t: string) => look.switches!.tone!(t).map(([, , , v]) => v >>> 0);

  it('a module for card, panel, modal and header; a recessed cell for inset; nothing for clear', () => {
    for (const v of ['card', 'panel', 'modal', 'header']) expect(shown(v), v).toEqual({ module: true, inset: false });
    expect(shown('inset')).toEqual({ module: false, inset: true });
    expect(shown('clear')).toEqual({ module: false, inset: false });
  });

  it('the status LED lights in the tone color with its halo; a neutral module is lit green, a neutral cell dark', () => {
    const green = th.tones.positive!.mark >>> 0;
    const grey = th.tones.neutral!.mark & 0xffffff;
    expect(led('neutral')).toContain(green);
    expect(led('neutral')).toContain(alpha(green, 0.54));
    expect(led('neutral').filter((v) => (v & 0xffffff) === grey).every((v) => v >>> 24 === 0)).toBe(true);
    for (const t of ['accent', 'positive', 'negative', 'warning']) {
      const mark = th.tones[t]!.mark >>> 0;
      expect(led(t), t).toContain(mark);
      expect(led(t), t).toContain(alpha(mark, 0.54));
    }
  });

  it('the LED flares on enter, patched and pulse, and is out again before the frame a host settles on (30)', () => {
    for (const tracks of [look.enter![0]![1], look.patched!, look.pulse!]) {
      const lights = tracks.filter((t) => t.key === K.opacity);
      expect(lights.length).toBeGreaterThan(0);
      for (const { frames } of lights) {
        expect(Math.max(...frames.map(([, v]) => v))).toBeGreaterThan(0);
        expect(frames.at(-1)![1]).toBe(0);
        expect(frames.at(-1)![0]).toBeLessThanOrEqual(30);
      }
    }
  });
});

describe('Hardware Text', () => {
  const { enums, layer } = drawn('Text');

  it('silkscreen in ink, captions in ink-muted, a toned text in its tone whatever its style', () => {
    for (const style of enums.style!) {
      expect(layer('ink', { tone: 'neutral', style }), style).toEqual([style === 'caption' ? th.muted : th.ink]);
      for (const tone of ['accent', 'positive', 'negative', 'warning']) {
        expect(layer('ink', { tone, style }), `${tone} ${style}`).toEqual([th.tones[tone]!.mark]);
      }
    }
  });
});
