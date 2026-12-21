// Blueprint: its own drawing of Surface, Text, Divider, Ghost and Fallback (ADR-0021 p.3), after the reference in
// kits/kitgen/design/blueprint (objects/Surface.md, objects/Text.md, showcase/bundle.css). A primitive not here is
// drawn by primitives.ts from the theme: Scrim is the shared veil in the theme's shade, the reference has no overlay.
// Square corners and no shadows anywhere (README): nothing here reads Tokens.radius.
import { centered, clear, FILL, K, margin, pad, SIZES, UNBOUNDED, X, type Ctx, type Key, type Materials,
  type Track } from '../../draw.ts';
import { defs } from '../../riv.ts';

// tokens.json
const SURFACE = 0xdb082545; // surface: the sheet, the grid shows through
const SOLID = 0xff09284a; // surface-solid: a modal sheet over the scrim
const INSET = 0x8004162c; // surface-inset: a recess in the sheet
const SHEETS: Record<string, number> = { card: SURFACE, panel: SURFACE, modal: SOLID, inset: INSET };
const STRONG = 0xc7f1f4ee; // line-strong: the rule under a title
const PENCIL = 0x61f1f4ee; // pencil: construction lines
const GAP = 8; // the contour stops this far from a corner, where the registration cross stands
const CROSS = 0x8c; // alpha of a cross at rest (opacity .55)
const TURN = Math.PI / 4; // a cross stands up from 45°

type Segment = [number, number, number, number];
const CROSS_PATH: Segment[] = [[-5, 0, 5, 0], [0, -5, 0, 5]];
// A dimension line's end mark: a 45° tick through the end point (bp-card__dim, `l6,-6`).
const TICK: Segment[] = [[-3, 3, 3, -3]];

/** 1 px pen strokes of `segments`, centered on the pixel at (0, 0) of layout `parentId`. */
const pen = ({ f }: Ctx, parentId: number, segments: Segment[], colorValue: number) => {
  const shape = f.add('Shape', { parentId, x: 0.5, y: 0.5 });
  for (const [x0, y0, x1, y1] of segments) {
    const path = f.add('PointsPath', { parentId: shape });
    f.add('StraightVertex', { parentId: path, x: x0, y: y0 });
    f.add('StraightVertex', { parentId: path, x: x1, y: y1 });
  }
  const stroke = f.add('Stroke', { parentId: shape, thickness: 1 });
  return { shape, color: f.add('SolidColor', { parentId: stroke, colorValue }) };
};

/** A dashed outline of layout `parentId` (`dash` on, `dash` off): the hidden edge of a drawing (bp-inset). The layout
 * lies half a pixel in, so the 1 px stroke on its edge covers whole pixels. */
const dashed = ({ f, stroke }: Ctx, parentId: number, colorValue: number, thickness = 1, dash = 3) => {
  const s = stroke(parentId, colorValue, thickness);
  const dashes = f.add('DashPath', { parentId: s.stroke, offset: 0, offsetIsPercentage: false });
  for (let i = 0; i < 2; i++) f.add('Dash', { parentId: dashes, length: dash, lengthIsPercentage: false });
  return { ...s, dashes };
};

/** `object`'s `key` goes from 0 to 100 (a percent size) between frames `from` and `to` of the enter. */
const plot = (object: number, key: number, from: number, to: number): Track =>
  ({ object, key, field: 'double', frames: [...(from ? [[0, 0]] as [number, number][] : []), [from, 0], [to, 100]] });

