// Atelier: its own drawing of Slider, Progress, Bar, Arc, Segment, Dot (ADR-0021 p.3).
// A primitive not here is drawn by primitives.ts from the theme.
// The track is the brand book's slider groove (design/atelier, objects/Slider.md, tokens slider-track, slider-thumb,
// shadow-inset, shadow-raised): surface-inset, 6 px, round, a warm shadow inside, the fill in accent. Progress is that
// track, Bar its fill. Arc, Segment and Dot keep the shared drawing (a round mark in the tone, as the chart's line and
// last point): a track under an Arc would cover the Arc before it in a pie.
// The runtime draws no Feather on a layout's fill: the shadows are gradients, an inner one a linear gradient down
// from the top edge, a drop shadow a radial one centered below the thumb.
import { clear, FILL, K, margin, middle, pad, PILL, SIZES, X, type Ctx, type Key, type Values } from '../../draw.ts';
import { paintInto, type Paint } from '../../effects.ts';
import { DRAW } from '../../primitives.ts';
import { defs } from '../../riv.ts';

const SHEEN = 0xffffffff; // sheen: the thumb
const FAINT = 0xff87857d; // ink-faint: the ticks, the thumb's center
const STRONG = 0x2917160f; // line-strong: the thumb's outline
const GROOVE = 6; // slider-track
const THUMB = 22; // slider-thumb
const RAIL = 34; // the row the thumb runs in: the thumb, its focus ring 2 px off it, the ticks under the groove
// The brand book's ticks without detents (more than 24 steps): 25, every fourth and the last major (7 px, else 5).
// ponytail: the kit does not know the step (Slider.value is 0..1), so never a tick per step (24 steps or fewer);
// that needs the step in KIT.md (decision openui_rive-5jl).
const TICKS = 25;
const OPACITY = defs.LinearGradient.props.opacity[0]; // a RadialGradient's too

/** The shade tone at `alpha`: every Atelier shadow is warm. */
const shade = ({ th }: Ctx, alpha: number) => ((Math.round(alpha * 255) << 24) | (th.shade & 0xffffff)) >>> 0;

/** A fill of the layout's own rounded rect in `paint`. Returns the id of its paint (a gradient's opacity is keyed). */
function coat({ f }: Ctx, parentId: number, paint: Paint) {
  const fill = f.add('Fill', { parentId });
  const id = f.peek('slot');
  paintInto(f, fill, paint);
  return id;
}

/** shadow-inset (0 1px 2px, shade at 16 %) over the fills of `id`: dark at the top edge, gone 3 px down. */
const sunk = (c: Ctx, id: number) => coat(c, id, { kind: 'linear', from: [0, 0], to: [0, 3],
  stops: [[0, shade(c, 0.16)], [1, clear(shade(c, 0.16))]] });

/** A drop shadow of the thumb in its ring (`size` px square, the thumb in the middle): shade at `alpha`, centered `dy`
 * px below the thumb, solid to `solid` of `r` and gone at `r`, at `opacity`; the ring's circle clips it. */
const drop = (c: Ctx, ring: number, size: number, alpha: number, dy: number, r: number, solid: number, opacity: number) =>
  coat(c, ring, { kind: 'radial', from: [size / 2, size / 2 + dy], to: [size / 2 + r, size / 2 + dy], opacity,
    stops: [[0, shade(c, alpha)], [solid, shade(c, alpha)], [1, clear(shade(c, alpha))]] });

/** A layout in the row `parentId` that grows by `value` through `converterId` (clamped: value, flipped: 1 - value). */
function share({ f, bindVm }: Ctx, parentId: number, name: string, converterId: number, style = {}) {
  const id = f.add('LayoutComponent', { name, parentId, fractionalWidth: 0.5, styleId: f.peek('slot') + 1 });
  bindVm(K.frac, 'value', converterId);
  f.add('LayoutComponentStyle', { parentId: id, layoutWidthScaleType: 1, ...style });
  return id;
}

/** The groove filling `parentId` and its accent fill: the row [fill, rest] grows by `value` and 1 - `value`, so a
 * value past 0..1 stays in the groove. */
function groove(c: Ctx, parentId: number) {
  const { ids, fill, tone, ACCENT } = c;
  fill(parentId, tone('neutral').tint);
  sunk(c, parentId);
  const bar = share(c, parentId, 'fill', ids.clamped, { layoutHeightScaleType: 1, cornerRadiusTL: PILL });
  fill(bar, ACCENT);
  sunk(c, bar);
  share(c, parentId, 'rest', ids.flipped);
}

