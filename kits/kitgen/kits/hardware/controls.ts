// Hardware: its own drawing of Button, Tab, Toggle, Tag, MenuItem (ADR-0021 p.3), after the reference
// kits/kitgen/design/hardware (showcase #c-button, the tabs of #c-chart, objects/Button.md). A key is a cap over a side
// wall: the press takes the cap 2.6 px down onto the wall and collapses the cast shadow; an LED sits in the key.
// Not drawn (Rive or the contract): the lamp that follows the cursor, the bounce on the end stops, the toggle's spring
// past the dead point (a switch layer blends linearly), the LED's breathing (no endless loop in a kit: the e2e wait
// for a still frame), uppercase and tracked labels (the text is as typed), one bay around all the tabs (each Tab is an
// artboard of its own, laid out with a gap).
import { centered, clear, FILL, K, middle, pad, PILL, SIZES, type Controls, type Ctx, type Key,
  type Look } from '../../draw.ts';
import { CLOCKWISE, defs } from '../../riv.ts';
import { filled, stroked, type Geometry } from '../../effects.ts';
import { alpha, disc, hline, led as statusLed, mix } from './materials.ts';

const KEY = 0xff2a2b2e;
const WALL = 0xff0b0b0c; // --key-side
const INSET = 0xff070808;
const SHEEN = 0xffffffff;
const SHADE = 0xff000000;
const ON_INK = 0xff131415;
const LENS = 0xff040404;
const TRAVEL = 2.6; // --key-travel
const KEY_RADIUS = 6; // --radius-md
const CAP_H = 24; // the height a cap's gradient spans
// px a label box keeps over the measured text the host pads (Button, Tab, MenuItem: 2 × 16, Tag: 2 × 8): a box exactly
// as wide as its text wraps the last letter. The LED, its margin and the key's paddings take the rest.
const SLACK = 4;

const MARGIN_TOP = defs.LayoutComponentStyle.props.marginTop[0];
const MARGIN_BOTTOM = defs.LayoutComponentStyle.props.marginBottom[0];
const STOP = defs.GradientStop.props.colorValue[0];
const OFFSET_Y = defs.Feather.props.offsetY[0];
const BLUR = defs.Feather.props.strength[0];
const SCALE_X = defs.Shape.props.scaleX[0];

const on = (v: string) => v === 'true';
/** A regular hexagon about (0, 0), `r` px to its corners, a corner on +x (the toggle's nut). */
const hex = (r: number): Geometry => (f, shape) => {
  const p = f.add('PointsPath', { parentId: shape, isClosed: true });
  for (let i = 0; i < 6; i++) f.add('StraightVertex', { parentId: p, x: r * Math.cos(i * Math.PI / 3), y: r * Math.sin(i * Math.PI / 3) });
};
// One line: a label a hair wider than its room (the LED takes some) overflows its box instead of wrapping.
const oneLine = { ...centered, wrapValue: 1 };
const oneLineLeft = { ...middle, wrapValue: 1 };

/** A key's look per Button variant: cap gradient (top, middle, bottom), the edge light along its top, the side wall,
 * the cast shadow, the label, the LED lens and the ghost's outline. */
type KeyLook = { cap: number[]; edge: number; wall: number; shadow: number; ink: number; lens: number; outline: number };

