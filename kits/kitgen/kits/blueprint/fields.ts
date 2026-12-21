// Blueprint: its own drawing of Number, Input, Select, Image, Icon (ADR-0021 p.3), in the language of the design system
// (kits/kitgen/design/blueprint): a number is a dimension on the drawing, a field is an `inset` cell, a dashed rim.
// A primitive not here is drawn by primitives.ts from the theme.
import { clear, FILL, K, middle, SIZES, type Ctx, type Fields, type Look, type Track } from '../../draw.ts';
import { dashed } from '../../effects.ts';
import { DRAW } from '../../primitives.ts';
import { defs } from '../../riv.ts';

const LINE_STRONG = 0xc7f1f4ee; // `line-strong`: dimension lines
const DASH = [4, 4]; // a hidden edge (the inset rim) and the crawling frame of focus (README, «Перенос в Rive»)
const ANTS = 12; // px/s the frame of focus crawls (`antsSpeed`)
const END = 5; // px: the box of each end of a dimension line, its extension line and 45° tick

/** The shared drawing of Input or Select in the inset look: the inset fill, a dashed `line` rim and over it a dashed
 *  ink rim that shows under the pointer; focus is a dashed frame `focus.gap` px off the body that crawls; ink instead of
 *  the accent for the selection and an open Select (the accent is for live data only). */
const inset = (c: Ctx, name: 'Input' | 'Select'): Look => {
  const { f, th, INK } = c;
  const { color, width } = th.focus;
  const stroke: Ctx['stroke'] = (parentId, colorValue, thickness) => {
    const s = c.stroke(parentId, colorValue, thickness);
    dashed(f, s.stroke, DASH);
    return s;
  };
  let ring = -1; // the color of the frame of focus, added once the drawing is done (see below)
  const look = DRAW[name]({ ...c, PAPER: c.surface('inset').bg, ACCENT: INK, stroke,
    // The ring of the shared `control` stays clear: the frame below stands in for it.
    control: (...args) => ({ ...c.control(...args),
      focus: (on) => [ring, K.color, 'color', on === 'true' ? color : clear(color)] }),
    veils: (target) => {
      const v = c.veils(target);
      const rim = stroke(target, clear(INK), th.border);
      return { ...v, hover: (on) => [...v.hover(on), [rim.color, K.color, 'color', on === 'true' ? INK : clear(INK)]] };
    } });
  // Last in the artboard: right after `control` the drawing binds the body's padding to the object before it.
  const frame = c.stroke(look.root, clear(color), width);
  ring = frame.color;
  const ants = dashed(f, frame.stroke, DASH);
  // The frame crawls one period of its dash at ANTS px/s, for ever (seen only while focused).
  const period = DASH.reduce((a, b) => a + b);
  return { ...look, loop: [...(look.loop ?? []), { object: ants, key: defs.DashPath.props.offset[0], field: 'double',
    frames: [[0, 0], [(period / ANTS) * 60, -period]] }] };
};

export const fields: Fields = {
  // The shared runs (prefix, value counting up, suffix) over a dimension line along the number's width at the bottom:
  // [end, rule, rest, end], each end an extension line and a 45° tick. On enter the pen draws the rule from the left
  // (flex grow of rule and rest) while the digits dry from the accent to ink.
  Number: ({ th, f, ids, artboard, layout, bindVm, fill, run, RUN_STYLES, INK, ACCENT }) => {
    const ab = artboard('Number', ...SIZES.Number!);
    // A column with its items at the bottom; the text is not a flex item, it takes the whole box over them.
    const root = layout('number', ab, { ...FILL, flexDirectionValue: 0, layoutAlignmentType: 6 });
    const box = f.add('Text', { name: 'value', parentId: root, ...middle, wrapValue: 1 });
    const style = RUN_STYLES.Number!;
    const runs = [run(box, style, INK, 'prefix'), run(box, style, INK, undefined, '0')];
    bindVm(K.text, 'value', ids.countUp);
    runs.push(run(box, style, INK, 'suffix'));
    const dim = layout('dimension', root, { layoutWidthScaleType: 1, layoutAlignmentType: 3 }, { height: END });
    const m = END / 2;
    const end = (name: string, [from, to]: [number, number]) => {
      const shape = f.add('Shape', { name, parentId: layout(name, dim, {}, { width: END, height: END }) });
      for (const points of [[[m, 0], [m, END]], [[0.5, END - 0.5], [END - 0.5, 0.5]], [[from, m], [to, m]]]) {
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
