// Atelier: its own drawing of Slider, Progress, Bar, Arc, Segment, Dot (ADR-0021 p.3).
// A primitive not here is drawn by primitives.ts from the theme.
// The track is the brand book's slider groove (design/atelier, objects/Slider.md, tokens slider-track, slider-thumb,
// shadow-inset, shadow-raised): surface-inset, 6 px, round, a warm shadow inside, the fill in accent. Progress is that
// track, Bar its fill. Arc, Segment and Dot keep the shared drawing (a round mark in the tone, as the chart's line and
// last point): a track under an Arc would cover the Arc before it in a pie.
import { clear, FILL, K, margin, middle, pad, PILL, SIZES, X, type Ctx, type Key, type Values } from '../../draw.ts';
import type { Blur } from '../../effects.ts';
import { DRAW } from '../../primitives.ts';

const SHEEN = 0xffffffff; // sheen: the thumb
const FAINT = 0xff87857d; // ink-faint: the ticks, the thumb's center
const STRONG = 0x2917160f; // line-strong: the thumb's outline
const GROOVE = 6; // slider-track
const THUMB = 22; // slider-thumb
const RAIL = 32; // the row the thumb runs in: the thumb, its focus ring 2 px off it, the ticks under the groove
// ponytail: the kit does not know the step (Slider.value is 0..1), so a tick each tenth, the ends and the half major;
// ticks per step need the step in KIT.md.
const TICKS = 11;

/** The shade tone at `alpha`: every Atelier shadow is warm. */
const shade = ({ th }: Ctx, alpha: number) => ((Math.round(alpha * 255) << 24) | (th.shade & 0xffffff)) >>> 0;

/** A fill of the layout's own rounded rect in `color`, blurred by `blur`: a shadow under the fills after it, or an
 * inner shadow over the fills before it. Returns its SolidColor. */
function coat({ f }: Ctx, parentId: number, color: number, blur: Blur) {
  const fill = f.add('Fill', { parentId });
  const solid = f.add('SolidColor', { parentId: fill, colorValue: color });
  f.add('Feather', { parentId: fill, strength: blur.strength, offsetX: blur.x ?? 0, offsetY: blur.y ?? 0, inner: !!blur.inner });
  return solid;
}

/** shadow-inset over the fills of `id`: 0 1px 2px, shade at 16 %. */
const sunk = (c: Ctx, id: number) => coat(c, id, shade(c, 0.16), { strength: 2, y: 1, inner: true });

/** The groove filling `parentId` and its accent fill, `value` in percent of it (the ×100 converter). */
function groove(c: Ctx, parentId: number) {
  const { f, ids, bindVm, fill, tone, ACCENT } = c;
  fill(parentId, tone('neutral').tint);
  sunk(c, parentId);
  const bar = f.add('LayoutComponent', { name: 'fill', parentId, width: 50, styleId: f.peek('slot') + 1 });
  bindVm(K.width, 'value', ids.percent);
  f.add('LayoutComponentStyle', { parentId: bar, widthUnitsValue: 2, layoutHeightScaleType: 1, cornerRadiusTL: PILL });
  fill(bar, ACCENT);
  sunk(c, bar);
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
  // (y 27..32). The row is [done, ring, rest]: done and rest fill it with flex grow `value` and 1 - `value`, so the
  // thumb's left edge sits at value × (groove - thumb): it never leaves the groove. The row reaches 4 px past the
  // groove on both sides, where the rail's padding leaves room for the focus ring. The ring (focus: 2 px, 2 px off the
  // thumb) circles the thumb, not the artboard; pressed and focused light the thumb's center in accent (×1.2).
  Slider: (c) => {
    const { th, f, ids, artboard, layout, bindVm, fill, stroke, text, interactive, ACCENT, MUTED } = c;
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
    const spacer = (name: string, converterId: number) => {
      const id = f.add('LayoutComponent', { name, parentId: run, fractionalWidth: 0.5, styleId: f.peek('slot') + 1 });
      bindVm(K.frac, 'value', converterId);
      f.add('LayoutComponentStyle', { parentId: id, layoutWidthScaleType: 1 });
    };
    spacer('done', ids.clamped);
    const { color: on, width } = th.focus;
    const ring = layout('ring', run, { cornerRadiusTL: PILL, ...margin(width / 2), ...pad(out - width / 2) },
      { width: THUMB + 2 * out - width, height: THUMB + 2 * out - width });
    const focusRing = stroke(ring, clear(on), width).color;
    const thumb = layout('thumb', ring, { cornerRadiusTL: PILL, layoutAlignmentType: 4 }, { width: THUMB, height: THUMB });
    // shadow-raised (0 4px 10px -3px at 18 %, 0 1px 1px at 10 %); hover lifts it (shadow-lifted, 26 %).
    coat(c, thumb, shade(c, 0.18), { strength: 6, y: 3 });
    const lifted = coat(c, thumb, clear(shade(c, 0.26)), { strength: 8, y: 4 });
    coat(c, thumb, shade(c, 0.1), { strength: 1, y: 1 });
    fill(thumb, SHEEN);
    stroke(thumb, STRONG, 1);
    const center = layout('center', thumb, { cornerRadiusTL: PILL }, { width: 6, height: 6 });
    fill(center, FAINT);
    const cue = fill(center, clear(ACCENT)); // focused
    const live = fill(center, clear(ACCENT)); // pressed
    spacer('rest', ids.flipped);
    // After the run, so under it: an earlier sibling draws over a later one.
    groove(c, layout('groove', rail, { layoutWidthScaleType: 1, cornerRadiusTL: PILL,
      ...pad(-(span + GROOVE) / 2, ['Top'], 'margin') }, { height: GROOVE }));
    const ticks = layout('ticks', rail, { layoutWidthScaleType: 1, ...pad(THUMB / 2 - 0.5, X),
      ...pad(span / 2 - GROOVE / 2 - 3, ['Top'], 'margin') }, { height: 5 });
    for (let i = 0; i < TICKS; i++) {
      if (i) layout('gap', ticks, { layoutWidthScaleType: 1 });
      fill(layout('tick', ticks, {}, { width: 1, height: i % 5 ? 3 : 5 }), FAINT);
    }
    const lit = (color: number, v: string): Key => [color, K.color, 'color', v === 'true' ? ACCENT : clear(ACCENT)];
    const grown = (v: string): Key[] => [[center, K.width, 'double', v === 'true' ? 7.2 : 6],
      [center, K.height, 'double', v === 'true' ? 7.2 : 6]];
    const focus = (v: string): Key => [focusRing, K.color, 'color', v === 'true' ? on : clear(on)];
    return interactive({ root, body, focus, ab }, {
      focused: (v) => [focus(v), lit(cue, v)],
      hover: (v) => [[lifted, K.color, 'color', v === 'true' ? shade(c, 0.26) : clear(shade(c, 0.26))]],
      pressed: (v) => [lit(live, v), ...grown(v)],
    });
  },
};
