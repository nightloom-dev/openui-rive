// Hardware: its own drawing of Slider, Progress, Bar, Segment, Dot (ADR-0021 p.3), after the reference
// kits/kitgen/design/hardware (objects/Slider.md, LineChart.md `bars`; showcase .hw-slider, .hw-led).
// A primitive not here is drawn by primitives.ts from the theme. Arc keeps the shared band: its lamps (.hw-knob__ring)
// would need a DashPath after the TrimPath on one stroke, and the runtime draws that as uneven hatching, not lamps.
// A value is light, not a fill: it lights LEDs on one grid (a dashed stroke), the lit ones clipped to the value, so the
// ticks of every value and every bar line up. Everything stays inside the artboard rect (the e2e bounds the painted
// area): an LED's glow is a haze in its rect, not a blur past it.
// Not drawn: the peak that holds 650 ms and then falls (it remembers the last maximum: a script of the node, as the
// reference says), the readout on the cap, the flick and the detents of the fader (ADR-0021 p.7).
import { clear, DEFAULTS, FILL, K, middle, pad, PILL, SIZES, type Ctx, type Key, type Values } from '../../draw.ts';
import { paintInto, type Paint } from '../../effects.ts';
import { defs } from '../../riv.ts';
import { alpha, mix } from './materials.ts';

const SHEEN = 0xffffffff;
const SHADE = 0xff000000;
const LENS = 0xff040404; // an LED's dark lens (.hw-led)
const KEY = 0xff2a2b2e; // --key: the fader cap
const KEY_SIDE = 0xff0b0b0c; // --key-side: the cap's 2 px drop (shadow-raised)
const HOT = 0.5; // the white in a peak, a beam's core and an LED's hot spot (sheen 65 % at the LED's center)
// A grid line is GRID px long and its strokes GRID px thick: the clip of its layout cuts it to the rect.
// ponytail: a rect over GRID px long draws no ticks past it.
const GRID = 1600;
// The fader (240 × 48, in a page 4 × space = 32 px tall): the label row, the rail with the slot and the cap, the ladder
// under the slot. All of it fits 32 px: the cap clears the label's line, the ladder ends at the bottom edge.
const LABEL = 10; // the label's row: its line (firstLine 13.7 px of the 11/16 label) overflows it, its bottom at 11.8
const CAP = [12, 16] as const; // the cap's face; KEY_SIDE adds 2 px under it
const DROP = 2;
const CLEAR = 12.5; // the cap's top, under the label's line
const RING = 1 + 4; // the focus ring around the cap: 2 px wide, 3 px off it (outline-offset), its outer edge on the knob's
const SLOT = 6; // --slider-track, and 1 px of lit lip under it
const PITCH = 6; // px between the ladder's ticks; every MAJOR-th tick is taller
const MAJOR = 5;
const TICK = [4, 6] as const; // the ladder's tick and major tick, 1 px under the slot's lip (the reference: 5 and 8)
const REST = 0.62; // the ladder's brightness at rest (Slider.md "Покой"); under the cursor 1
const PIPE = [0.44, 0.76]; // the cap's light pipe at rest and under the cursor: .2 + .8 × lv, lv .3 and .7

/** A straight line from (0, 0) to (dx, dy). */
const line = (c: Ctx, shape: number, dx: number, dy: number) => {
  const p = c.f.add('PointsPath', { parentId: shape, isClosed: false });
  for (const [x, y] of [[0, 0], [dx, dy]]) c.f.add('StraightVertex', { parentId: p, x, y });
};

/** A row (`dy` 0) or column of LEDs in `parentId` from (x, y): a line `dx` or `dy` px long stroked `thickness` wide in
 * `color`, dashed `on` px, `off` px apart (no `dash`: solid). Returns the color's id. */
function leds(c: Ctx, parentId: number, color: number, thickness: number, dash?: [on: number, off: number],
  { x = 0, y = 0, dx = GRID, dy = 0 } = {}) {
  const shape = c.f.add('Shape', { parentId, x, y });
  line(c, shape, dx, dy);
  const stroke = c.f.add('Stroke', { parentId: shape, thickness });
  const id = c.f.add('SolidColor', { parentId: stroke, colorValue: color });
  if (dash) {
    const dashes = c.f.add('DashPath', { parentId: stroke, offset: 0, offsetIsPercentage: false });
    for (const length of dash) c.f.add('Dash', { parentId: dashes, length, lengthIsPercentage: false });
  }
  return id;
}

/** A gradient fill on `parentId`; returns its stops' ids. */
function painted(c: Ctx, parentId: number, paint: Exclude<Paint, number>) {
  const fill = c.f.add('Fill', { parentId });
  const gradient = c.f.peek('slot');
  paintInto(c.f, fill, paint);
  return paint.stops.map((_, i) => gradient + 1 + i);
}
/** Keys of gradient stops `ids` to `colors`. */
const stops = (ids: number[], colors: number[]): Key[] =>
  ids.map((id, i) => [id, defs.GradientStop.props.colorValue[0], 'color', colors[i]!]);

