// Hardware: its own drawing of Surface, Text, Divider, Scrim, Ghost, Fallback, after the reference
// kits/kitgen/design/hardware (README "Materials", objects/Surface.md, Text.md; showcase .hw-card, .hw-inset, .hw-led).
// A primitive not here is drawn by primitives.ts from the theme.
// Everything stays inside the artboard rect (the host draws an instance in its rect, the e2e bounds the painted area):
// the module's ambient shadow (0 18px 30px -14px) falls under the rect, so only its 1 px contact shadow is drawn.
// Not drawn (no looping layer on a material: a scene with one would never settle): the breathing of the status LED;
// it burns steady and answers the module's events instead (enter, `patched`, `pulse`: `flare`).
// The cursor-tracking lamp (sheen and glint under the cursor) is not drawn inside the kit artboard.
import { centered, clear, FILL, K, pad, SIZES, type Cond, type Ctx, type Key, type Materials, type Track } from '../../draw.ts';
import { paintInto, stroked, type Geometry, type Paint } from '../../effects.ts';
import { DRAW } from '../../primitives.ts';
import { CLOCKWISE, defs } from '../../riv.ts';

/** `a` moved towards `b` by `t` (0..1), per channel, alpha included (CSS color-mix in srgb). */
export const mix = (a: number, b: number, t: number) =>
  [24, 16, 8, 0].reduce((out, s) => out + Math.round(((a >>> s) & 255) * (1 - t) + ((b >>> s) & 255) * t) * 2 ** s, 0);
export const alpha = (c: number, a: number) => ((c & 0xffffff) | (Math.round(a * 255) << 24)) >>> 0;
const SHEEN = 0xffffffff;
export const SHADE = 0xff000000;
const MODULE = 10; // radius-lg
export const CELL = 6; // radius-md
const BEVEL = 1.5; // the chamfer of .hw-card::before
const LIP = alpha(SHEEN, 0.055); // 0 1px 0 under a milled edge (shadow-inset, the divider)
const DEPTH = 160; // px the vertical gradients of a module span (its default height); below, their last stop
// Brushed metal: 1 px strokes 3 px apart across the face (repeating-linear-gradient 90deg), drawn as one dashed line
// stroked GRAIN tall. Limitation: a module taller than GRAIN px is plain below it, longer than GRAIN_W px plain past it.
const GRAIN = 640;
const GRAIN_W = 1600;
const LED = 5; // the module's status LED, 9 px from its corner
const LED_AT = 9;

/** A straight line of `length` px along x (negative: leftwards): a path without a turn, so its dashes do not come back
 * over themselves. */
export const hline = (length: number): Geometry => (f, shape) => {
  const p = f.add('PointsPath', { parentId: shape, isClosed: false });
  for (const x of [0, length]) f.add('StraightVertex', { parentId: p, x, y: 0 });
};

/** A circle `d` px across, its box at (x, y). Under a layout an Ellipse takes the layout's size (Rive sizes parametric
 * paths to their layout), a path of points keeps its own. Note: a 32-gon, smooth up to ~40 px; a Node parent in
 * riv.ts would let an Ellipse stay. */
export const disc = (d: number, x = 0, y = 0): Geometry => (f, shape) => {
  const p = f.add('PointsPath', { parentId: shape, isClosed: true });
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * 2 * Math.PI;
    f.add('StraightVertex', { parentId: p, x: x + (d / 2) * (1 + Math.cos(a)), y: y + (d / 2) * (1 + Math.sin(a)) });
  }
};

/** A shape of `geometry` at (x, y) under `parentId`, filled with `paint`; returns its gradient stops' ids. `props`: the
 * Shape's own (opacity). */
function lit(c: Ctx, parentId: number, geometry: Geometry, x: number, y: number, paint: Paint, props = {}) {
  const shape = c.f.add('Shape', { parentId, x, y, ...props });
  geometry(c.f, shape);
  const fill = c.f.add('Fill', { parentId: shape });
  const gradient = c.f.peek('slot');
  paintInto(c.f, fill, paint);
  return typeof paint === 'number' ? [gradient] : paint.stops.map((_, i) => gradient + 1 + i);
}

