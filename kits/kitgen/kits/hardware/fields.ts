// Hardware: its own drawing of Number, Input, Select, Image, Icon (ADR-0021 p.3), after the reference
// kits/kitgen/design/hardware (objects/Number.md, README "Иконки"; showcase .hw-inset, .hw-led).
// A primitive not here is drawn by primitives.ts from the theme.
import { clear, FILL, K, pad, SIZES, type Ctx, type Fields, type Key, type Track } from '../../draw.ts';
import { innerShadow, paintInto, rectangle } from '../../effects.ts';
import { DRAW } from '../../primitives.ts';
import { CLOCKWISE, defs, type RivFile } from '../../riv.ts';
import { alpha, CELL, cell, led, paintGlass, SHADE } from './materials.ts';

// The segment glyph (Number.md: seven bevelled bars on a 60 × 100 cell, slanted 5°): H px tall, W wide, bars T thick,
// G px apart, in a cell one character of the h1 font wide (Martian Mono: every advance is 650/1000 em), M px of room
// above and below for the glow.
const H = 24;
const W = 12.5;
const T = 2.8;
const G = 0.5;
const M = 4;
const ADVANCE = 0.65;
const SLANT = Math.tan((5 * Math.PI) / 180);
const UNLIT = 0.055; // the unlit segments seen on the glass
const AFTERGLOW = 0.2; // s a segment takes to go out (it lights at once), so the old digit shows through the new one
const LAMP = 10; // frames of the lamp test on enter: every cell shows 8
// ponytail: VM numbers are float32, ~7 significant digits: an 8th digit may read one off, and an integer from 2^23 (8.4M)
// on rounds up by its added half unit (9999999 reads 0000000); exact long numbers want the host's digits as a string prop.
const INT = 7; // integer cells
const FRAC = 4; // fraction cells: the host's decimals go up to 4
// Bit n of a mask: digit n lights the segment (a top, b c right, d bottom, e f left, g middle).
const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const MASKS = ['02356789', '01234789', '013456789', '0235689', '0268', '045689', '2345689']
  .map((on) => DIGITS.reduce((m, d) => m + (on.includes(String(d)) ? 2 ** d : 0), 0));
// DataConverterOperationValue types (data_converter_operation_value.hpp).
const ADD = 0;
const MUL = 2;
const MOD = 4;
const ROOT = 5;
const POW = 6;
const EXP = 7;
const FLOOR = 17;
// |value set| for a cell's width is squared and rooted: float32 error, pushed over before the floor.
// ponytail: a value within ~4e-7 under a power of ten from 1 million up opens one cell too many (the digits stay right);
// exact widths want a sign-free width prop from the host.
const NUDGE = 4e-7;
const MARK = { size: 20, lineHeight: H + 2 * M }; // prefix and suffix: signs on the glass, smaller than the digits
const ICON_LED = 4;

type Pt = [number, number];
const across = (y: number, x0: number, x1: number): Pt[] => [[x0, y], [x0 + T / 2, y - T / 2], [x1 - T / 2, y - T / 2],
  [x1, y], [x1 - T / 2, y + T / 2], [x0 + T / 2, y + T / 2]];
const down = (x: number, y0: number, y1: number): Pt[] => [[x, y0], [x + T / 2, y0 + T / 2], [x + T / 2, y1 - T / 2],
  [x, y1], [x - T / 2, y1 - T / 2], [x - T / 2, y0 + T / 2]];
const [L, R, TOP, MID, BOT] = [T / 2, W - T / 2, T / 2, H / 2, H - T / 2];
/** Segments a…g in a cell `pitch` wide: slanted about the glyph's foot, centered, M px down. */
const segments = (pitch: number): Pt[][] => [across(TOP, L + G, R - G), down(R, TOP + G, MID - G),
  down(R, MID + G, BOT - G), across(BOT, L + G, R - G), down(L, MID + G, BOT - G), down(L, TOP + G, MID - G),
  across(MID, L + G, R - G)].map((seg) => seg.map(([x, y]): Pt =>
  [x + (H - y) * SLANT + (pitch - W - H * SLANT) / 2, y + M]));