/** A flex pair in `parentId`: `lit` grows by `value` and `rest` by 1 - `value`, both clamped to 0..1 (Slider in
 * primitives.ts); `lit` clips what is drawn in it. */
function split(c: Ctx, parentId: number, style = {}) {
  const part = (name: string, converterId: number, props = {}) => {
    const id = c.f.add('LayoutComponent', { name, parentId, fractionalWidth: Number(DEFAULTS.Slider!.value),
      styleId: c.f.peek('slot') + 1, ...props });
    c.bindVm(K.frac, 'value', converterId);
    c.f.add('LayoutComponentStyle', { parentId: id, ...FILL, ...style });
    return id;
  };
  return { lit: part('lit', c.ids.clamped, { clip: true }), rest: () => part('rest', c.ids.flipped) };
}

/** A layer over the whole of `parentId` (a row); `back` pulls it back over the layer before it (margin -100 % of the
 * row's width). Of two siblings the runtime draws the earlier on top (the editor's hierarchy), so the lit LEDs go in
 * the first layer and the dim ones in the second. */
const layer = (c: Ctx, parentId: number, name: string, back = false) => c.layout(name, parentId,
  { widthUnitsValue: 2, layoutHeightScaleType: 1, ...back && { marginLeft: -100, marginLeftUnitsValue: 2 } }, { width: 100 });

