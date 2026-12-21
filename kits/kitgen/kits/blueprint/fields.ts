// Blueprint: its own drawing of Number, Input, Select, Image, Icon (ADR-0021 p.3), in the language of the design system
// (kits/kitgen/design/blueprint): a number is a dimension on the drawing, a field is an `inset` cell, a dashed rim.
// A primitive not here is drawn by primitives.ts from the theme.
import { clear, FILL, K, middle, SIZES, UNBOUNDED, type Ctx, type Fields, type Key, type Look, type Track } from '../../draw.ts';
import { dashed } from '../../effects.ts';
import { DRAW } from '../../primitives.ts';

const LINE_STRONG = 0xc7f1f4ee; // `line-strong`: dimension lines
const DASH = [4, 4]; // a hidden edge (the inset rim) and the frame of focus (README, «Перенос в Rive»)
const END = 8; // px: the band of the dimension line (the rule in its middle) and the box of each of its ends
const TICK = 3.5; // px: half the 45° tick across each end
const RISE = 2; // px the extension line rises over the band, short of the digits (the box does not clip it)

/** The shared drawing of Input or Select in the inset look: the inset fill, a dashed `line` rim and over it a dashed
 *  ink rim that shows under the pointer, or while a Select is open; focus is a dashed frame `focus.gap` px off the body;
 *  ink instead of the accent for the selection (the accent is for live data only). The frame does not crawl: a looping
 *  layer would keep a focused Input from ever settling (kitgen README, the caret). */
const inset = (c: Ctx, name: 'Input' | 'Select'): Look => {
  const { f, th, INK } = c;
  const { color, width } = th.focus;
  let border: number | undefined; // the color of the `line` rim: the first stroke of the shared drawing
  const stroke: Ctx['stroke'] = (parentId, colorValue, thickness) => {
    const s = c.stroke(parentId, colorValue, thickness);
    dashed(f, s.stroke, DASH);
    border ??= s.color;
    return s;
  };
  // A dashed ink rim over `target`, shown while `on`.
  const inkRim = (target: number) => {
    const rim = stroke(target, clear(INK), th.border).color;
    return (on: string): Key => [rim, K.color, 'color', on === 'true' ? INK : clear(INK)];
  };
  let body = -1;
  let ring = -1; // the color of the frame of focus, added once the drawing is done (see below)
  const look = DRAW[name]({ ...c, PAPER: c.surface('inset').bg, ACCENT: INK, stroke,
    // The ring of the shared `control` stays clear: the frame below stands in for it.
    control: (...args) => ({ ...c.control(...args),
      focus: (on) => [ring, K.color, 'color', on === 'true' ? color : clear(color)] }),
    veils: (target) => {
      body = target;
      const v = c.veils(target);
      const rim = inkRim(target);
      return { ...v, hover: (on) => [...v.hover(on), rim(on)] };
    } });
  // Last in the artboard: right after `control` the drawing binds the body's padding to the object before it.
  const frame = c.stroke(look.root, clear(color), width);
  ring = frame.color;
  dashed(f, frame.stroke, DASH);
  // An open Select keys a rim of its own: the shared `open` keys the `line` rim, which the later layer `invalid` keys
  // too, so `open` never showed.
  const open = look.switches?.open;
  if (!open) return look;
  const rim = inkRim(body);
  return { ...look, switches: { ...look.switches, open: (on) => open(on).map((k) => (k[0] === border ? rim(on) : k)) } };
};

export const fields: Fields = {
  // The shared runs (prefix, value counting up, suffix) over a dimension line as wide as the number:
  // [end, rule, rest, end], each end an extension line and a 45° tick. On enter the pen draws the rule from the left
  // (flex grow of rule and rest) while the digits dry from the accent to ink.
  Number: ({ th, f, ids, artboard, layout, bindVm, fill, run, RUN_STYLES, INK, ACCENT }) => {
    const ab = artboard('Number', ...SIZES.Number!);
    // `measure` hugs the width of the digits (as Text's `body` hugs their height): the column of the digits, which
    // take the height left, and the dimension line under them, stretched to their width.
    const root = layout('number', ab, FILL);
    const hug = { layoutWidthScaleType: 2, layoutHeightScaleType: 1, intrinsicallySizedValue: true };
    const measure = layout('measure', root, { ...hug, flexDirectionValue: 0 });
    const digits = layout('digits', measure, hug);
    const box = f.add('Text', { name: 'value', parentId: digits, ...middle, wrapValue: 1, sizingValue: 0, width: UNBOUNDED });
    const style = RUN_STYLES.Number!;
    const runs = [run(box, style, INK, 'prefix'), run(box, style, INK, undefined, '0')];
    bindVm(K.text, 'value', ids.countUp);
    runs.push(run(box, style, INK, 'suffix'));
    const dim = layout('dimension', measure, { layoutWidthScaleType: 1, layoutAlignmentType: 3 }, { height: END });
    const m = END / 2;
    const end = (name: string, [from, to]: [number, number]) => {
      const shape = f.add('Shape', { name, parentId: layout(name, dim, {}, { width: END, height: END }) });
      for (const points of [[[m, -RISE], [m, END]], [[m - TICK, m + TICK], [m + TICK, m - TICK]], [[from, m], [to, m]]]) {
        const p = f.add('PointsPath', { parentId: shape });
        for (const [x, y] of points) f.add('StraightVertex', { parentId: p, x, y });
      }
      f.add('SolidColor', { parentId: f.add('Stroke', { parentId: shape, thickness: 1 }), colorValue: LINE_STRONG });
    };
    end('tick-start', [m, END]);
    const rule = layout('rule', dim, { layoutWidthScaleType: 1 }, { height: 1, fractionalWidth: 1 });
    fill(rule, LINE_STRONG);
    const rest = layout('rest', dim, { layoutWidthScaleType: 1 }, { fractionalWidth: 0 });
    end('tick-end', [0, m]);
    const grow = (object: number, from: number): Track => ({ object, key: K.frac, field: 'double',
      frames: [[0, from], [th.motion.enter, 1 - from]] });
    const dry = ({ color }: { color: number }): Track => ({ object: color, key: K.color, field: 'color',
      frames: [[0, ACCENT], [th.motion.enter, INK]] });
    return { root, enter: [[[], [...runs.map(dry), grow(rule, 0), grow(rest, 1)]]] };
  },
  Input: (c) => inset(c, 'Input'),
  Select: (c) => inset(c, 'Select'),
  // The placeholder is an inset cell with its dashed rim; an image covers both.
  Image: (c) => {
    const look = DRAW.Image(c);
    dashed(c.f, c.stroke(look.root, c.LINE, c.th.border).stroke, DASH);
    return look;
  },
  // A line glyph of the icon font in `ink-muted`, the color of the text beside an icon (README, «Иконки»).
  Icon: (c) => DRAW.Icon({ ...c, INK: c.MUTED, ink: (t) => (t === 'neutral' ? c.MUTED : c.ink(t)) }),
};