function polygons(f: RivFile, shape: number, polys: Pt[][]) {
  for (const pts of polys) {
    const p = f.add('PointsPath', { parentId: shape, isClosed: true });
    for (const [x, y] of pts) f.add('StraightVertex', { parentId: p, x, y });
  }
}

const SCALE_X = defs.Shape.props.scaleX[0];
const SCALE_Y = defs.Shape.props.scaleY[0];

/** Input and Select on the black glass of a display cell (keys' radius-md), without the shared paper and outline:
 * the context for their shared drawing, and the body it made. */
function onGlass(c: Ctx) {
  const made = { body: -1 };
  const ctx: Ctx = { ...c, PAPER: clear(c.PAPER), LINE: clear(c.LINE), padX: () => undefined,
    control: (name: string, style = {}) => {
      const k = c.control(name, style, CELL);
      c.padX(); // binds the body's style, the last object; the shared drawing's own call would bind a paint
      paintGlass(c, k.body);
      made.body = k.body;
      return k;
    } };
  return { ctx, made };
}

/** The red LED of an invalid field in the body's corner (status colors live only in LEDs). */
const invalidLed = (c: Ctx, body: number) => {
  const keys = led(c, body, 3, 3, 4, false);
  return (on: string) => keys(on === 'true' ? 'negative' : 'neutral');
};