function keyLooks(c: Ctx): Record<string, KeyLook> {
  const ink = c.INK;
  const negative = c.mark('negative');
  const cast = alpha(SHADE, 0.65);
  const none = clear(SHEEN);
  return {
    primary: { cap: [mix(ink, SHEEN, 0.45), ink, mix(ink, SHADE, 0.12)], edge: alpha(SHEEN, 0.9),
      wall: mix(ink, SHADE, 0.42), shadow: cast, ink: ON_INK, lens: mix(ink, SHADE, 0.8), outline: none },
    secondary: { cap: [mix(KEY, SHEEN, 0.07), KEY, mix(KEY, SHADE, 0.14)], edge: alpha(SHEEN, 0.14), wall: WALL,
      shadow: cast, ink, lens: LENS, outline: none },
    // ghost: flush with the panel, an outline and no wall
    tertiary: { cap: [clear(KEY), clear(KEY), clear(KEY)], edge: none, wall: clear(WALL), shadow: clear(SHADE),
      ink: c.MUTED, lens: LENS, outline: alpha(SHEEN, 0.06) },
    danger: { cap: [mix(negative, SHEEN, 0.3), negative, mix(negative, SHADE, 0.18)], edge: alpha(SHEEN, 0.4),
      wall: mix(negative, SHADE, 0.45), shadow: cast, ink: ON_INK, lens: mix(negative, SHADE, 0.6), outline: none },
  };
}

/** A blurred fill of `parent` (a shadow, a halo, `inner`: an inner shadow); returns its color and its Feather. */
function feathered(c: Ctx, parent: number, colorValue: number, strength: number, offsetY = 0, inner = false) {
  const fill = c.f.add('Fill', { parentId: parent, fillRule: CLOCKWISE }); // the only rule a Feather draws by
  const color = c.f.add('SolidColor', { parentId: fill, colorValue });
  return { color, feather: c.f.add('Feather', { parentId: fill, strength, offsetY, inner }) };
}

/** An LED `size` px across in `parent`: per layer a halo on the panel (a blurred fill under the lens), the dark lens
 * with its rim, then per layer a light. Light `i` is driven by one SM layer only: two layers never key one color.
 * A layout, not the status LED of materials.ts (Shapes at a fixed point): a key's LED moves with its centered label. */
function led(c: Ctx, parent: number, size: number, layers: number, style = {}) {
  const box = c.layout('led', parent, { cornerRadiusTL: PILL, ...style }, { width: size, height: size });
  const halos = Array.from({ length: layers }, () => feathered(c, box, 0, size * 1.2).color);
  const lens = c.fill(box, LENS);
  c.stroke(box, alpha(SHEEN, 0.09), 1);
  const lights = halos.map(() => c.fill(box, 0));
  /** Keys that light it in `color` at `level` (0: off). */
  const lit = (i: number, color: number, level: number): Key[] => [
    [lights[i]!, K.color, 'color', level ? alpha(color, level) : clear(color)],
    [halos[i]!, K.color, 'color', level ? alpha(color, level * 0.6) : clear(color)]];
  /** Enter: born with light `i` on, which goes out (objects/Button.md, "Рождение"). */
  const born = (i: number, color: number): Look['enter'] => [[[], [lights[i]!, halos[i]!].map((object, j) => ({
    object, key: K.color, field: 'color' as const, frames: [[0, alpha(color, j ? 0.6 : 1)], [c.th.motion.enter, clear(color)]] }))]];
  return { lens, lit, born };
}

/** A key in `parent` (which takes the cast shadow and the wall): a cap `TRAVEL` px above the bottom, a vertical
 * gradient with the edge light along its top. `down` keys the cap onto the wall, `look` the colors. */
function key(c: Ctx, parent: number, k: KeyLook, capStyle = {}) {
  const shadow = feathered(c, parent, k.shadow, 4, 3);
  const wall = c.fill(parent, k.wall);
  const cap = c.layout('cap', parent, { ...FILL, ...pad(0, ['Top'], 'margin'), ...pad(TRAVEL, ['Bottom'], 'margin'),
    cornerRadiusTL: KEY_RADIUS, layoutAlignmentType: 3, ...capStyle });
  const gradient = c.f.add('LinearGradient', { parentId: c.f.add('Fill', { parentId: cap }), startX: 0, startY: 0,
    endX: 0, endY: CAP_H });
  const stops = k.cap.map((colorValue, i) => c.f.add('GradientStop', { parentId: gradient, position: i / 2, colorValue }));
  const edge = feathered(c, cap, k.edge, 1, 1, true).color;
  const down = (v: string): Key[] => [[cap + 1, MARGIN_TOP, 'double', on(v) ? TRAVEL : 0],
    [cap + 1, MARGIN_BOTTOM, 'double', on(v) ? 0 : TRAVEL],
    [shadow.feather, OFFSET_Y, 'double', on(v) ? 0.5 : 3], [shadow.feather, BLUR, 'double', on(v) ? 1 : 4]];
  const look = (x: KeyLook): Key[] => [...x.cap.map((color, i): Key => [stops[i]!, STOP, 'color', color]),
    [edge, K.color, 'color', x.edge], [wall, K.color, 'color', x.wall], [shadow.color, K.color, 'color', x.shadow]];
  return { cap, down, look };
}