export const values: Values = {
  // The fader: a slot milled into the panel, a cap of dark key with ribbed sides and a light pipe across it, and under
  // the slot a ladder of LEDs from the cap's leftmost to its rightmost center, lit up to the cap in accent. Under the
  // cursor the ladder wakes from 62 % to full and the pipe from 30 % to 70 %; pressed, the pipe lights fully. Focus:
  // the ring of the system (2 px, 3 px off) around the cap. The cap rides [lit, knob, rest] of the rail, so its left
  // edge is at value × (rail - knob) and its center over the ladder's lit end.
  Slider: (c) => {
    const { artboard, layout, fill, text, marker, interactive, th, RUN_STYLES, MUTED, ACCENT } = c;
    const ab = artboard('Slider', ...SIZES.Slider!);
    const root = layout('slider', ab, FILL);
    // Column-reverse: the rail comes first and is drawn over the label (the earlier sibling is on top), so the cap
    // and its ring may rise into the label's row; the slot is the rail's top, the ladder under it.
    const body = layout('body', root, { ...FILL, flexDirectionValue: 1 });
    const rail = layout('rail', body, { ...FILL, flexDirectionValue: 0 });
    // The slot: inset glass with its lit lip under it, as one gradient (the slot's height is fixed).
    const [w, h] = CAP;
    // The cap is centered on the slot: the slot's top is (h + DROP - SLOT - 1) / 2 under the cap's.
    const slot = layout('slot', rail, { layoutWidthScaleType: 1, layoutAlignmentType: 3, cornerRadiusTL: SLOT / 2,
      ...pad(CLEAR + (h + DROP - SLOT - 1) / 2 - LABEL, ['Top'], 'margin') }, { height: SLOT + 1 });
    painted(c, slot, { kind: 'linear', from: [0, 0], to: [0, SLOT + 1], stops: [[0, mix(c.surface('inset').bg, SHADE, 0.9)],
      [0.4, c.surface('inset').bg], [SLOT / (SLOT + 1), c.surface('inset').bg], [SLOT / (SLOT + 1), alpha(SHEEN, 0.055)]] });
    const { rest } = split(c, slot);
    marker('bendFrom', slot, 0, SLOT / 2); // the bend (KIT.md Slider.bent): the glass's center line
    // The knob is the cap and the room of its focus ring: the ring is the knob's stroke, 1 px in from its flex box.
    const knob = layout('knob', slot, { cornerRadiusTL: 3 + RING - 1, flexDirectionValue: 0, ...pad(1, undefined, 'margin'),
      ...pad(RING - 1) }, { width: w + 2 * (RING - 1), height: h + DROP + 2 * (RING - 1) });
    const ring = c.stroke(knob, clear(th.focus.color), th.focus.width);
    const cap = layout('cap', knob, { ...FILL, cornerRadiusTL: 3, flexDirectionValue: 0 });
    fill(cap, KEY_SIDE);
    marker('bendThumb', cap, w / 2, (h + DROP) / 2);
    const face = layout('face', cap, { layoutWidthScaleType: 1, cornerRadiusTL: 3, layoutAlignmentType: 4 }, { height: h });
    painted(c, face, { kind: 'linear', from: [0, 0], to: [w, 0], stops: [[0, mix(KEY, SHADE, 0.35)],
      [0.22, mix(KEY, SHEEN, 0.12)], [0.5, KEY], [0.78, mix(KEY, SHEEN, 0.12)], [1, mix(KEY, SHADE, 0.35)]] });
    painted(c, face, { kind: 'linear', from: [0, 0], to: [0, h], stops: [[0, alpha(SHEEN, 0.2)],
      [1 / h, alpha(SHEEN, 0.14)], [0.3, clear(SHEEN)], [1, alpha(SHADE, 0.3)]] });
    const pipe = layout('pipe', face, { cornerRadiusTL: 1 }, { width: 2, height: h - 6 });
    const glow = fill(pipe, mix(LENS, ACCENT, PIPE[0]!));
    const pressedGlow = fill(pipe, clear(ACCENT));
    rest();
    // The slot's right end: a 0 px item after [lit, knob, rest], centered on the slot's SLOT + 1 px.
    marker('bendTo', layout('end', slot, {}, { width: 0, height: 0 }), 0, SLOT / 2 - (SLOT + 1) / 2);
    // The ladder: dim LEDs on the grid, the lit ones over them in `lit`, both from the cap's leftmost center.
    const ladder = layout('ladder', rail, { ...FILL, ...pad(RING + w / 2, ['Left', 'Right']) });
    const scale = layout('scale', ladder, { ...FILL }, { clip: true });
    marker('bendTicks', scale, 1, 1); // the first LED's top middle
    const off = mix(c.surface('card').bg, c.INK, 0.16);
    const tick = (parentId: number, color: number) => [
      leds(c, parentId, color, TICK[0], [2, PITCH - 2], { y: 1 + TICK[0] / 2 }),
      leds(c, parentId, color, TICK[1], [2, PITCH * MAJOR - 2], { y: 1 + TICK[1] / 2 })];
    const { lit, rest: unlit } = split(c, layer(c, scale, 'on'));
    const haze = painted(c, lit, { kind: 'linear', from: [0, 0], to: [0, 2 * (1 + TICK[1] / 2)], stops: [[0, clear(ACCENT)],
      [0.45, alpha(ACCENT, 0.08)], [1, clear(ACCENT)]] });
    const on = tick(lit, mix(off, ACCENT, REST));
    unlit();
    tick(layer(c, scale, 'off', true), off);
    text(layout('label', body, { layoutWidthScaleType: 1 }, { height: LABEL }), 'label', RUN_STYLES.Slider!, MUTED, middle);
    const awake = (yes: boolean): Key[] => [...on.map((id): Key => [id, K.color, 'color', yes ? ACCENT : mix(off, ACCENT, REST)]),
      [glow, K.color, 'color', mix(LENS, ACCENT, PIPE[yes ? 1 : 0]!)],
      ...stops([haze[1]!], [alpha(ACCENT, yes ? 0.14 : 0.08)])];
    return interactive({ root, body, ab,
      focus: (v) => [ring.color, K.color, 'color', v === 'true' ? th.focus.color : clear(th.focus.color)] }, {
      hover: (v) => awake(v === 'true'),
      pressed: (v) => [[pressedGlow, K.color, 'color', v === 'true' ? ACCENT : clear(ACCENT)]],
      bent: (v) => [[rail, K.opacity, 'double', v === 'true' ? 0 : 1]], // the host draws the rail bent; the label stays
    });
  },
  // An LED ladder in an inset slot: dim LEDs over the whole slot, lit in accent up to `value`, the brightest at the
  // lit end (where the reference's peak stands).
  Progress: (c) => {
    const { layout, artboard, fill, ACCENT } = c;
    const ab = artboard('Progress', ...SIZES.Progress!);
    const slot = layout('progress', ab, { ...FILL, cornerRadiusTL: 2 });
    fill(slot, c.surface('inset').bg);
    const glass = layout('glass', slot, { ...FILL, ...pad(1, undefined, 'margin') }, { clip: true });
    const { lit, rest } = split(c, layer(c, glass, 'on'), { layoutAlignmentType: 5 });
    fill(lit, alpha(ACCENT, 0.12));
    fill(layout('peak', lit, { layoutHeightScaleType: 1 }, { width: 2 }), mix(ACCENT, SHEEN, HOT));
    leds(c, lit, ACCENT, 2 * GRID, [3, 2]);
    rest();
    leds(c, layer(c, glass, 'off', true), mix(c.surface('card').bg, c.INK, 0.16), 2 * GRID, [3, 2]);
    return { root: slot };
  },
  // A column of LEDs (LineChart `bars`): rows from the base, so the rows of every bar line up, the top row hot (the
  // peak). The host sizes the rect to `value`; the bar grows from its base on enter, as in primitives.ts.
  Bar: (c) => {
    const { f, th, artboard, layout, mark } = c;
    const ab = artboard('Bar', ...SIZES.Bar!, { flexDirectionValue: 0, layoutAlignmentType: 6 });
    const root = f.add('LayoutComponent', { name: 'bar', parentId: ab, width: 100, height: 100, clip: true,
      styleId: f.peek('slot') + 1 });
    f.add('LayoutComponentStyle', { parentId: root, widthUnitsValue: 2, heightUnitsValue: 2 });
    const wash = c.fill(root, alpha(mark('neutral'), 0.14));
    const ROW: [number, number] = [4, 2];
    // Vertical: the rows go up from an anchor at the base; the peak is a line along the top, in the earlier sibling
    // (drawn over the later one).
    const v = layout('v', root, { ...FILL, flexDirectionValue: 0 });
    const peak = [leds(c, layout('fill', v, FILL), mark('neutral'), 2, undefined, { x: -GRID, y: 1, dx: 2 * GRID })];
    const rows = leds(c, layout('base', v, { layoutWidthScaleType: 1 }, { height: 0 }), mark('neutral'), 2 * GRID, ROW,
      { dx: 0, dy: -GRID });
    // Horizontal (row-reverse: the anchor at the right end comes first): the rows go right from the left edge; the
    // peak is a line along the right end.
    const hz = layout('h', root, { ...FILL, flexDirectionValue: 3, displayValue: 1 });
    peak.push(leds(c, layout('end', hz, { layoutHeightScaleType: 1 }, { width: 0 }), mark('neutral'), 2, undefined,
      { x: -1, y: -GRID, dx: 0, dy: 2 * GRID }));
    const cols = leds(c, layout('fill', hz, FILL), mark('neutral'), 2 * GRID, ROW);
    const grow = (key: number) => [{ object: root, key, field: 'double' as const,
      frames: th.motion.grow.map(([frame, value]): [number, number] => [frame, 100 * value]) }];
    return {
      root,
      switches: {
        tone: (t) => [[wash, K.color, 'color', alpha(mark(t), 0.14)], ...[rows, cols].map((id): Key => [id, K.color, 'color', mark(t)]),
          ...peak.map((id): Key => [id, K.color, 'color', mix(mark(t), SHEEN, HOT)])],
        horizontal: (on) => [[v + 1, K.display, 'uint', on === 'true' ? 1 : 0], [hz + 1, K.display, 'uint', on === 'true' ? 0 : 1]],
      },
      enter: [[[{ prop: 'horizontal', is: false }], grow(K.height)], [[{ prop: 'horizontal', is: true }], grow(K.width)]],
    };
  },
  // A beam (the scope's trace): the tone with a hot core along its middle, 40 % of its thickness.
  Segment: (c) => {
    const { artboard, layout, fill, mark } = c;
    const ab = artboard('Segment', ...SIZES.Segment!);
    const root = layout('segment', ab, { ...FILL, cornerRadiusTL: PILL, layoutAlignmentType: 3 });
    const beam = fill(root, mark('neutral'));
    const core = fill(layout('core', root, { layoutWidthScaleType: 1, heightUnitsValue: 2, cornerRadiusTL: PILL },
      { height: 40 }), mix(mark('neutral'), SHEEN, HOT));
    return { root, switches: { tone: (t) => [[beam, K.color, 'color', mark(t)],
      [core, K.color, 'color', mix(mark(t), SHEEN, HOT)]] } };
  },
  // An LED: its light, a hot spot up and left (.hw-led::before), in a halo that fills the rest of the rect.
  Dot: (c) => {
    const { artboard, layout, mark } = c;
    const [d] = SIZES.Dot!;
    const ab = artboard('Dot', ...SIZES.Dot!);
    const root = layout('dot', ab, { ...FILL, cornerRadiusTL: PILL, layoutAlignmentType: 4 });
    const halo = painted(c, root, { kind: 'radial', from: [d / 2, d / 2], to: [d, d / 2],
      stops: [[0.5, alpha(mark('neutral'), 0.55)], [1, alpha(mark('neutral'), 0.12)]] });
    const lamp = layout('light', root, { cornerRadiusTL: PILL, widthUnitsValue: 2, heightUnitsValue: 2 },
      { width: 64, height: 64 });
    const l = 0.64 * d;
    const light = painted(c, lamp, { kind: 'radial', from: [0.42 * l, 0.36 * l], to: [l, l],
      stops: [[0, mix(mark('neutral'), SHEEN, HOT)], [0.62, mark('neutral')]] });
    return { root, switches: { tone: (t) => [...stops(halo, [alpha(mark(t), 0.55), alpha(mark(t), 0.12)]),
      ...stops(light, [mix(mark(t), SHEEN, HOT), mark(t)])] } };
  },
};

