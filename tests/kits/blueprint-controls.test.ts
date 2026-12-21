// b49.161 (AC-30, ADR-0021 p.3): Blueprint's own Button, Tab, Toggle, Tag, MenuItem after the reference
// (kits/kitgen/design/blueprint): what each state shows, read off the drawing's look, and where the extension
// lines, the hatch and the Toggle's focus ring land in the real runtime.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { themeFont } from '../../kits/kitgen/build.ts';
import { clear, K, type Cond, type Ctx, type Look, type Primitive } from '../../kits/kitgen/draw.ts';
import { blueprint } from '../../kits/kitgen/kits/blueprint/index.ts';
import { themeKit } from '../../kits/kitgen/theme.ts';
import { BLUEPRINT as th } from '../../kits/kitgen/themes.ts';
import { openArtboard, riveNode } from './rive-node.ts';

type Obj = { id: number; kind: string; props: Record<string, unknown> };

/** Runs the kit, keeping `name`'s look, its objects (ids are the artboard's) and its props' enum values. */
function drawn(name: Primitive) {
  let look: Look | undefined;
  const objs: Obj[] = [];
  let enums: Record<string, string[]> = {};
  const spy = (c: Ctx) => {
    const add = c.f.add.bind(c.f);
    c.f.add = ((kind: string, props: Record<string, unknown> = {}) => {
      const id = add(kind as never, props as never);
      objs.push({ id, kind, props });
      return id;
    }) as typeof c.f.add;
    try {
      enums = c.spec(name).enums as Record<string, string[]>;
      return (look = blueprint[name]!(c));
    } finally {
      c.f.add = add;
    }
  };
  themeKit({ ...th, draw: { ...blueprint, [name]: spy } }, readFileSync(themeFont(th.font!.file)));
  const ab = objs.findIndex((o) => o.kind === 'Artboard');
  const mine = objs.slice(ab).filter((o) => o.id >= 0 && o.kind !== 'Artboard' || o === objs[ab]);
  const named = (n: string) => mine.find((o) => o.props.name === n)?.id ?? expect.fail(`no ${n}`);
  const kids = (parent: number, kind: string) => mine.filter((o) => o.props.parentId === parent && o.kind === kind).map((o) => o.id);
  /** The SolidColor of every Fill of `parent`, in order. */
  const fills = (parent: number) => kids(parent, 'Fill').flatMap((fl) => kids(fl, 'SolidColor'));
  /** The color of every stroke of `parent` with a DashPath, a TrimPath or neither (`plain`). */
  const strokes = (parent: number) => kids(parent, 'Stroke').map((s) => ({
    stroke: s, paint: kids(s, 'SolidColor')[0]!, dashed: kids(s, 'DashPath').length > 0, trimmed: kids(s, 'TrimPath').length > 0 }));
  /** Every key the look sets for these view model values: each switch, and the one state of each layer whose
   * conditions hold. A layer with no state or two for the values fails. */
  const at = (vm: Record<string, string | boolean>) => {
    const holds = (c: Cond) => {
      const v = vm[c.prop] ?? expect.fail(`no value for ${c.prop}`);
      const is = typeof c.is === 'number' ? enums[c.prop]![c.is] : c.is;
      return (v === is) !== !!c.not;
    };
    const keys = new Map<string, number>();
    const set = (k: [number, number, string, number]) => keys.set(`${k[0]}/${k[1]}`, k[3]);
    for (const [prop, f] of Object.entries(look!.switches ?? {})) f(String(vm[prop] ?? expect.fail(`no value for ${prop}`))).forEach(set);
    for (const [layer, states] of Object.entries(look!.layers ?? {})) {
      const on = states.filter(([, conds]) => conds.every(holds));
      expect(on.map(([s]) => s), `${layer} at ${JSON.stringify(vm)}`).toHaveLength(1);
      on[0]![2].forEach(set);
    }
    return { color: (id: number) => keys.get(`${id}/${K.color}`), opacity: (id: number) => keys.get(`${id}/${K.opacity}`) };
  };
  return { look: look!, named, kids, fills, strokes, at, enums };
}

const bools = [false, true];
const INK = th.ink;
const FAINT = 0xff6f8fb2;
const LINE_STRONG = 0xc7f1f4ee;