const VEIL = alpha(SHEEN, 0.08);
const PRESSED_VEIL = alpha(SHADE, 0.3);
/** A hover and a pressed veil over `target`. */
function veil(c: Ctx, target: number) {
  const hover = c.fill(target, clear(VEIL));
  const pressed = c.fill(target, clear(PRESSED_VEIL));
  return { hover: (v: string): Key => [hover, K.color, 'color', on(v) ? VEIL : clear(VEIL)],
    pressed: (v: string): Key => [pressed, K.color, 'color', on(v) ? PRESSED_VEIL : clear(PRESSED_VEIL)] };
}

export const controls: Controls = {
  // A key over its wall: primary light, secondary the dark key, ghost (tertiary) an outline flush with the panel,
  // danger the negative key. Hover warms the LED to 55 % and lights the cap; press takes the cap down onto the wall,
  // the shadow collapses and the LED burns in full. Born pressed-lit: the LED goes out on enter.
  Button: (c) => {
    const looks = keyLooks(c);
    const ctl = c.control('Button', { flexDirectionValue: 0 }, KEY_RADIUS);
    const k = key(c, ctl.body, looks.primary!, { ...pad(4, ['Left']), ...pad(3, ['Right']) });
    const outline = c.stroke(k.cap, clear(SHEEN), 1).color;
    const v = veil(c, k.cap);
    const l = led(c, k.cap, 5, 3, pad(5, ['Right'], 'margin'));
    const t = c.text(c.layout('label', k.cap, FILL), 'label', c.RUN_STYLES.Button!, looks.primary!.ink, oneLine);
    const variant = (x: string): Key[] => {
      const look = looks[x] ?? looks.primary!;
      return [...k.look(look), [outline, K.color, 'color', look.outline], [t.color, K.color, 'color', look.ink],
        [l.lens, K.color, 'color', look.lens]];
    };
    return { ...c.interactive(ctl, { hover: (x) => [v.hover(x), ...l.lit(0, c.ACCENT, on(x) ? 0.55 : 0)],
      pressed: (x) => [v.pressed(x), ...k.down(x), ...l.lit(1, c.ACCENT, on(x) ? 1 : 0)], variant }),
    enter: l.born(2, c.ACCENT) };
  },
  // A dark key in an inset bay: the active one sits 2 px down with its LED on in accent and its label in ink.
  Tab: (c) => {
    const ctl = c.control('Tab', { flexDirectionValue: 0, ...pad(2) }, KEY_RADIUS + 3);
    c.fill(ctl.body, INSET);
    feathered(c, ctl.body, alpha(SHADE, 0.9), 3, 1, true);
    const well = c.layout('key', ctl.body, { ...FILL, flexDirectionValue: 0, cornerRadiusTL: KEY_RADIUS });
    const k = key(c, well, keyLooks(c).secondary!, { ...pad(3, ['Left']), ...pad(2, ['Right']) });
    const v = veil(c, k.cap);
    const l = led(c, k.cap, 5, 3, pad(4, ['Right'], 'margin'));
    const t = c.text(c.layout('label', k.cap, FILL), 'label', c.RUN_STYLES.Tab!, c.MUTED, oneLine);
    const bay = ctl.body + 1;
    return { ...c.interactive(ctl, { hover: (x) => [v.hover(x), ...l.lit(0, c.ACCENT, on(x) ? 0.55 : 0)],
      pressed: (x) => [v.pressed(x), ...k.down(x)],
      active: (x) => [[t.color, K.color, 'color', on(x) ? c.INK : c.MUTED], ...l.lit(1, c.ACCENT, on(x) ? 1 : 0),
        [bay, K.padTop, 'double', on(x) ? 4 : 2], [bay, K.padBottom, 'double', on(x) ? 0 : 2]] }),
    enter: l.born(2, c.ACCENT) };
  },
  // switch: a lever on a nut in an inset plate, with a status LED; at the dead point (the middle of the blend) the
  // lever is shortest, then it lies on the other side. checkbox and radio: an inset cell (square, round) with an LED.
  Toggle: (c) => {
    const { f, INK } = c;
    const positive = c.mark('positive');
    const ctl = c.control('Toggle', { layoutAlignmentType: 3, gapHorizontal: 9, gapHorizontalUnitsValue: 1 });
    // The reference's switch (a 44 × 26 svg in a 36 px control) at 2/3, for a 24 px row: a round inset plate, a hex
    // nut with its bore, the lever (its cast shadow, the shaft, the tip with a shine) seen from the front, its tip
    // ±sin(0.66) · 21.5 px off the pivot.
    const S = 2 / 3;
    const [W, H, REACH, TIP] = [44 * S, 26 * S, Math.sin(0.66) * 21.5 * S, 4.6 * 2 * S];
    // kind's first value is checkbox: the cell shows, the lever waits
    const lever = c.layout('lever', ctl.body, { layoutAlignmentType: 3, gapHorizontal: 9, gapHorizontalUnitsValue: 1,
      displayValue: 1 },
      { width: W + 9 + 5, height: H });
    const plate = c.layout('plate', lever, {}, { width: W, height: H });
    // Sibling Shapes under a layout draw the first added on top: the lever first, the plate last.
    // The lever's paths are drawn about its pivot, the middle of the nut: a flip of scaleX throws it over, its blend
    // through 0 is the dead point, where the lever looks shortest.
    const at = { x: W / 2, y: H / 2 };
    const arm = (name: string, geometry: Geometry, dy = 0) => {
      const shape = f.add('Shape', { name, parentId: plate, x: at.x, y: at.y + dy });
      geometry(f, shape);
      return shape;
    };
    const line = (shape: number, thickness: number, colorValue: number) =>
      f.add('SolidColor', { parentId: f.add('Stroke', { parentId: shape, thickness, cap: 1 }), colorValue });
    const shine = arm('shine', disc(3.2 * S, -REACH + 1.2 * S - 1.6 * S, -1.4 * S - 1.6 * S));
    c.fill(shine, alpha(SHEEN, 0.75));
    const tip = arm('tip', disc(TIP, -REACH - TIP / 2, -TIP / 2));
    c.fill(tip, INK);
    c.stroke(tip, mix(INK, SHADE, 0.5), 1);
    const shaft = arm('shaft', hline(-REACH));
    line(shaft, 5 * S, mix(INK, SHADE, 0.3));
    const cast = arm('cast', hline(-REACH), 2.5 * S);
    line(cast, 6 * S, alpha(SHADE, 0.6));
    const round = (d: number) => disc(d, -d / 2, -d / 2);
    filled(f, plate, round(TIP), mix(KEY, SHADE, 0.7), at);
    const nut = filled(f, plate, hex(8.5 * S), mix(KEY, SHEEN, 0.09), at);
    c.stroke(nut, alpha(SHADE, 0.75), 1.2);
    stroked(f, plate, round(24 * S - 1), alpha(SHEEN, 0.08), 1, at);
    const face = filled(f, plate, round(24 * S), INSET, at);
    const plateVeil = veil(c, face);
    const status = led(c, lever, 5, 1);
    const cell = c.layout('cell', ctl.body, { cornerRadiusTL: 3, layoutAlignmentType: 4 },
      { width: 16, height: 16 });
    c.fill(cell, INSET);
    feathered(c, cell, alpha(SHADE, 0.9), 2, 1, true);
    const cellVeil = veil(c, cell);
    const lamp = led(c, cell, 6, 1);
    const t = c.text(c.layout('label', ctl.body, FILL), 'label', c.RUN_STYLES.Toggle!, c.MUTED, middle);
    return c.interactive(ctl, {
      hover: (x) => [plateVeil.hover(x), cellVeil.hover(x)], pressed: (x) => [plateVeil.pressed(x), cellVeil.pressed(x)],
      kind: (k) => [[lever + 1, K.display, 'uint', k === 'switch' ? 0 : 1], [cell + 1, K.display, 'uint', k === 'switch' ? 1 : 0],
        [cell + 1, K.radius, 'double', k === 'radio' ? PILL : 3]],
      checked: (x) => [...[cast, shaft, tip, shine].map((id): Key => [id, SCALE_X, 'double', on(x) ? -1 : 1]),
        ...status.lit(0, positive, on(x) ? 1 : 0), ...lamp.lit(0, positive, on(x) ? 1 : 0),
        [t.color, K.color, 'color', on(x) ? INK : c.MUTED]],
    });
  },
  // A dark inset plate with an LED in the tone (neutral: off) and a silkscreen label.
  Tag: (c) => {
    const { f } = c;
    const ab = c.artboard('Tag', ...SIZES.Tag!);
    // The host gives 2 × space of padding (core: pad [0.5, 1]): 3, the LED 5, 3, the label, 1, SLACK to spare.
    // The LED is the module's status LED (materials.ts), at its place before the label.
    const root = c.layout('tag', ab, { ...FILL, cornerRadiusTL: 3, layoutAlignmentType: 3, ...pad(11, ['Left']),
      ...pad(2 * c.SPACE - 11 - SLACK, ['Right']) });
    const g = f.add('LinearGradient', { parentId: f.add('Fill', { parentId: root }), startX: 0, startY: 0, endX: 0,
      endY: SIZES.Tag![1] });
    f.add('GradientStop', { parentId: g, position: 0, colorValue: mix(INSET, SHADE, 0.45) });
    f.add('GradientStop', { parentId: g, position: 1, colorValue: INSET });
    feathered(c, root, alpha(SHADE, 0.9), 3, 1, true);
    c.stroke(root, alpha(SHADE, 0.55), 1);
    const tone = statusLed(c, root, 3, (SIZES.Tag![1] - 5) / 2, 5);
    c.text(c.layout('label', root, FILL), 'label', c.RUN_STYLES.Tag!, c.MUTED, oneLineLeft);
    return { root, switches: { tone } };
  },
  // A row of a menu, like a ghost key: hover lights it, the selected row sits in an inset cell with its LED on.
  MenuItem: (c) => {
    const ctl = c.control('MenuItem', { layoutAlignmentType: 3, ...pad(4, ['Left']), ...pad(3, ['Right']) }, KEY_RADIUS);
    const bg = c.fill(ctl.body, clear(INSET));
    const v = veil(c, ctl.body);
    const l = led(c, ctl.body, 5, 1, pad(5, ['Right'], 'margin'));
    const t = c.text(c.layout('label', ctl.body, FILL), 'label', c.RUN_STYLES.MenuItem!, c.MUTED, oneLineLeft);
    return c.interactive(ctl, { hover: (x) => [v.hover(x)], pressed: (x) => [v.pressed(x)],
      selected: (x) => [[bg, K.color, 'color', on(x) ? INSET : clear(INSET)], ...l.lit(0, c.ACCENT, on(x) ? 1 : 0),
        [t.color, K.color, 'color', on(x) ? c.INK : c.MUTED]] });
  },
};
