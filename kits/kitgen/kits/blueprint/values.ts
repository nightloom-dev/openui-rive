// Blueprint: its own drawing of Slider, Progress, Bar and Dot (ADR-0021 p.3), after the reference in
// kits/kitgen/design/blueprint: the Slider is a caliper (a ruler with ticks, the amber span, a sliding jaw and a leader
// to its callout), Progress and Bar take the ruler's beam and the chart's 45° hatching, Dot is the chart's end dot.
// Arc is the same band in outline: a pale tone between two 1 px edges. Segment (a line of the chart) is drawn by
// primitives.ts from the theme: a flat line in its tone.
import { clear, DEFAULTS, FILL, K, margin, PILL, SIZES, type Ctx, type Key, type Track, type Values } from '../../draw.ts';
import type { Geometry } from '../../effects.ts';
import { defs, type RivFile } from '../../riv.ts';

// Design tokens the theme does not carry: line-strong, ink-faint, the wet pen, accent-soft's alpha.
const STRONG = 0xc7f1f4ee;
const FAINT = 0xff6f8fb2;
const WET = 0xffffffff;
const soft = (c: number) => ((c & 0xffffff) | 0x33000000) >>> 0;

const poly = (points: [number, number][], isClosed = true): Geometry => (f, parentId) => {
  const p = f.add('PointsPath', { parentId, isClosed });
  for (const [x, y] of points) f.add('StraightVertex', { parentId: p, x, y });
};

// 45° hatching (the chart's area under the line) of `parentId`, a layout that clips: one Shape turned 45°, stroked
// as thick as the hatched area and dashed 1 px on, step - 1 off along its line, so each dash is one hatch line.
// ponytail: covers a layout whose diagonal is up to HATCH px; a bigger one needs a longer line.
const HATCH = 1024;
const hatch = (f: RivFile, parentId: number, color: number, step = 6) => {
  const shape = f.add('Shape', { name: 'hatch', parentId, rotation: Math.PI / 4 });
  poly([[-HATCH, 0], [HATCH, 0]], false)(f, shape);
  const s = f.add('Stroke', { parentId: shape, thickness: 2 * HATCH });
  const color_ = f.add('SolidColor', { parentId: s, colorValue: color });
  const dashes = f.add('DashPath', { parentId: s, offset: 0, offsetIsPercentage: false });
  for (const length of [1, step - 1]) f.add('Dash', { parentId: dashes, length, lengthIsPercentage: false });
  return color_;
};

// Slider geometry, px: the fixed jaw stands in the first X0, the moving jaw is J wide, the ruler R high with its beam
// at CY; ticks hang from the beam, every fourth one long.
const X0 = 11;
const J = 11;
const R = 18;
const CY = 6;
const TICKS = 25;
// The jaws' outlines around the beam's center line: the reference's paths at 0.8, the tail kept 4 px wide.
const JAW: [number, number][] = [[0, -6.5], [0, 9.5], [4, 5.5], [4, 2.5], [10, 2.5], [10, -6.5]];
// Stroke width of the Arc band, as in primitives.ts (its ceiling too: a ring over 512 px across misses its outer part).
const BAND = 256;
// Opacity of the leader and its callout at rest; hover brings them to 1.
const LEADER = 0.74;

/** A row like the moving jaw's: [before: grow `value`] [item, `width` px] [after: grow 1 - `value`]. */
const sliding = ({ f, ids, layout, bindVm }: Ctx, name: string, parentId: number, style = {}, props = {}) => {
  const row = layout(name, parentId, { layoutWidthScaleType: 1, paddingLeft: X0, paddingLeftUnitsValue: 1, ...style },
    props);
  const part = (converterId: number) => {
    const id = f.add('LayoutComponent', { name: 'gap', parentId: row, fractionalWidth: 0.5, styleId: f.peek('slot') + 1 });
    bindVm(K.frac, 'value', converterId);
    f.add('LayoutComponentStyle', { parentId: id, layoutWidthScaleType: 1 });
  };
  return { row, before: () => part(ids.clamped), after: () => part(ids.flipped) };
};