/** The LED of .hw-led at (x, y), `d` px: the light behind a lens and its halo on the panel, lit in the tone's color
 * (neutral: off). `lens`: the dark lens with its rim, seen while off (on a module; on black glass it would not show).
 * Sibling Shapes draw the first added on top: the light, the rim, the lens, then the halo under them. */
export function led(c: Ctx, parentId: number, x: number, y: number, d: number, lens = true) {
  const light = lit(c, parentId, disc(d), x, y, { kind: 'radial', from: [0.42 * d, 0.36 * d], to: [d, d],
    stops: [[0, 0], [0.62, 0]] });
  if (lens) {
    stroked(c.f, parentId, disc(d - 1), alpha(SHEEN, 0.09), 1, { x: x + 0.5, y: y + 0.5 });
    lit(c, parentId, disc(d), x, y, 0xff040404);
  }
  const halo = lit(c, parentId, disc(3 * d), x - d, y - d, { kind: 'radial', from: [1.5 * d, 1.5 * d],
    to: [3 * d, 1.5 * d], stops: [[0, 0], [0.55, 0], [1, 0]] });
  const color = (id: number, value: number, on: boolean): Key =>
    [id, defs.GradientStop.props.colorValue[0], 'color', on ? value : clear(value)];
  return (t: string): Key[] => {
    const tone = c.mark(t);
    const on = t !== 'neutral';
    return [...[alpha(tone, 0.54), alpha(tone, 0.144), clear(tone)].map((v, i) => color(halo[i]!, v, on)),
      ...[mix(tone, SHEEN, 0.65), tone].map((v, i) => color(light[i]!, v, on))];
  };
}

const SCALE_X = defs.Shape.props.scaleX[0];
const SCALE_Y = defs.Shape.props.scaleY[0];

/** The events of the status LED of `led` at (x, y), `d` px, added before it so they draw over it (Surface.md "Data",
 * "Birth"):
 * - on enter the self-test: the light shows white (ink) for 3 frames, then the flare;
 * - a flare (.hw-led.is-flare): the halo jumps 2.6 LEDs out and shrinks back into the LED as it fades.
 * Both rest at opacity 0. Returns the tone keys of the flare and the tracks of enter, `patched` and `pulse`. */
function flare(c: Ctx, parentId: number, x: number, y: number, d: number) {
  const testId = c.f.peek('slot');
  lit(c, parentId, disc(d), x, y, c.th.ink, { opacity: 0 });
  const r = d / 2 + 2.6 * d;
  const flareId = c.f.peek('slot');
  const halo = lit(c, parentId, disc(2 * r, -r, -r), x + d / 2, y + d / 2, { kind: 'radial', from: [0, 0], to: [r, 0],
    stops: [[0, 0], [0.55, 0], [1, 0]] }, { opacity: 0 });
  const track = (object: number, key: number, ...frames: [number, number][]): Track =>
    ({ object, key, field: 'double', frames });
  // `at`: the frame it jumps, `peak` its opacity, `until` the frame it is gone (an enter settles in 30 frames).
  const flash = (at: number, peak: number, until: number) => [
    track(flareId, K.opacity, [0, 0], ...(at ? [[at, 0]] as [number, number][] : []), [at + 1, peak], [until, 0]),
    ...[SCALE_X, SCALE_Y].map((k) => track(flareId, k, [0, 1], [at + 1, 1], [until, 0.5]))];
  return {
    tone: (t: string): Key[] => [alpha(c.mark(t), 0.6), alpha(c.mark(t), 0.16), clear(c.mark(t))]
      .map((v, i) => [halo[i]!, defs.GradientStop.props.colorValue[0], 'color', v]),
    enter: [track(testId, K.opacity, [0, 0], [2, 0], [3, 1], [5, 1], [6, 0]), ...flash(5, 1, 29)],
    patched: flash(0, 1, 24),
    pulse: flash(4, 0.7, 30),
  };
}

/** The inset of .hw-inset in `parentId`: a recessed cell of surface-inset with an inner shadow along its top and a lit
 * lip under its bottom edge. Returns the outer layout (its style is `outer + 1`) and the glass inside it. */
