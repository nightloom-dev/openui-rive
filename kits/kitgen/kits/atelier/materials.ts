// Atelier: its own drawing of Surface and Fallback (ADR-0021 p.3), after the design system (kits/kitgen/design/atelier:
// objects/Surface.md, tokens.json). Not here, drawn by primitives.ts in the theme's colors, which are the system's
// already: Text (Geist on the system's scale), Divider (1 px `line`), Scrim (warm `shade`) and Ghost (`surface-inset`
// pulsing to `backdrop`).
// ponytail: no Feather. Runtime 2.60 draws nothing for a paint with a Feather of strength > 0 (b49.164: a Shape's or a
// layout's Fill, outer or inner, on SwiftShader and on a GPU), and the artboard clips what lies outside its rect, so the
// shadows outside the card (shadow-ambient, shadow-contact) are not drawn. What lies inside is drawn with gradients and
// bands: the top highlight, the darker contact edge, the inset's inner shadow. Swap the bands for Feather fills once the
// runtime draws them; the shadows outside need a host layer or an artboard larger than its rect.
import { clear, FILL, K, pad, SIZES, X, centered, type Ctx, type Key, type Materials } from '../../draw.ts';
import { layoutFill, type Paint } from '../../effects.ts';

/** tokens.json `shade` at `alpha`: every shadow of the system is warm, none is gray or black. */
const shade = (alpha: number) => ((Math.round(alpha * 255) << 24) | 0x3c2d14) >>> 0;
// A stroke is centered on the edge and the artboard clips its outer half: twice the width leaves a hairline inside.
const HAIRLINE = 1;
const RADIUS_MD = 10; // radius-md: inset cells; radius-lg (the card) is Tokens.radius
const INSET_RIM = 0x0a17160f; // shadow-inset `inset 0 0 0 1px rgba(23, 22, 15, 0.04)`
// shadow-inset `inset 0 1px 2px rgba(60, 45, 20, 0.16)`: shade along the top inside edge, gone 3 px down.
const SUNK: Paint = { kind: 'linear', from: [0, 0], to: [0, 3], stops: [[0, shade(0.16)], [1, clear(shade(0.16))]] };
// `inset 0 1px 0 sheen` (85 %) of .at-card::after: a white line along the top edge, under the 1 px hairline.
const SHEEN: Paint = { kind: 'linear', from: [0, 1], to: [0, 2.5], stops: [[0, 0xd9ffffff], [0.5, 0xd9ffffff], [1, 0x00ffffff]] };
// The card's hairline: `line` (ink at 8 %) 1.5 px wide over the backdrop and the shadow (.at-card::after border-box),
// which reads #d4cfc6 on the reference frame; here it lies on the paper, so it takes that color as it reads.
const EDGE = 0xffd4cfc6;

/** A sunk cell (surface-inset, radius-md, its inner shadow along the top and a 4 % rim) in `parentId`: its layout of
 *  `style` and `props`; `binds` bind that layout's style (they must follow it). */
const sunkCell = ({ f, layout, fill, stroke, surface }: Ctx, parentId: number, style = {}, props = {}, binds = () => {}) => {
  const id = layout('cell', parentId, { ...FILL, cornerRadiusTL: RADIUS_MD, ...style }, props);
  binds();
  fill(id, surface('inset').bg);
  layoutFill(f, id, SUNK);
  stroke(id, INSET_RIM, 2 * HAIRLINE);
  return id;
};

export const materials: Materials = {
  // A card of heavy paper: the body with its top highlight, its hairline and a contact edge a shade darker along the
  // bottom (the shadows themselves lie outside the rect: see above). `inset` is the sunk cell instead: surface-inset,
  // radius-md, the inner shadow along its top edge and a 4 % rim. Corners of the paper follow Tokens.radius.
  Surface: (c) => {
    const { th, f, artboard, layout, token, bindVm, fill, stroke, surface, line } = c;
    const ab = artboard('Surface', ...SIZES.Surface!);
    const root = layout('surface', ab, { ...FILL, cornerRadiusTL: th.tokens.radius });
    token(K.radius, 'radius');
    // `plate` carries the look and fades with `reveal` (root's opacity belongs to enter, exit and patched).
    const plate = f.add('LayoutComponent', { name: 'plate', parentId: root, styleId: f.peek('slot') + 1 });
    bindVm(K.opacity, 'reveal');
    f.add('LayoutComponentStyle', { parentId: plate, ...FILL, cornerRadiusTL: th.tokens.radius });
    token(K.radius, 'radius');
    const bg = fill(plate, surface('card').bg);
    // card and modal: the highlight along the top and the contact band along the bottom (shadow-contact's color), the
    // band clipped to the paper's corners. `rim` and the inset cell both fill the plate, so at most one of them is laid
    // out (display none, keyed on the layout's style: the object right after it). The cell keeps radius-md whatever
    // Tokens.radius is.
    const rim = layout('rim', plate, { ...FILL, cornerRadiusTL: th.tokens.radius, flexDirectionValue: 0,
      layoutAlignmentType: 6 }, { clip: true });
    token(K.radius, 'radius');
    layoutFill(f, rim, SHEEN);
    fill(layout('contact', rim, { layoutWidthScaleType: 1 }, { height: 1 }), shade(0.1));
    // On `rim` too: its clip cuts the outer half of the stroke along the round corners, not just the artboard's rect.
    const border = stroke(rim, EDGE, 2 * HAIRLINE);
    const sunk = sunkCell(c, plate, { displayValue: 1 });
    const raised = (v: string) => v === 'card' || v === 'modal';
    const variant = (v: string): Key[] => [
      [bg, K.color, 'color', v === 'inset' ? clear(surface('card').bg) : surface(v).bg],
      [rim + 1, K.display, 'uint', raised(v) ? 0 : 1],
      [sunk + 1, K.display, 'uint', v === 'inset' ? 0 : 1],
    ];
    return { root, switches: { variant, tone: (t) => [[border.color, K.color, 'color', t === 'neutral' ? EDGE : line(t)]] } };
  },
  // An unknown component sits in a sunk cell, like an empty field: surface-inset, its inner shadow, muted caption.
  Fallback: (c) => {
    const { artboard, padX, text, RUN_STYLES, SPACE, MUTED } = c;
    const ab = artboard('Fallback', ...SIZES.Fallback!);
    const root = sunkCell(c, ab, pad(SPACE, X), {}, padX);
    text(root, 'text', RUN_STYLES.Fallback!, MUTED, centered);
    return { root };
  },
};