export const values: Values = {
  // Layers from the top: the callout (the label over a shelf) and the stem of its leader slide with the jaw; under
  // them the ruler: the scale (beam and ticks) and, over it, the travel (amber span, moving jaw) start at the fixed
  // jaw. Enter: the pen draws the beam and the ticks as it passes, the jaw travels out, the leader comes last.
  Slider: (c) => {
    const { th, f, artboard, layout, fill, stroke, text, marker, surface, interactive, RUN_STYLES, INK, MUTED, ACCENT } = c;
    const ab = artboard('Slider', ...SIZES.Slider!);
    const root = layout('slider', ab, FILL);
    const body = layout('body', root, { ...FILL, flexDirectionValue: 0 });
    const tracks: Track[] = [];
    const appear = (object: number, from: number) => tracks.push({ object, key: K.opacity, field: 'double',
      frames: [[0, 0], [from, 0], [th.motion.enter, 1]] });

    const callout = sliding(c, 'callout', body, { layoutHeightScaleType: 2 });
    callout.before();
    const tag = layout('tag', callout.row, { flexDirectionValue: 0, layoutWidthScaleType: 2, layoutHeightScaleType: 2,
      intrinsicallySizedValue: true }, { opacity: LEADER });
    const hug = { layoutWidthScaleType: 2, layoutHeightScaleType: 2, intrinsicallySizedValue: true };
    text(layout('label', tag, hug), 'label', { ...RUN_STYLES.Slider!, lineHeight: 12 }, INK,
      { sizingValue: 0, wrapValue: 1 });
    fill(layout('shelf', tag, { layoutWidthScaleType: 1 }, { height: 1 }), INK);
    callout.after();
    appear(callout.row, 18);

    const stem = sliding(c, 'stem', body, { layoutHeightScaleType: 1 });
    stem.before();
    const lead = layout('at', stem.row, { layoutHeightScaleType: 1 }, { width: J });
    const leader = layout('leader', lead, { layoutHeightScaleType: 1 }, { width: 1, opacity: LEADER });
    fill(leader, INK);
    stem.after();
    appear(stem.row, 18);

    const ruler = layout('ruler', body, { layoutWidthScaleType: 1, flexDirectionValue: 0 }, { height: R });
    // Rive draws an earlier sibling over a later one: the travel (amber span, moving jaw) comes before the scale it
    // covers, and in the jaw the ants, the dot and the index mark come before its outline.
    const travel = sliding(c, 'travel', ruler, { widthUnitsValue: 2, layoutWidthScaleType: 0 }, { width: 100, height: R });
    tracks.push({ object: travel.row, key: K.width, field: 'double', frames: [[0, 0], [8, 0], [20, 100]] });
    const done = f.add('LayoutComponent', { name: 'done', parentId: travel.row, fractionalWidth: 0.5,
      styleId: f.peek('slot') + 1 });
    c.bindVm(K.frac, 'value', c.ids.clamped);
    f.add('LayoutComponentStyle', { parentId: done, layoutWidthScaleType: 1, flexDirectionValue: 0, paddingTop: CY,
      paddingTopUnitsValue: 1 });
    fill(layout('span', done, { layoutWidthScaleType: 1 }, { height: 2 }), ACCENT);
    const jaw = layout('jaw', travel.row, {}, { width: J, height: R });
    marker('bendThumb', jaw, 5.5, 8); // the middle of the jaw's outline (JAW at x 0.5, y CY + 0.5)
    // Focus: a dashed frame around the jaw (the reference's ants, standing). Paths are points: a parametric path
    // (Rectangle, Ellipse) in a Shape under a layout takes the layout's size.
    const ants = f.add('Shape', { name: 'ants', parentId: jaw, x: 0.5, y: CY + 0.5 });
    poly([[-3.5, -8.5], [13.5, -8.5], [13.5, 10.5], [-3.5, 10.5]])(f, ants);
    const ring = stroke(ants, clear(th.focus.color), th.focus.width);
    const dashes = f.add('DashPath', { parentId: ring.stroke, offset: 0, offsetIsPercentage: false });
    for (const length of [5, 3]) f.add('Dash', { parentId: dashes, length, lengthIsPercentage: false });
    // The leader's foot: a dot on the jaw's measuring corner.
    const dot = f.add('Shape', { name: 'dot', parentId: jaw, x: 0.5, y: CY + 0.5 - 6.5, opacity: LEADER });
    poly(Array.from({ length: 8 }, (_, i): [number, number] => [1.6 * Math.cos((i * Math.PI) / 4), 1.6 * Math.sin((i * Math.PI) / 4)]))(f, dot);
    fill(dot, INK);
    const index = f.add('Shape', { name: 'index', parentId: jaw, x: 0.5, y: CY + 0.5 });
    poly([[5, -3.5], [5, 0.5]], false)(f, index);
    const mark = stroke(index, MUTED, 1);
    const shape = f.add('Shape', { name: 'jaw', parentId: jaw, x: 0.5, y: CY + 0.5 });
    poly(JAW)(f, shape);
    fill(shape, surface('card').bg);
    const edge = stroke(shape, INK, 1);
    travel.after();

    const scale = layout('scale', ruler, { layoutWidthScaleType: 1, flexDirectionValue: 0, marginTop: -R,
      marginTopUnitsValue: 1, paddingLeft: X0, paddingLeftUnitsValue: 1, paddingRight: J - 1, paddingRightUnitsValue: 1, paddingTop: CY, paddingTopUnitsValue: 1 },
    { height: R });
    const beam = layout('beam', scale, { widthUnitsValue: 2 }, { width: 100, height: 1 });
    fill(beam, STRONG);
    marker('bendFrom', beam, 0, 0.5); // the bend (KIT.md Slider.bent): the beam's center line
    tracks.push({ object: beam, key: K.width, field: 'double', frames: [[0, 0], [14, 100]] });
    const ticks = layout('ticks', scale, { layoutWidthScaleType: 1, marginTop: 2, marginTopUnitsValue: 1 }, { height: 6 });
    for (let i = 0; i < TICKS; i++) {
      if (i) layout('gap', ticks, { layoutWidthScaleType: 1 }, { fractionalWidth: 1 });
      const long = i % 4 === 0 || i === TICKS - 1;
      const tick = layout('tick', ticks, {}, { width: 1, height: long ? 6 : 3 });
      fill(tick, long ? MUTED : FAINT);
      // the first tick's top; the last one's right edge ends the beam, whose center line is 2.5 px above the ticks
      if (i === 0) marker('bendTicks', tick, 0.5, 0);
      if (i === TICKS - 1) marker('bendTo', tick, 1, -2.5);
      const at = 1 + Math.round((13 * i) / (TICKS - 1));
      tracks.push({ object: tick, key: K.height, field: 'double', frames: [[0, 0], [at, 0], [at + 1, long ? 6 : 3]] });
    }

    // The fixed jaw, mirrored, faces the moving one at value 0.
    const fixed = f.add('Shape', { name: 'fixed', parentId: scale, x: X0 + 0.5, y: CY + 0.5 });
    poly(JAW.map(([x, y]) => [-x, y]))(f, fixed);
    fill(fixed, surface('card').bg);
    stroke(fixed, INK, 1);

    const on = (v: string) => v === 'true';
    const look = interactive({ root, body, ab, focus: (v) => [ring.color, K.color, 'color', on(v) ? th.focus.color : clear(th.focus.color)] }, {
      hover: (v): Key[] => [tag, leader, dot].map((o) => [o, K.opacity, 'double', on(v) ? 1 : LEADER]),
      // Pressed, the jaw is wet: a heavier white outline, the index mark in amber.
      pressed: (v): Key[] => [[edge.color, K.color, 'color', on(v) ? WET : INK], [edge.stroke, K.thickness, 'double', on(v) ? 2 : 1],
        [mark.color, K.color, 'color', on(v) ? ACCENT : MUTED]],
      // the host draws the ruler bent and the leader would miss the jaw; the callout with the label stays
      bent: (v): Key[] => [ruler, lead].map((o) => [o, K.opacity, 'double', on(v) ? 0 : 1]),
    });
    return { ...look, enter: [[[], tracks]] };
  },
  // The ruler's beam with the done part over it: a band outlined in amber and hatched at 45°, `value` in percent of
  // the track wide (the ×100 converter).
  Progress: ({ f, ids, artboard, layout, bindVm, fill, stroke, ACCENT }) => {
    const ab = artboard('Progress', ...SIZES.Progress!);
    const track = layout('track', ab, { ...FILL, layoutAlignmentType: 3 });
    const done = f.add('LayoutComponent', { name: 'fill', parentId: track, width: 50, clip: true,
      styleId: f.peek('slot') + 1 });
    bindVm(K.width, 'value', ids.percent);
    f.add('LayoutComponentStyle', { parentId: done, widthUnitsValue: 2, layoutHeightScaleType: 1 });
    hatch(f, done, soft(ACCENT));
    stroke(layout('edge', done, { ...FILL, ...margin(0.5) }), ACCENT, 1);
    fill(layout('beam', track, { layoutWidthScaleType: 1 }, { height: 1 }), STRONG);
    return { root: track };
  },
  // The host sizes the rect to `value` (SPEC §5.3); the bar fills it, outlined and hatched at 45° in its tone, and
  // grows from its base on enter. Square ends: `horizontal` only picks the axis it grows along.
  Bar: ({ th, f, artboard, layout, stroke, mark }) => {
    const ab = artboard('Bar', ...SIZES.Bar!, { flexDirectionValue: 0, layoutAlignmentType: 6 });
    const root = f.add('LayoutComponent', { name: 'bar', parentId: ab, width: 100, height: 100, clip: true,
      styleId: f.peek('slot') + 1 });
    f.add('LayoutComponentStyle', { parentId: root, widthUnitsValue: 2, heightUnitsValue: 2 });
    const lines = hatch(f, root, soft(mark('neutral')));
    const edge = stroke(layout('edge', root, { ...FILL, ...margin(0.5) }), mark('neutral'), 1);
    const grow = (key: number): Track[] => [{ object: root, key, field: 'double',
      frames: th.motion.grow.map(([frame, v]) => [frame, 100 * v]) }];
    return {
      root,
      switches: { tone: (t) => [[lines, K.color, 'color', soft(mark(t))], [edge.color, K.color, 'color', mark(t)]] },
      enter: [[[{ prop: 'horizontal', is: false }], grow(K.height)], [[{ prop: 'horizontal', is: true }], grow(K.width)]],
    };
  },
  // The shared Arc's construction (primitives.ts): a square, a clipping circle, the hole and a band stroked from the
  // hole outwards. Here the band is pale and both edges are drawn 1 px in the tone, each trimmed start..end like the
  // band: the circle's edge (stroked 2 px, the clip keeps the inner half) and the hole's (rounded, stroked 1 px).
  Arc: ({ f, ids, artboard, layout, bindVm, stroke, mark }) => {
    const ab = artboard('Arc', ...SIZES.Arc!, { layoutAlignmentType: 4 });
    const AUTO = 3;
    const square = layout('square', ab, { layoutWidthScaleType: 1, heightUnitsValue: AUTO, aspectRatio: 1,
      maxHeight: 100, maxHeightUnitsValue: 2, flexDirectionValue: 0, layoutAlignmentType: 4 });
    const circle = layout('circle', square, { layoutHeightScaleType: 1, widthUnitsValue: AUTO, aspectRatio: 1,
      maxWidth: 100, maxWidthUnitsValue: 2, layoutAlignmentType: 4, cornerRadiusTL: PILL }, { clip: true });
    const trim = (s: { stroke: number; color: number }) => {
      f.add('TrimPath', { parentId: s.stroke, end: Number(DEFAULTS.Arc!.end), offset: 0.25, modeValue: 1 });
      for (const prop of ['start', 'end'] as const) bindVm(defs.TrimPath.props[prop][0], prop, ids.clamped);
      return s.color;
    };
    const outer = trim(stroke(circle, mark('neutral'), 2));
    const hole = f.add('LayoutComponent', { name: 'hole', parentId: circle, styleId: f.peek('slot') + 1 });
    for (const key of [K.width, K.height]) bindVm(key, 'thickness', ids.holeSize);
    f.add('LayoutComponentStyle', { parentId: hole, widthUnitsValue: 2, heightUnitsValue: 2, cornerRadiusTL: PILL });
    const inner = trim(stroke(hole, mark('neutral'), 1));
    const band = trim(stroke(layout('band', hole, { ...FILL, cornerRadiusTL: PILL, ...margin(-BAND / 2) }),
      soft(mark('neutral')), BAND));
    return { root: circle, switches: { tone: (t) => [[outer, K.color, 'color', mark(t)], [inner, K.color, 'color', mark(t)],
      [band, K.color, 'color', soft(mark(t))]] } };
  },
  // The chart's end dot: a disc in the tone, ringed 2 px in the card's color so it stands off a line under it.
  Dot: ({ artboard, layout, fill, surface, mark }) => {
    const ab = artboard('Dot', ...SIZES.Dot!);
    const root = layout('dot', ab, { ...FILL, cornerRadiusTL: PILL });
    fill(root, surface('card').bg);
    const c = fill(layout('mark', root, { ...FILL, cornerRadiusTL: PILL, ...margin(2) }), mark('neutral'));
    return { root, switches: { tone: (t) => [[c, K.color, 'color', mark(t)]] } };
  },
};