export function cell(c: Ctx, name: string, parentId: number, radius: number, style = {}, props = {}) {
  const outer = c.layout(name, parentId, { ...FILL, cornerRadiusTL: radius, ...style }, props);
  c.fill(outer, LIP);
  const glass = c.layout('glass', outer, { ...FILL, cornerRadiusTL: radius, ...pad(1, ['Bottom'], 'margin') });
  paintGlass(c, glass);
  return { outer, glass };
}

/** The glass of .hw-inset on the layout `id`: surface-inset with an inner shadow along its top. */
export function paintGlass(c: Ctx, id: number) {
  c.fill(id, c.surface('inset').bg);
  const shadow = c.f.add('Fill', { parentId: id, fillRule: CLOCKWISE }); // inset 0 1px 3px rgba(0, 0, 0, .9)
  paintInto(c.f, shadow, alpha(SHADE, 0.9));
  c.f.add('Feather', { parentId: shadow, strength: 3, offsetX: 0, offsetY: 1, inner: true });
}

export const materials: Materials = {
  // A cast module (card, panel, modal, header): a 1 px contact shadow, the chamfer lit from above (a gradient under a
  // face 1.5 px in), the matte face (a gradient and brushed strokes), the status LED in its corner. `inset`: a recessed
  // cell, its LED only when toned. `clear`: nothing. `tone` is the LED: status colors live only in LEDs; a neutral
  // module's LED is the power lamp, lit `positive` green. The module's LED flares on enter, `patched` and `pulse`.
  Surface: (c) => {
    const { f, artboard, layout, bindVm, fill, surface } = c;
    const ab = artboard('Surface', ...SIZES.Surface!);
    const root = layout('surface', ab, FILL);
    // `plate` carries the look and fades with `reveal` (root's opacity belongs to enter, exit and patched).
    const plate = f.add('LayoutComponent', { name: 'plate', parentId: root, styleId: f.peek('slot') + 1 });
    bindVm(K.opacity, 'reveal');
    f.add('LayoutComponentStyle', { parentId: plate, ...FILL });
    const card = surface('card').bg;
    const module = layout('module', plate, { ...FILL, cornerRadiusTL: MODULE });
    fill(module, alpha(SHADE, 0.65)); // shadow-contact: 0 1px 0
    const rim = layout('rim', module, { ...FILL, cornerRadiusTL: MODULE, ...pad(1, ['Bottom'], 'margin') });
    paintInto(f, f.add('Fill', { parentId: rim }), { kind: 'linear', from: [0, 0], to: [0, DEPTH],
      stops: [[0, mix(card, SHEEN, 0.22)], [0.22, mix(card, SHEEN, 0.07)], [1, mix(card, SHADE, 0.55)]] });
    const face = layout('face', rim, { ...FILL, cornerRadiusTL: MODULE - BEVEL, ...pad(BEVEL, undefined, 'margin') },
      { clip: true });
    paintInto(f, f.add('Fill', { parentId: face }), { kind: 'linear', from: [0, 0], to: [0, DEPTH],
      stops: [[0, mix(card, SHEEN, 0.04)], [0.28, card], [1, mix(card, SHADE, 0.16)]] });
    stroked(f, face, hline(GRAIN_W), alpha(SHEEN, 0.02), GRAIN, { y: GRAIN / 2, dash: [1, 2] });
    const events = flare(c, face, LED_AT - BEVEL, LED_AT - BEVEL, LED);
    const moduleLed = led(c, face, LED_AT - BEVEL, LED_AT - BEVEL, LED);
    const inset = cell(c, 'inset', plate, CELL, { displayValue: 1 });
    const insetLed = led(c, inset.glass, LED_AT, LED_AT, LED, false);
    const shows = (id: number, on: boolean): Key => [id + 1, K.display, 'uint', on ? 0 : 1];
    return { root, switches: {
      variant: (v) => [shows(module, !['inset', 'clear'].includes(v)), shows(inset.outer, v === 'inset')],
      tone: (t) => {
        const lamp = t === 'neutral' ? 'positive' : t;
        return [...moduleLed(lamp), ...events.tone(lamp), ...insetLed(t)];
      },
    }, enter: [[[], events.enter]], patched: events.patched, pulse: events.pulse };
  },
  // Silkscreen in ink; `caption` (descriptions, hints) in ink-muted, as the reference prints secondary text. Uppercase,
  // tracking and the narrow cut of label and titles are not drawn (no text transform in the runtime).
  Text: (c) => {
    const look = DRAW.Text(c);
    const { tone, ...switches } = look.switches!;
    const { tone: tones, style: styles } = c.spec('Text').enums;
    const neutral = { prop: 'tone', is: tones!.indexOf('neutral') };
    const caption = { prop: 'style', is: styles!.indexOf('caption') };
    const inks = tone!('neutral');
    return { ...look, switches, layers: { ink: [
      ['muted', [neutral, caption], inks.map(([o, k, field]): Key => [o, k, field, c.MUTED])],
      ['ink', [neutral, { ...caption, not: true }], inks],
      ...tones!.filter((t) => t !== 'neutral').map((t): [string, Cond[], Key[]] =>
        [t, [{ prop: 'tone', is: tones!.indexOf(t) }], tone!(t)]),
    ] } };
  },
  // A milled groove: a dark line and its lit lower lip 1 px under the rect.
  Divider: ({ toned, layout, fill, line }) => {
    const look = toned('Divider', (t) => (t === 'neutral' ? alpha(SHADE, 0.55) : line(t)));
    fill(layout('lip', look.root, { layoutWidthScaleType: 1, ...pad(1, ['Top'], 'margin') }, { height: 1 }), LIP);
    return look;
  },
  // The panel powered down: shade, or a toned scrim in the tone's dark halo (no status color on a fill).
  Scrim: ({ toned, tone, th }) => toned('Scrim', (t) => alpha(t === 'neutral' ? th.shade : tone(t).tint, 0.55)),
  // An unknown component: an empty inset cell with its name in ink-muted.
  Fallback: (c) => {
    const ab = c.artboard('Fallback', ...SIZES.Fallback!);
    const { outer, glass } = cell(c, 'fallback', ab, CELL);
    const label = c.layout('label', glass, { ...FILL, ...pad(c.SPACE, ['Left', 'Right']) });
    c.text(label, 'text', c.RUN_STYLES.Fallback!, c.MUTED, centered);
    return { root: outer };
  },
  // Not reached yet: `block` is a blank module plate (the card face at 72 %), `line` and `chart` dark inset slots. Their
  // glass warms up and cools down (light on fast, off slow), a 4.5 % ripple of ink.
  Ghost: (c) => {
    const { th, artboard, layout, fill, SPACE } = c;
    const ab = artboard('Ghost', ...SIZES.Ghost!);
    const root = layout('ghost', ab, FILL);
    const warm: number[] = [];
    const slot = (parentId: number, style = {}, props = {}) =>
      warm.push(fill(cell(c, 'bar', parentId, 3, style, props).glass, clear(th.ink)));
    const block = layout('block', root, FILL);
    const plate = layout('bar', block, { ...FILL, cornerRadiusTL: MODULE });
    fill(plate, mix(c.surface('card').bg, SHADE, 0.28));
    warm.push(fill(plate, clear(th.ink)));
    const line = layout('line', root, { ...FILL, layoutAlignmentType: 3, displayValue: 1 });
    slot(line, { layoutWidthScaleType: 0, layoutHeightScaleType: 0, widthUnitsValue: 2, heightUnitsValue: 2 },
      { width: 100, height: 60 });
    const chart = layout('chart', root, { ...FILL, layoutAlignmentType: 6, gapHorizontal: SPACE,
      gapHorizontalUnitsValue: 1, displayValue: 1 });
    for (const height of [45, 70, 55, 90, 65]) slot(chart, { layoutHeightScaleType: 0, heightUnitsValue: 2 }, { height });
    const kinds: Record<string, number> = { block, line, chart };
    const p = th.motion.pulse;
    return { root, switches: { kind: (k) => Object.entries(kinds).map(([kind, id]): Key =>
      [id + 1, K.display, 'uint', kind === k ? 0 : 1]) },
    loop: warm.map((object) => ({ object, key: K.color, field: 'color' as const,
      frames: [[0, clear(th.ink)], [p / 4, alpha(th.ink, 0.045)], [p, clear(th.ink)]] })) };
  },
};