export const fields: Fields = {
  // Seven-segment cells: sign, INT integer and FRAC fraction digits with the point between them, the prefix and
  // suffix lit on the glass beside them. Each digit cell holds its unlit 8, then per sign a layer (shown while the
  // eased value has that sign) with the glow of each segment (on with the digit, out over AFTERGLOW s) and the lit
  // segments, scaled to 0 when off (scaleX: the digit's bit of the segment, scaleY: the cell holds a digit, not a
  // leading zero). The value eases over motion.countUp s, then data converters take its digits: u = ±value + half a
  // unit of the last decimal (so they round as the host prints them, and float32 error stays under the floor's step),
  // floor(u × 10^-k) mod 10, and a segment's bit floor((mask + 0.5) / 2^digit) mod 2.
  // A cell's width is 0 unless the value set (not the eased one) has the digit, so the row does not change width
  // while it counts; decimals show their cells. Enter: the lamp test, every cell an 8 for LAMP frames.
  // Not drawn: the changed digit's accent overheat, the 22 ms stagger from the low digit, the idle ripple (no loops in
  // the kit), the dark bezel of hero and lg (no size prop), group separators and the comma point (no props).
  Number: (c) => {
    const { f, th, artboard, layout, bindVm, text, INK } = c;
    const ab = artboard('Number', ...SIZES.Number!);
    const root = layout('number', ab, { ...FILL, layoutAlignmentType: 3 });
    const pitch = ADVANCE * c.RUN_STYLES.Number!.size;
    const dim = alpha(INK, UNLIT);
    const op = (operationType: number, operationValue = 0) =>
      f.add('DataConverterOperationValue', { operationType, operationValue });
    const range = (minInput: number, maxInput: number, minOutput: number, maxOutput: number) =>
      f.add('DataConverterRangeMapper', { flags: 1 | 2, minInput, maxInput, minOutput, maxOutput });
    const chain = (...converters: number[]) => {
      const group = f.add('DataConverterGroup');
      for (const converterId of converters) f.add('DataConverterGroupItem', { converterId });
      return group;
    };
    const halfUnit = chain(op(MUL, -Math.LN10), op(EXP), op(MUL, 0.5)); // decimals → 0.5 × 10^-decimals
    const rounded = op(ADD, 0.5);
    bindVm(defs.DataConverterOperationValue.props.operationValue[0], 'decimals', halfUnit);
    const ease = f.add('DataConverterInterpolator', { duration: th.motion.countUp, interpolatorId: 0 });
    const fade = f.add('DataConverterInterpolator', { duration: AFTERGLOW, interpolatorId: 0 });
    const [floor, mod10, unit, full] = [op(FLOOR), op(MOD, 10), range(0, 1, 0, 1), range(0, 1, 0, pitch)];
    const half = op(MUL, -Math.LN2);
    const bits = MASKS.map((mask) => chain(half, op(ADD, Math.log(mask + 0.5)), op(EXP), floor, op(MOD, 2)));
    const negative = op(MUL, -1e6);
    // |value set| for the widths: squared and rooted it is a little off, the nudge keeps a power of ten on its side.
    const abs = chain(op(POW, 2), op(ROOT, 2), op(MUL, 1 + NUDGE), rounded);
    const signs = [{ mark: '+', units: chain(ease, rounded), shows: chain(ease, range(-1e-6, 0, 0, 1)) },
      { mark: '-', units: chain(ease, op(MUL, -1), rounded), shows: chain(ease, range(-1e-6, 0, 1, 0)) }];
    const geometry = segments(pitch);

    /** A cell of the row, `width` px wide or bound to `[prop, converter]`. */
    const cellAt = (name: string, width: number, bind?: [string, number]) => {
      const id = f.add('LayoutComponent', { name, parentId: root, width, height: H + 2 * M, clip: true,
        styleId: f.peek('slot') + 1 });
      if (bind) bindVm(K.width, ...bind);
      f.add('LayoutComponentStyle', { parentId: id });
      return id;
    };
    /** A shape of `polys` in `color`; `binds` are [property key, converter] on `value`; `halo` adds its blurred glow. */
    const shape = (parentId: number, polys: Pt[][], color: number, binds: [number, number][] = [], name?: string,
      halo = false) => {
      const id = f.add('Shape', { parentId, ...(name ? { name } : {}) });
      for (const [key, converterId] of binds) bindVm(key, 'value', converterId);
      polygons(f, id, polys);
      if (halo) {
        const glow = f.add('Fill', { parentId: id, fillRule: CLOCKWISE }); // a Feather draws only by clockwise
        paintInto(f, glow, alpha(color, 0.45));
        f.add('Feather', { parentId: glow, strength: 3, offsetX: 0, offsetY: 0, inner: false });
      }
      return f.add('SolidColor', { parentId: f.add('Fill', { parentId: id }), colorValue: color });
    };
    const lamps: number[] = [];
    /** A digit cell at place `shift` (× 10^-k); `lead`: blank while the number does not reach it. */
    const digitCell = (name: string, width: number, bind: [string, number] | undefined, shift: number, lead: boolean) => {
      const id = cellAt(name, width, bind);
      lamps.push(shape(id, geometry, dim));
      for (const { mark: m, units, shows } of signs) {
        const layer = f.add('LayoutComponent', { name: `${m}${name}`, parentId: id, width: 0, height: 0,
          styleId: f.peek('slot') + 1 });
        bindVm(K.opacity, 'value', shows);
        f.add('LayoutComponentStyle', { parentId: layer });
        const whole = chain(units, shift, floor);
        const gate: [number, number][] = lead ? [[SCALE_Y, chain(whole, unit)]] : [];
        const lit = bits.map((bit) => chain(whole, mod10, bit));
        lit.forEach((on, s) => shape(layer, [geometry[s]!], INK, [[K.opacity, chain(on, fade)], ...gate], undefined, true));
        lit.forEach((on, s) => shape(layer, [geometry[s]!], INK, [[SCALE_X, on], ...gate], `${m}${name}${'abcdefg'[s]}`));
      }
    };
    const mark = (name: string, prop: string) => {
      const id = layout(name, root, { layoutWidthScaleType: 2, intrinsicallySizedValue: true }, { height: H + 2 * M });
      text(id, prop, MARK, INK, { sizingValue: 0, verticalAlignValue: 1 });
    };

    mark('before', 'prefix');
    // The minus: the middle bar, shown while the value set is below 0, lit while the eased one is.
    const sign = cellAt('sign', 0, ['value', chain(negative, full)]);
    shape(sign, [geometry[6]!], dim);
    shape(sign, [geometry[6]!], INK, [[SCALE_X, chain(ease, negative, unit)]], 'minus');
    // The ones cell always shows; a higher one only while the number reaches it.
    for (let k = INT - 1; k >= 0; k--) {
      const shift = op(MUL, 10 ** -k);
      digitCell(`i${k}`, k ? 0 : pitch, k ? ['value', chain(abs, shift, floor, full)] : undefined, shift, k > 0);
    }
    const point = cellAt('point', 0, ['decimals', full]);
    shape(point, [[[pitch / 2 - T / 2, M + H - T], [pitch / 2 + T / 2, M + H - T], [pitch / 2 + T / 2, M + H],
      [pitch / 2 - T / 2, M + H]]], INK);
    for (let j = 1; j <= FRAC; j++) digitCell(`f${j}`, 0, ['decimals', range(j - 1, j, 0, pitch)], op(MUL, 10 ** j), false);
    mark('after', 'suffix');
    const lampTest: Track[] = lamps.map((object) => ({ object, key: K.color, field: 'color',
      frames: [[0, INK], [LAMP, INK], [th.motion.enter, dim]] }));
    return { root, enter: [[[], lampTest]] };
  },
  // Text on the glass in ink, the placeholder muted, the thin ink caret; focus is the ring of the theme. invalid:
  // the red LED in the corner.
  Input: (c) => {
    const { ctx, made } = onGlass(c);
    const look = DRAW.Input(ctx);
    return { ...look, switches: { ...look.switches, invalid: invalidLed(c, made.body) } };
  },
  // The label on the glass; open lights the chevron in ink (no accent outline: accent is for live data).
  Select: (c) => {
    const { ctx, made } = onGlass(c);
    const look = DRAW.Select(ctx);
    const [, [chevron]] = look.switches!.open!('true') as [Key, Key];
    return { ...look, switches: { ...look.switches,
      open: (on) => [[chevron, K.color, 'color', on === 'true' ? c.INK : c.MUTED]], invalid: invalidLed(c, made.body) } };
  },
  // A recessed glass cell: the image is set into it, under the cell's inner shadow; empty, the black glass.
  Image: (c) => {
    const ab = c.artboard('Image', ...SIZES.Image!);
    const { outer, glass } = cell(c, 'image', ab, CELL, {}, { clip: true });
    c.f.add('Image', { name: 'src', parentId: glass, originX: 0, originY: 0, fit: 2 });
    c.bindVm(defs.Image.props.assetId[0], 'src');
    innerShadow(c.f, glass, rectangle(SIZES.Image![0], SIZES.Image![1], CELL), alpha(SHADE, 0.9), { blur: 3, dy: 1 });
    return { root: outer };
  },
  // Silkscreen: the glyph in ink-muted whatever the tone; its one lit detail is an LED in the top right corner, accent
  // (README: every sign has an accent LED) or the tone's color. Not drawn: its slow blink (no loops in the kit).
  Icon: (c) => {
    const look = DRAW.Icon({ ...c, INK: c.MUTED, ink: () => c.MUTED });
    const corner = c.layout('corner', look.root, { ...FILL, layoutAlignmentType: 2 });
    const box = c.layout('led', corner, pad(ICON_LED, ['Top', 'Right'], 'margin'), { width: ICON_LED, height: ICON_LED });
    const lit = led(c, box, 0, 0, ICON_LED, false);
    return { ...look, switches: { tone: (t) => [...look.switches!.tone!(t), ...lit(t === 'neutral' ? 'accent' : t)] } };
  },
};