export const materials: Materials = {
  // A sheet on the grid: a 1 px contour that stops GAP px short of the corners, a registration cross on each corner.
  // Enter: the pen draws the contour clockwise from the top left corner (the edges as percent lengths), each cross
  // stands up from 45° once the contour has passed it. The contour still draws at frame 15 (about two thirds), as
  // AC-15 checks. Variants: `inset` is a recess with a dashed rim and no crosses, `header` only rules off its bottom,
  // `modal` is opaque over the scrim, `clear` draws nothing. Hover (crosses turning, marching ants) is not drawn:
  // Surface takes no pointer (KIT.md).
  Surface: (c) => {
    const { f, artboard, layout, bindVm, fill, line, ink } = c;
    // Unclipped: a cross is centered on its corner, its outer arms stand past the sheet as on the reference.
    const ab = artboard('Surface', ...SIZES.Surface!, {}, { clip: false });
    const root = layout('surface', ab, FILL);
    // `plate` carries the look and fades with `reveal` (root's opacity belongs to enter, exit and patched); `frame`
    // takes back its half pixel inset, so the contour lies on whole pixels.
    const plate = f.add('LayoutComponent', { name: 'plate', parentId: root, styleId: f.peek('slot') + 1 });
    bindVm(K.opacity, 'reveal');
    f.add('LayoutComponentStyle', { parentId: plate, ...FILL, ...margin(0.5), flexDirectionValue: 0 });
    const bg = fill(plate, SURFACE);
    const rim = dashed(c, plate, line('neutral'), 0);
    const frame = layout('frame', plate, { ...FILL, ...margin(-0.5), flexDirectionValue: 0 });

    const crossInk = (t: string) => ((ink(t) & 0xffffff) | (CROSS << 24)) >>> 0;
    const crosses: { shape: number; color: number; at: number }[] = [];
    const corner = (name: string, parentId: number, at: number) => {
      const id = layout(name, parentId, {}, { width: 1, height: 1 });
      crosses.push({ ...pen(c, id, CROSS_PATH, crossInk('neutral')), at });
      return id;
    };
    const edges: number[] = [];
    // An edge runs from GAP px past one corner to GAP px before the next, growing from the end `align` puts it at.
    const edge = (name: string, parentId: number, across: boolean, align: number) => {
      const hold = layout('side', parentId, across
        ? { layoutWidthScaleType: 1, layoutHeightScaleType: 1, layoutAlignmentType: align, ...pad(GAP - 1, X) }
        : { layoutHeightScaleType: 1, flexDirectionValue: 0, layoutAlignmentType: align, ...pad(GAP - 1, ['Top', 'Bottom']) },
      across ? {} : { width: 1 });
      const bar = layout(name, hold, across ? { widthUnitsValue: 2, layoutHeightScaleType: 1 }
        : { heightUnitsValue: 2, layoutWidthScaleType: 1 }, across ? { width: 100 } : { height: 100 });
      edges.push(fill(bar, line('neutral')));
      return { hold, bar };
    };
    const row = (name: string) => layout(`row-${name}`, frame, { layoutWidthScaleType: 1 }, { height: 1 });
    // Frames of the enter: the pen reaches the corners at these, the edges' lengths apart (224 and 144 px at 240 × 160).
    const [tr, br, bl, tl] = [7, 11, 18, 22];
    const top = row('top');
    corner('tl', top, tl);
    const t = edge('edge-top', top, true, 0);
    corner('tr', top, tr);
    const mid = layout('row-middle', frame, FILL);
    const l = edge('edge-left', mid, false, 6);
    layout('inside', mid, { layoutWidthScaleType: 1, layoutHeightScaleType: 1 });
    const r = edge('edge-right', mid, false, 0);
    const bottom = row('bottom');
    const cbl = corner('bl', bottom, bl);
    const b = edge('edge-bottom', bottom, true, 2);
    const cbr = corner('br', bottom, br);

    const variant = (v: string): Key[] => {
      const sheet = ['card', 'panel', 'modal'].includes(v);
      const show = (id: number, on: boolean): Key => [id, K.opacity, 'double', on ? 1 : 0];
      // A header is ruled off under its whole width, without the crosses.
      const reach = v === 'header' ? 0 : GAP - 1;
      return [[bg, K.color, 'color', SHEETS[v] ?? clear(SURFACE)],
        [rim.stroke, K.thickness, 'double', v === 'inset' ? 1 : 0], show(top, sheet), show(mid, sheet),
        show(bottom, sheet || v === 'header'), show(cbl, sheet), show(cbr, sheet),
        [b.hold + 1, K.padLeft, 'double', reach], [b.hold + 1, K.padRight, 'double', reach]];
    };
    const tone = (tn: string): Key[] => [[rim.color, K.color, 'color', line(tn)],
      ...edges.map((id): Key => [id, K.color, 'color', line(tn)]),
      ...crosses.map(({ color }): Key => [color, K.color, 'color', crossInk(tn)])];
    const enter: Track[] = [plot(t.bar, K.width, 0, tr), plot(r.bar, K.height, tr, br), plot(b.bar, K.width, br, bl),
      plot(l.bar, K.height, bl, tl),
      ...crosses.flatMap(({ shape, at }): Track[] => [
        { object: shape, key: K.opacity, field: 'double', frames: [[0, 0], [at, 0], [at + 1, 1]] },
        { object: shape, key: defs.Shape.props.rotation[0], field: 'double',
          frames: [[0, TURN], [at, TURN], [Math.min(at + 4, c.th.motion.enter), 0]] }])];
    return { root, switches: { variant, tone }, enter: [[[], enter]] };
  },
  // A title (h2, h3) is ruled off in line-strong; the rule is a dimension line with a tick at each end, drawn after
  // the text fades in. It lies on the last pixel row of the line box: 1 px high with a -1 px margin, it adds nothing
  // to the height the text hugs (KIT.md, Exception 1; metrics.json). The reference rules off the last line's width:
  // the artboard cannot measure it, so the rule spans the box, as the reference does without its script.
  // ponytail: no `code` in a mono font (Blueprint is all mono); a mono theme takes the shared Text's second run.
  Text: (c) => {
    const { th, artboard, layout, text, fill, ink, INK } = c;
    const ab = artboard('Text', ...SIZES.Text!, { flexDirectionValue: 0, intrinsicallySizedValue: true,
      layoutHeightScaleType: 2 });
    const wrap = { layoutWidthScaleType: 1, layoutHeightScaleType: 2, intrinsicallySizedValue: true };
    const box = layout('box', ab, { ...wrap, flexDirectionValue: 0 });
    const t = text(layout('body', box, wrap), 'text', th.type.body!, INK, { sizingValue: 1, width: UNBOUNDED }, true);
    const rule = layout('rule', box, { widthUnitsValue: 2, layoutAlignmentType: 2, marginTop: -1,
      marginTopUnitsValue: 1 }, { width: 100, height: 1, opacity: 0 });
    fill(rule, STRONG);
    pen(c, rule, TICK, STRONG);
    pen(c, layout('end', rule, {}, { width: 1, height: 1 }), TICK, STRONG);
    return { root: box, switches: {
      style: (s) => [[t.paint, K.fontSize, 'double', th.type[s]!.size], [t.paint, K.lineHeight, 'double', th.type[s]!.lineHeight],
        [rule, K.opacity, 'double', s === 'h2' || s === 'h3' ? 1 : 0]],
      tone: (tn) => [[t.color, K.color, 'color', ink(tn)]],
    }, enter: [[[], [plot(rule, K.width, 6, 18)]]] };
  },
  // A thin line with a 45° tick at each end, drawn from the left on enter. The ticks reach 2.5 px past the 1 px rect.
  Divider: (c) => {
    const { artboard, layout, fill, line } = c;
    const ab = artboard('Divider', ...SIZES.Divider!);
    const root = layout('divider', ab, FILL);
    const rule = layout('rule', root, { widthUnitsValue: 2, layoutHeightScaleType: 1, layoutAlignmentType: 2 },
      { width: 100 });
    const color = fill(rule, line('neutral'));
    const ticks = [pen(c, rule, TICK, line('neutral')),
      pen(c, layout('end', rule, { layoutHeightScaleType: 1 }, { width: 1 }), TICK, line('neutral'))];
    return { root, switches: { tone: (tn) => [[color, K.color, 'color', line(tn)],
      ...ticks.map((k): Key => [k.color, K.color, 'color', line(tn)])] },
    enter: [[[], [plot(rule, K.width, 0, 12)]]] };
  },
  // What streams in is not drawn yet: recessed cells (inset) whose pencil outline marches, as a sheet's ants do
  // while its props stream (4 on, 4 off). The kinds are those of the shared Ghost. The outline lies 1 px inside each
  // cell, so the painted area stays the same while it marches.
  Ghost: (c) => {
    const { th, artboard, layout, fill, SPACE } = c;
    const ab = artboard('Ghost', ...SIZES.Ghost!);
    const root = layout('ghost', ab, FILL);
    const ants: number[] = [];
    const cell = (parentId: number, style = {}, props = {}) => {
      const id = layout('cell', parentId, style, props);
      fill(id, INSET);
      ants.push(dashed(c, layout('outline', id, { ...FILL, ...margin(1) }), PENCIL, 1, 4).dashes);
    };
    const block = layout('block', root, FILL);
    cell(block, FILL);
    const line = layout('line', root, { ...FILL, layoutAlignmentType: 3, displayValue: 1 });
    cell(line, { widthUnitsValue: 2, heightUnitsValue: 2 }, { width: 100, height: 60 });
    const chart = layout('chart', root, { ...FILL, layoutAlignmentType: 6, gapHorizontal: SPACE,
      gapHorizontalUnitsValue: 1, displayValue: 1 });
    for (const height of [45, 70, 55, 90, 65]) cell(chart, { layoutWidthScaleType: 1, heightUnitsValue: 2 }, { height });
    const kinds: Record<string, number> = { block, line, chart };
    // Three dash periods per pulse: 16 px/s at Blueprint's 90 frames.
    return { root, switches: { kind: (k) => Object.entries(kinds).map(([kind, id]): Key =>
      [id + 1, K.display, 'uint', kind === k ? 0 : 1]) },
    loop: ants.map((object) => ({ object, key: defs.DashPath.props.offset[0], field: 'double' as const,
      frames: [[0, 0], [th.motion.pulse, 24]] })) };
  },
  // A recess like an inset cell: dashed rim, the reason in caption muted in the middle.
  Fallback: (c) => {
    const { artboard, layout, token, fill, text, RUN_STYLES, SPACE, LINE, MUTED } = c;
    const ab = artboard('Fallback', ...SIZES.Fallback!);
    const root = layout('fallback', ab, { ...FILL, ...margin(0.5), ...pad(SPACE, X) });
    token(K.padLeft, 'space');
    token(K.padRight, 'space');
    fill(root, INSET);
    dashed(c, root, LINE);
    text(root, 'text', RUN_STYLES.Fallback!, MUTED, centered);
    return { root };
  },
};
