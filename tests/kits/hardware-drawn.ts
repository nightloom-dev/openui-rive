// The Hardware kit run with a spy on one primitive (b49.168, b49.169, b49.170): its look, the ids of its named
// objects and its props' enum values, to read what the view model's values show off the drawing's look.
import { readFileSync } from 'node:fs';
import { expect } from 'vitest';
import { themeFont } from '../../kits/kitgen/build.ts';
import { K, type Cond, type Ctx, type Key, type Look, type Primitive } from '../../kits/kitgen/draw.ts';
import { hardware } from '../../kits/kitgen/kits/hardware/index.ts';
import { themeKit } from '../../kits/kitgen/theme.ts';
import { HARDWARE as th } from '../../kits/kitgen/themes.ts';

export function drawn(name: Primitive) {
  let look: Look | undefined;
  let enums: Record<string, string[]> = {};
  const names = new Map<string, number[]>();
  const spy = (c: Ctx) => {
    const add = c.f.add.bind(c.f);
    c.f.add = ((kind: string, props: { name?: string } = {}) => {
      const id = add(kind as never, props as never);
      if (props.name) names.set(props.name, [...(names.get(props.name) ?? []), id]);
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
  /** The keys of the one state of `layer` whose conditions hold for these values. */
  const keys = (name: string, vm: Record<string, unknown>): Key[] => {
    const holds = (c: Cond) => (vm[c.prop] === (typeof c.is === 'number' ? enums[c.prop]![c.is] : c.is)) !== !!c.not;
    const on = look!.layers![name]!.filter(([, conds]) => conds.every(holds));
    expect(on, JSON.stringify(vm)).toHaveLength(1);
    return on[0]![2];
  };
  /** The colors that state sets. */
  const layer = (name: string, vm: Record<string, unknown>) =>
    [...new Set(keys(name, vm).filter(([, k]) => k === K.color).map(([, , , v]) => v >>> 0))];
  /** The id of the `i`-th object named `n`. */
  const named = (n: string, i = 0) => names.get(n)?.[i] ?? expect.fail(`no ${n} #${i}`);
  return { look: look!, enums, keys, layer, named };
}

export const alpha = (c: number, a: number) => ((c & 0xffffff) | (Math.round(a * 255) << 24)) >>> 0;