export const values: Values = {
  Progress: (c) => {
    const track = c.layout('track', c.artboard('Progress', ...SIZES.Progress!), { ...FILL, cornerRadiusTL: PILL });
    groove(c, track);
    return { root: track };
  },
  // The groove's fill: round at the end it grows to, the same shadow inside.
  Bar: (c) => {
    const look = DRAW.Bar({ ...c, th: { ...c.th, barRadius: PILL } });
    sunk(c, look.root);
    return look;
  },
  // [label | rail]: the label (text-label, ink-muted) as wide as its text, then the rail, a column of 32 px: the
  // groove (y 12..18), the row the thumb runs in (y 0..30, laid over the groove by a negative margin) and the ticks
  // (y 27..34). The row is [done, ring, rest]: done and rest fill it with flex grow `value` and 1 - `value`, so the
  // thumb's left edge sits at value × (groove - thumb): it never leaves the groove. The row reaches 4 px past the
  // groove on both sides, where the rail's padding leaves room for the focus ring. The ring (focus: 2 px, 2 px off the
  // thumb) circles the thumb, not the artboard; pressed and focused light the thumb's center in accent (×1.2).
  Slider: (c) => {
    const { th, ids, artboard, layout, fill, stroke, text, marker, interactive, ACCENT, MUTED } = c;
    const ab = artboard('Slider', ...SIZES.Slider!);
    const root = layout('slider', ab, { ...FILL, layoutAlignmentType: 3 });
    const body = layout('body', root, { ...FILL, layoutAlignmentType: 3 });
    const label = layout('label', body, { layoutWidthScaleType: 2, layoutHeightScaleType: 1, intrinsicallySizedValue: true,
      ...pad(8, ['Right'], 'margin'), ...pad(2, ['Bottom'], 'margin') });
    text(label, 'label', th.type.caption!, MUTED, { ...middle, sizingValue: 0 });
    const out = 2 * th.focus.width; // the ring's room past the groove
    const rail = layout('rail', body, { layoutWidthScaleType: 1, flexDirectionValue: 0, ...pad(out, X) }, { height: RAIL });
    const span = THUMB + 2 * out; // the run's height: the thumb in its ring
    const run = layout('run', rail, { layoutWidthScaleType: 1, layoutAlignmentType: 3, ...pad(-out, X, 'margin') },
      { height: span });
    share(c, run, 'done', ids.clamped);
    const { color: on, width } = th.focus;
    const size = THUMB + 2 * out - width;
    const ring = layout('ring', run, { cornerRadiusTL: PILL, ...margin(width / 2), ...pad(out - width / 2) },
      { width: size, height: size });
    // shadow-raised (0 4px 10px -3px at 18 %, 0 1px 1px at 10 %) in the 3 px between the thumb and the ring's edge;
    // hover shows shadow-lifted (lower, wider, 26 %), the system's shadow of a dragged thumb.
    const raised = drop(c, ring, size, 0.18, 2, size / 2 - 1, 0.6, 1);
    const lifted = drop(c, ring, size, 0.26, 3, size / 2, 0.55, 0);
    const focusRing = stroke(ring, clear(on), width).color;
    const thumb = layout('thumb', ring, { cornerRadiusTL: PILL, layoutAlignmentType: 4 }, { width: THUMB, height: THUMB });
    fill(thumb, SHEEN);
    stroke(thumb, STRONG, 1);
    marker('bendThumb', thumb, THUMB / 2, THUMB / 2);
    const center = layout('center', thumb, { cornerRadiusTL: PILL }, { width: 6, height: 6 });
    fill(center, FAINT);
    const cue = fill(center, clear(ACCENT)); // focused
    const live = fill(center, clear(ACCENT)); // pressed
    share(c, run, 'rest', ids.flipped);
    // After the run, so under it: an earlier sibling draws over a later one.
    const track = layout('groove', rail, { layoutWidthScaleType: 1, cornerRadiusTL: PILL,
      ...pad(-(span + GROOVE) / 2, ['Top'], 'margin') }, { height: GROOVE });
    groove(c, track);
    // The bend (KIT.md Slider.bent): the groove's center line from end to end; the right end is a 0 px item after
    // [fill, rest].
    marker('bendFrom', track, 0, GROOVE / 2);
    marker('bendTo', layout('end', track, {}, { width: 0, height: 0 }), 0, GROOVE / 2);
    const ticks = layout('ticks', rail, { layoutWidthScaleType: 1, ...pad(THUMB / 2 - 0.5, X),
      ...pad(span / 2 - GROOVE / 2 - 3, ['Top'], 'margin') }, { height: 7 });
    marker('bendTicks', ticks, THUMB / 2, 0);
    for (let i = 0; i < TICKS; i++) {
      if (i) layout('gap', ticks, { layoutWidthScaleType: 1 });
      fill(layout(`tick${i}`, ticks, {}, { width: 1, height: i % 4 && i < TICKS - 1 ? 5 : 7 }), FAINT);
    }
    const lit = (color: number, v: string): Key => [color, K.color, 'color', v === 'true' ? ACCENT : clear(ACCENT)];
    const grown = (v: string): Key[] => [[center, K.width, 'double', v === 'true' ? 7.2 : 6],
      [center, K.height, 'double', v === 'true' ? 7.2 : 6]];
    const focus = (v: string): Key => [focusRing, K.color, 'color', v === 'true' ? on : clear(on)];
    return interactive({ root, body, focus, ab }, {
      focused: (v) => [focus(v), lit(cue, v)],
      hover: (v) => [[raised, OPACITY, 'double', v === 'true' ? 0 : 1], [lifted, OPACITY, 'double', v === 'true' ? 1 : 0]],
      pressed: (v) => [lit(live, v), ...grown(v)],
      // the host draws the run, the groove and the ticks bent; the label stays
      bent: (v) => [run, track, ticks].map((o): Key => [o, K.opacity, 'double', v === 'true' ? 0 : 1]),
    });
  },
};
