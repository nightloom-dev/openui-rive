// b49.168 (AC-30, ADR-0021 p.3): Hardware's own Surface and Text after the reference (kits/kitgen/design/hardware):
// what the view model's values show, read off the drawing's look. The kit file is checked against the generator by
// kitgen.test.ts, the pixels by `npm run kit-compare -- hardware`.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { themeFont } from '../../kits/kitgen/build.ts';
import { K, type Cond, type Ctx, type Look, type Primitive } from '../../kits/kitgen/draw.ts';
import { hardware } from '../../kits/kitgen/kits/hardware/index.ts';
import { themeKit } from '../../kits/kitgen/theme.ts';
import { HARDWARE as th } from '../../kits/kitgen/themes.ts';

/** Runs the kit, keeping `name`'s look, the ids of its named objects and its props' enum values. */
function drawn(name: Primitive) {
  let look: Look | undefined;
  let enums: Record<string, string[]> = {};
  const names = new Map<string, number>();
  const spy = (c: Ctx) => {
    const add = c.f.add.bind(c.f);
    c.f.add = ((kind: string, props: { name?: string } = {}) => {
      const id = add(kind as never, props as never);
      if (props.name && !names.has(props.name)) names.set(props.name, id);
      return id;
    }) as typeof c.f.add;
    try {
      enums = c.spec(name).enums as Record<string, string[]>;
      return (look = hardware[name]!(c));
    } finally {
      c.f.add = add;
    }
  };
  themeKit({ ...th, draw: { ...hardware, [name]: spy } }, readFileSync(themeFont(th.font!.file)));
  /** The colors the one state of `layer` whose conditions hold for these values sets. */
  const layer = (name: string, vm: Record<string, string>) => {
    const holds = (c: Cond) => (vm[c.prop] === (typeof c.is === 'number' ? enums[c.prop]![c.is] : c.is)) !== !!c.not;
    const on = look!.layers![name]!.filter(([, conds]) => conds.every(holds));
    expect(on, JSON.stringify(vm)).toHaveLength(1);
    return [...new Set(on[0]![2].filter(([, k]) => k === K.color).map(([, , , v]) => v >>> 0))];
  };
  return { look: look!, enums, layer, named: (n: string) => names.get(n) ?? expect.fail(`no ${n}`) };
}

const alpha = (c: number, a: number) => ((c & 0xffffff) | (Math.round(a * 255) << 24)) >>> 0;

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

  it('the status LED lights in the tone color with its halo; neutral leaves it dark', () => {
    expect(led('neutral').length).toBeGreaterThan(0);
    expect(led('neutral').every((v) => v >>> 24 === 0)).toBe(true);
    for (const t of ['accent', 'positive', 'negative', 'warning']) {
      const mark = th.tones[t]!.mark >>> 0;
      expect(led(t), t).toContain(mark);
      expect(led(t), t).toContain(alpha(mark, 0.54));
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