describe('Blueprint Button', () => {
  const d = drawn('Button');
  const body = d.named('body');
  const [bg, veil] = d.fills(body);
  const outline = d.strokes(body).find((s) => s.trimmed)!;
  const rim = d.strokes(body).find((s) => s.dashed)!;
  const label = d.fills(d.kids(d.kids(d.named('label'), 'Text')[0]!, 'TextStylePaint')[0]!)[0]!;
  const all = d.enums.variant!.flatMap((variant) => bools.flatMap((hover) => bools.flatMap((pressed) => bools.flatMap((disabled) =>
    bools.map((focused) => ({ variant, hover, pressed, disabled, focused }))))));

  it('the hatch shows only while an enabled key is pressed; extension lines only under the pointer', () => {
    for (const vm of all) {
      const s = d.at(vm);
      expect(s.opacity(d.named('hatch')), JSON.stringify(vm)).toBe(vm.pressed && !vm.disabled ? 1 : 0);
      for (const row of ['ext-top', 'ext-bottom']) expect(s.opacity(d.named(row)), JSON.stringify(vm)).toBe(vm.hover && !vm.disabled ? 1 : 0);
    }
  });

  it('primary is filled with ink, secondary outlined, ghost only text; disabled is a dashed ink-faint outline', () => {
    const rest = { hover: false, pressed: false, disabled: false, focused: false };
    const look = (variant: string, more = {}) => d.at({ ...rest, variant, ...more });
    expect(look('primary').color(bg!)).toBe(INK);
    expect(look('primary').color(outline.paint)! >>> 24).toBe(0);
    expect(look('secondary').color(bg!)! >>> 24).toBe(0);
    expect(look('secondary').color(outline.paint)).toBe(LINE_STRONG);
    expect(look('secondary', { hover: true }).color(veil!)).toBe(th.veil.hover);
    expect(look('tertiary').color(bg!)! >>> 24).toBe(0);
    expect(look('tertiary').color(outline.paint)! >>> 24).toBe(0);
    for (const variant of d.enums.variant!) {
      expect(look(variant).color(rim.paint)! >>> 24, variant).toBe(0);
      const off = look(variant, { disabled: true });
      expect(off.color(rim.paint), variant).toBe(FAINT);
      expect(off.color(outline.paint)! >>> 24, variant).toBe(0);
      expect(off.color(bg!)! >>> 24, variant).toBe(0);
    }
    expect(look('primary').color(label)).toBe(th.paper);
    expect(look('tertiary').color(label)).toBe(th.muted);
    expect(look('tertiary', { hover: true }).color(label)).toBe(INK);
    expect(look('primary', { disabled: true }).color(label)).toBe(FAINT);
  });

  it('the pen draws the outline on enter; the focus ring is dashed', () => {
    const trim = d.kids(outline.stroke, 'TrimPath')[0]!;
    expect(d.look.enter?.[0]?.[1].map((t) => [t.object, t.frames.at(-1)![1]])).toEqual([[trim, 1]]);
    const ring = d.strokes(d.look.root)[0]!;
    expect(ring.dashed).toBe(true);
    expect(d.at({ ...all[0]!, focused: true }).color(ring.paint)).toBe(th.focus.color);
    expect(d.at({ ...all[0]!, focused: false }).color(ring.paint)).toBe(clear(th.focus.color));
  });
});

describe.each([['Tab', 'active'], ['MenuItem', 'selected']] as const)('Blueprint %s', (name, prop) => {
  const d = drawn(name);
  const rim = d.strokes(d.named('body')).find((s) => s.dashed)!;
  it(`a dashed ink frame round the ${prop} one, ink-faint when disabled; the hatch when pressed`, () => {
    for (const on of bools) for (const hover of bools) for (const pressed of bools) for (const disabled of bools) {
      const vm = { [prop]: on, hover, pressed, disabled, focused: false };
      const s = d.at(vm);
      expect(s.color(rim.paint), JSON.stringify(vm)).toBe(!on ? (s.color(rim.paint)! & 0xffffff) >>> 0 : disabled ? FAINT : INK);
      expect(s.color(rim.paint)! >>> 24, JSON.stringify(vm)).toBe(on ? 0xff : 0);
      expect(s.opacity(d.named('hatch')), JSON.stringify(vm)).toBe(pressed && !disabled ? 1 : 0);
    }
  });
});

