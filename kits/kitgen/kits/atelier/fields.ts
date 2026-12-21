// Atelier: its own drawing of Number, Input, Select, Image, Icon (ADR-0021 p.3).
// A primitive not here is drawn by primitives.ts from the theme.
// Reference: kits/kitgen/design/atelier (README «Поверхности», objects/Number.md). Fields are `inset`: surface-inset
// under shadow-inset, radius-md; Number is the mechanical digit.
import { FILL, K, middle, pad, SIZES, X, type Ctx, type Draw, type Fields, type Track } from '../../draw.ts';
import { paintFill } from '../../effects.ts';
import { DRAW } from '../../primitives.ts';
import { defs } from '../../riv.ts';

const RADIUS_MD = 10; // radius-md: inset areas, fields
const HAIRLINE = 0x0a17160f; // shadow-inset's second layer: ink at 4 %
const FPS = 60;
// Number: the reel rolls in one line from below over 420 ms (the digit column's entrance), the digits stay accent until the count-up lands
// (motion.countUp) and cool to ink over 0.7 s (objects/Number.md «Движение»).
const ROLL = Math.round(0.42 * FPS);
const COOL = Math.round(0.7 * FPS);

/** shadow-inset's first layer (inset 0 1px 2px, shade at 16 %) as an inner shadow over `target`'s own fill. */
const insetShadow = ({ f, th }: Ctx, target: number) =>
  paintFill(f, target, ((th.shade & 0xffffff) | 0x29000000) >>> 0, { strength: 3, y: 1, inner: true });

/** The shared drawing of a field, set on an inset: its paper becomes surface-inset under the inner shadow, its outline
 * the hairline, its corners radius-md. The shared Input fills its body with PAPER once, right before its outline. */
const onInset = (draw: Draw): Draw => (c) => {
  const INSET = c.surface('inset').bg;
  return draw({ ...c, PAPER: INSET, LINE: HAIRLINE,
    control: (name, style) => c.control(name, style, RADIUS_MD),
    fill: (parentId, color) => {
      const id = c.fill(parentId, color);
      if (color === INSET) insetShadow(c, parentId);
      return id;
    } });
};

export const fields: Fields = {
  // The digits roll in from below through a clipped window and burn accent until they land, then cool to ink: on
  // enter (the intro from zero) and on every patch; the value counts up through countUp meanwhile.
  // ponytail: one reel for the whole value, not a drum per digit: Geist's digits are proportional and the host measures
  // the value as one run; drums need tabular figures and floor/modulo converters. A value set through $state (no
  // patch) only counts up. The fraction is not dimmed: the value is one to-string run.
  Number: ({ f, ids, th, artboard, layout, bindVm, run, RUN_STYLES, INK, ACCENT }) => {
    const style = RUN_STYLES.Number!;
    const ab = artboard('Number', ...SIZES.Number!);
    const root = layout('number', ab, FILL, { clip: true });
    // The reel is the whole box moved down a line: margin top +line and bottom -line keep its height (a text
    // takes the whole box of its layout, padding included, so padding would not move it).
    const reel = layout('reel', root, { ...FILL, ...pad(0, ['Top', 'Bottom'], 'margin') });
    const box = f.add('Text', { name: 'value', parentId: reel, ...middle, wrapValue: 1 });
    run(box, style, INK, 'prefix');
    const digits = run(box, style, INK, undefined, '0').color;
    bindVm(K.text, 'value', ids.countUp);
    run(box, style, INK, 'suffix');
    const land = Math.round(th.motion.countUp * FPS);
    const drop = (side: 'Top' | 'Bottom', sign: number): Track => ({ object: reel + 1,
      key: defs.LayoutComponentStyle.props[`margin${side}`][0], field: 'double', frames: [[0, sign * style.lineHeight], [ROLL, 0]] });
    const roll: Track[] = [drop('Top', 1), drop('Bottom', -1),
      { object: digits, key: K.color, field: 'color', frames: [[0, ACCENT], [land, ACCENT], [land + COOL, INK]] },
    ];
    return { root, enter: [[[], roll]], patched: roll };
  },
  Input: onInset(DRAW.Input),
  // Open flips the chevron and inks it; the outline stays the hairline (no accent on outlines), invalid turns it
  // negative.
  Select: (c) => {
    const { f, layout, padX, veils, text, interactive, mark, RUN_STYLES, SPACE, INK, MUTED } = c;
    const k = c.control('Select', { layoutAlignmentType: 3, ...pad(SPACE, X) }, RADIUS_MD);
    padX();
    c.fill(k.body, c.surface('inset').bg);
    insetShadow(c, k.body);
    const border = c.stroke(k.body, HAIRLINE, c.th.border);
    const v = veils(k.body);
    text(layout('label', k.body, FILL), 'label', RUN_STYLES.Select!, INK, middle);
    // The chevron is a path, as in the shared Select (KIT.md).
    const box = layout('chevron', k.body, {}, { width: 12, height: 12 });
    const shape = f.add('Shape', { name: 'chevron-shape', parentId: box, x: 6, y: 6 });
    const arrow = f.add('PointsPath', { parentId: shape });
    for (const [x, y] of [[-4, -2], [0, 2], [4, -2]] as const) f.add('StraightVertex', { parentId: arrow, x, y });
    const ink = f.add('Stroke', { parentId: shape, thickness: 1.5, cap: 1, join: 1 });
    const chevron = f.add('SolidColor', { parentId: ink, colorValue: MUTED });
    return interactive(k, { ...v,
      open: (on) => [[shape, defs.Shape.props.rotation[0], 'double', on === 'true' ? Math.PI : 0],
        [chevron, K.color, 'color', on === 'true' ? INK : MUTED]],
      invalid: (on) => [[border.color, K.color, 'color', on === 'true' ? mark('negative') : HAIRLINE]] });
  },
  // An inset until the host sets `src`; the image covers it, clipped to radius-md.
  Image: (c) => {
    const { f, artboard, layout, bindVm } = c;
    const ab = artboard('Image', ...SIZES.Image!);
    const root = layout('image', ab, { ...FILL, cornerRadiusTL: RADIUS_MD }, { clip: true });
    c.fill(root, c.surface('inset').bg);
    insetShadow(c, root);
    c.stroke(root, HAIRLINE, c.th.border);
    f.add('Image', { name: 'src', parentId: root, originX: 0, originY: 0, fit: 2 });
    bindVm(defs.Image.props.assetId[0], 'src');
    return { root };
  },
  // Icons take the color of the text beside them, ink-muted (README «Иконки»); the other tones as Text.
  Icon: (c) => DRAW.Icon({ ...c, INK: c.MUTED, ink: (t) => (t === 'neutral' ? c.MUTED : c.ink(t)) }),
};