describe('Blueprint Toggle', () => {
  const d = drawn('Toggle');
  it('the focus ring goes round the box, not the artboard', () => {
    const ring = d.strokes(d.named('well'))[0]!;
    expect(ring.dashed).toBe(true);
    const vm = { kind: 'checkbox', checked: false, hover: false, pressed: false, disabled: false };
    expect(d.at({ ...vm, focused: true }).color(ring.paint)).toBe(th.focus.color);
    expect(d.at({ ...vm, focused: false }).color(ring.paint)! >>> 24).toBe(0);
    for (const s of d.strokes(d.look.root)) expect(d.at({ ...vm, focused: true }).color(s.paint)).toBeUndefined();
  });
  it('a line-strong box, ink when checked, a dashed ink-faint one when disabled', () => {
    const [line, rim] = [d.strokes(d.named('track')).find((s) => !s.dashed)!, d.strokes(d.named('track')).find((s) => s.dashed)!];
    for (const kind of d.enums.kind!) for (const checked of bools) for (const hover of bools) for (const disabled of bools) {
      const s = d.at({ kind, checked, hover, pressed: false, disabled, focused: false });
      expect(s.color(line.paint), kind).toBe(disabled ? clear(LINE_STRONG) : checked || hover ? INK : LINE_STRONG);
      expect(s.color(rim.paint), kind).toBe(disabled ? FAINT : clear(FAINT));
    }
  });
});

describe('Blueprint Tag', () => {
  const d = drawn('Tag');
  it('neutral is an outline on the sheet, a tone is its mark over its tint', () => {
    const [bg] = d.fills(d.named('tag'));
    const edge = d.strokes(d.named('tag'))[0]!;
    expect(d.at({ tone: 'neutral' }).color(bg!)! >>> 24).toBe(0);
    expect(d.at({ tone: 'neutral' }).color(edge.paint)).toBe(th.line);
    expect(d.at({ tone: 'negative' }).color(bg!)).toBe(th.tones.negative!.tint);
    expect(d.at({ tone: 'negative' }).color(edge.paint)).toBe(th.tones.negative!.mark);
  });
});

// A looping layer keeps the frame from ever settling (a focused or selected key would redraw for ever, e2e AC-15
// waits for a still frame): the dashes stand still.
it.each(['Button', 'Tab', 'MenuItem', 'Toggle', 'Tag'] as const)('Blueprint %s has no looping layer', (name) => {
  expect(drawn(name).look.loop).toBeUndefined();
});

describe('Blueprint kit in the runtime', () => {
  const open = async (name: string, w: number, h: number) => {
    const o = await openArtboard(await riveNode(), new Uint8Array(readFileSync(new URL('../../kits/blueprint.riv', import.meta.url))), name);
    o.ab.width = w;
    o.ab.height = h;
    o.step();
    const at = (n: string) => {
      const t = o.ab.node(n).worldTransform();
      return [t.tx, t.ty];
    };
    return { o, at };
  };

  it.each([[200, 40], [320, 56]])('extension lines run STUB px past the corners of the key (%i×%i)', async (w, h) => {
    const { at } = await open('Button', w, h);
    const g = th.focus.gap; // the key's edge
    expect(at('body')).toEqual([g, g]);
    // stubs across: from the artboard edge to the corner, centered on the key's top and bottom edge
    expect(at('ext-top-left')).toEqual([0, g - 0.5]);
    expect(at('ext-top-right')).toEqual([w - g, g - 0.5]);
    expect(at('ext-bottom-left')).toEqual([0, h - g - 0.5]);
    expect(at('ext-bottom-right')).toEqual([w - g, h - g - 0.5]);
    // stubs along: centered on the key's side, from the artboard edge to the corner
    expect(at('ext-top-left-v')).toEqual([g - 0.5, 0]);
    expect(at('ext-top-right-v')).toEqual([w - g - 0.5, 0]);
    expect(at('ext-bottom-left-v')).toEqual([g - 0.5, h - g - 0.5]);
    expect(at('ext-bottom-right-v')).toEqual([w - g - 0.5, h - g - 0.5]);
  });

  it('the hatch runs at 45° from the corner of the face', async () => {
    const { o, at } = await open('Button', 200, 40);
    expect(at('hatch')).toEqual(at('face'));
    const t = o.ab.node('hatch').worldTransform();
    expect([t.xx, t.xy, t.yx, t.yy].map((v) => Math.round(v * 1000) / 1000)).toEqual([0.707, 0.707, -0.707, 0.707]);
  });

  it('the Toggle ring is 3 px round the box and inside the artboard', async () => {
    const { at } = await open('Toggle', 160, 28);
    const [wx = 0, wy = 0] = at('well');
    const [tx = 0, ty = 0] = at('track');
    expect([tx - wx, ty - wy]).toEqual([3, 3]);
    expect(ty + 8).toBe(14); // the 16 px box centered in the 28 px artboard
    expect(wx - th.focus.width / 2).toBeGreaterThanOrEqual(0);
    expect(wy - th.focus.width / 2).toBeGreaterThanOrEqual(0);
  });
});
