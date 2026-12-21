// Atelier: its own drawing of Button, Tab, Toggle, Tag, MenuItem (ADR-0021 p.3), after the reference
// kits/kitgen/design/atelier (showcase #c-button, the tabs and delta chips of #c-chart, objects/Button.md, tokens.json).
// A soft key: ink `primary` with a silk sheen and a key shadow, a light `secondary` on a hairline, a bodiless `ghost`;
// the press flattens the key and collapses its shadow. Tabs are ghost keys, the active one an ink plate; a menu item
// is a ghost key too. Toggle and Tag have no reference: a toggle is a small key (light off, ink on), a tag the chip.
import { centered, clear, FILL, K, middle, pad, PILL, SIZES, X, type Cond, type Controls, type Ctx, type Key,
  type Look } from '../../draw.ts';
import { paintInto, type Paint } from '../../effects.ts';
import { defs } from '../../riv.ts';

const SHEEN = 0xffffffff;
const NEGATIVE = 0xffb0351a;
/** `color` at `a` (0..1) opacity. */
const alpha = (color: number, a: number) => ((Math.round(a * 255) << 24) | (color & 0xffffff)) >>> 0;
const MARGIN_TOP = defs.LayoutComponentStyle.props.marginTop[0];
const GRADIENT_OPACITY = defs.LinearGradient.props.opacity[0];

/** A fill of the layout `parentId`; returns its SolidColor (or gradient) id. */
function fillOf(f: Ctx['f'], parentId: number, paint: Paint) {
  const fill = f.add('Fill', { parentId });
  const at = f.peek('slot');
  paintInto(f, fill, paint);
  return at;
}
/** The silk sheen: white 11 % at the top, gone `h` px down. */
const sheenOf = (f: Ctx['f'], parentId: number, h: number) =>
  fillOf(f, parentId, { kind: 'linear', from: [0, 0], to: [0, h], stops: [[0, alpha(SHEEN, 0.11)], [1, clear(SHEEN)]] });

/** What a key shows in one state: colors 0xAARRGGBB; `sheen`, `pool`, `dent`, `edge` opacities; `sink` px the top
 * comes down. */
type Snap = { base: number; sheen: number; pool: number; wash: number; dent: number; edge: number; border: number;
  label: number; ambient: number; contact: number; sink: number };
type Press = 'idle' | 'hover' | 'pressed';
const NONE: Snap = { base: clear(SHEEN), sheen: 0, pool: 0, wash: clear(SHEEN), dent: 0, edge: 0, border: clear(SHEEN),
  label: 0, ambient: clear(SHEEN), contact: clear(SHEEN), sink: 0 };

/**
 * A soft key in the control's body. The shadows are plain fills of two layouts under the key that reach 2 px and 1 px
 * below it (`ambient` inset 3 px, `contact` 1 px), since the runtime draws no Feather here; they stay inside the
 * focus ring's gap. The inner highlight (`edge`) and the press dent are gradients from the key's top. One layer `key`
 * holds every look: a state per value of `by` (a variant or a boolean) and per idle, hover, pressed and disabled.
 */
function keycap(c: Ctx, name: string, radius: number, by: { prop: string; values: string[] },
  look: (value: string, press: Press) => Partial<Snap>, start = false) {
  const { f, control, layout, text, RUN_STYLES, th } = c;
  // The focus ring runs 2 px off the key (the system's 2 px offset): its corners are the key's plus that.
  const ctl = control(name, {}, radius === PILL ? PILL : radius + th.focus.gap - th.focus.width / 2);
  const S = 3;
  const m = (n: number, sides: string[]) => pad(n, sides, 'margin');
  const drop = layout('ambient', ctl.body, { ...FILL, ...m(S, [...X, 'Top']), ...m(-2, ['Bottom']), cornerRadiusTL: radius });
  const ambient = fillOf(f, drop, NONE.ambient);
  const under = layout('contact', drop, { ...FILL, ...m(1 - S, X), ...m(-S, ['Top']), ...m(1, ['Bottom']), cornerRadiusTL: radius });
  const contact = fillOf(f, under, NONE.contact);
  const face = layout('face', under, { ...FILL, ...m(-1, X), ...m(0, ['Top']), ...m(1, ['Bottom']), layoutAlignmentType: 4,
    ...pad(c.SPACE, X), cornerRadiusTL: radius });
  const base = fillOf(f, face, NONE.base);
  const sheen = sheenOf(f, face, 20);
  // The pool of light under the cursor stands where the system's light is, top left.
  const pool = fillOf(f, face, { kind: 'radial', from: [28, -12], to: [84, -12], stops: [[0, alpha(SHEEN, 0.26)], [1, clear(SHEEN)]] });
  const wash = fillOf(f, face, NONE.wash);
  const dent = fillOf(f, face, { kind: 'linear', from: [0, 0], to: [0, 3], stops: [[0, alpha(th.shade, 0.16)], [1, clear(th.shade)]] });
  const edge = fillOf(f, face, { kind: 'linear', from: [0, 0], to: [0, 2], stops: [[0, SHEEN], [0.5, SHEEN], [1, clear(SHEEN)]] });
  const border = c.stroke(face, NONE.border, 1).color;
  const label = text(layout('label', face, FILL), 'label', RUN_STYLES[name]!, NONE.label, start ? middle : centered).color;
  const keys = (s: Snap): Key[] => [[base, K.color, 'color', s.base], [wash, K.color, 'color', s.wash],
    [border, K.color, 'color', s.border], [label, K.color, 'color', s.label], [ambient, K.color, 'color', s.ambient],
    [contact, K.color, 'color', s.contact], [sheen, GRADIENT_OPACITY, 'double', s.sheen],
    [pool, GRADIENT_OPACITY, 'double', s.pool], [dent, GRADIENT_OPACITY, 'double', s.dent],
    [edge, GRADIENT_OPACITY, 'double', s.edge], [face + 1, MARGIN_TOP, 'double', s.sink]];
  const snap = (v: string, p: Press): Snap => ({ ...NONE, ...look(v, p) });
  const states: [string, Cond[], Key[]][] = by.values.flatMap((v, i) => {
    const is: Cond = { prop: by.prop, is: by.values.length === 2 && by.values[0] === 'false' ? v === 'true' : i };
    const enabled: Cond = { prop: 'disabled', is: false };
    return [
      [`${v}-idle`, [enabled, { prop: 'hover', is: false }, { prop: 'pressed', is: false }, is], keys(snap(v, 'idle'))],
      [`${v}-hover`, [enabled, { prop: 'hover', is: true }, { prop: 'pressed', is: false }, is], keys(snap(v, 'hover'))],
      [`${v}-pressed`, [enabled, { prop: 'pressed', is: true }, is], keys(snap(v, 'pressed'))],
      // Disabled: the idle look without its shadow, dimmed (below); no hover or press.
      [`${v}-off`, [{ prop: 'disabled', is: true }, is], keys({ ...snap(v, 'idle'), ambient: NONE.ambient, contact: NONE.contact })],
    ];
  });
  const keycapLook: Look = { root: ctl.root, listen: ctl.ab,
    switches: { focused: (on) => [ctl.focus(on)], disabled: (on) => [[ctl.body, K.opacity, 'double', on === 'true' ? th.disabled : 1]] },
    layers: { key: states } };
  return keycapLook;
}

/** The ghost key: muted (or `rest`) label, an ink wash on hover and press. */
const ghost = (c: Ctx, p: Press, rest = c.MUTED): Partial<Snap> => ({ label: p === 'idle' ? rest : c.INK,
  wash: p === 'idle' ? NONE.wash : alpha(c.INK, p === 'hover' ? 0.06 : 0.1), sink: p === 'pressed' ? 2 : 0 });

export const controls: Controls = {
  Button: (c) => {
    const { INK, PAPER, th } = c;
    const SHADE = th.shade;
    const INSET = c.surface('inset').bg;
    const STRONG = c.button('secondary').border;
    // shadow-key, collapsing to shadow-key-pressed; the top highlight is its inset white line
    const key = (base: number) => (p: Press): Partial<Snap> => ({ base, label: PAPER, sheen: 1, edge: 0.18,
      pool: p === 'hover' ? 1 : 0, sink: p === 'pressed' ? 3 : 0,
      ambient: alpha(INK, p === 'pressed' ? 0.06 : 0.16), contact: alpha(INK, 0.3) });
    const looks: Record<string, (p: Press) => Partial<Snap>> = {
      primary: key(INK),
      danger: key(NEGATIVE),
      // shadow-contact, raised on hover; pressed: the inset surface and shadow-inset
      secondary: (p) => p === 'pressed'
        ? { base: INSET, border: STRONG, label: INK, dent: 1, sink: 3 }
        : { base: PAPER, border: STRONG, label: INK, edge: 0.85, contact: alpha(SHADE, p === 'hover' ? 0.1 : 0.07),
          ambient: p === 'hover' ? alpha(SHADE, 0.08) : NONE.ambient },
      tertiary: (p) => ghost(c, p),
    };
    return keycap(c, 'Button', 10, { prop: 'variant', values: c.spec('Button').enums.variant! }, (v, p) => looks[v]!(p));
  },
  // The active tab is the ink plate (radius-full, sheen, shadow-raised) with a light label.
  Tab: (c) => keycap(c, 'Tab', PILL, { prop: 'active', values: ['false', 'true'] }, (v, p) => v === 'true'
    ? { base: c.INK, label: c.PAPER, sheen: 1, edge: 0.14, pool: p === 'hover' ? 1 : 0, sink: p === 'pressed' ? 2 : 0,
      ambient: alpha(c.th.shade, p === 'pressed' ? 0.04 : 0.1), contact: alpha(c.th.shade, 0.1) }
    : ghost(c, p)),
  // A ghost key in a list (radius-md); the selected one sits on the inset surface.
  MenuItem: (c) => keycap(c, 'MenuItem', 10, { prop: 'selected', values: ['false', 'true'] }, (v, p) => ({
    ...ghost(c, p, c.INK), ...(v === 'true' ? { base: c.surface('inset').bg } : {}) }), true),
  // The delta chip: radius-full on the inset surface, the label in the tone's ink.
  Tag: ({ artboard, layout, token, fill, text, ink, surface, RUN_STYLES, SPACE, MUTED }) => {
    const inkOf = (tn: string) => (tn === 'neutral' ? MUTED : ink(tn));
    const root = layout('tag', artboard('Tag', ...SIZES.Tag!), { ...FILL, cornerRadiusTL: PILL, ...pad(SPACE, X) });
    token(K.padLeft, 'space');
    token(K.padRight, 'space');
    fill(root, surface('inset').bg);
    const t = text(root, 'label', RUN_STYLES.Tag!, MUTED, centered);
    return { root, switches: { tone: (tn) => [[t.color, K.color, 'color', inkOf(tn)]] } };
  },
  // A small key: light on a hairline when off, the ink key with its sheen when on; the switch knob is the slider's
  // thumb (white on a hairline), the checkbox mark a tick. The focus ring runs around the mark, not the artboard.
  Toggle: (c) => {
    const { f, control, layout, fill, stroke, veils, text, interactive, toggle, spec, RUN_STYLES, SPACE, INK, PAPER, th } = c;
    const STRONG = c.button('secondary').border;
    const ctl = control('Toggle', { layoutAlignmentType: 3, gapHorizontal: SPACE, gapHorizontalUnitsValue: 1 });
    const { color: on, width, gap } = th.focus;
    const out = gap - width / 2;
    const around = (r: number) => (r === PILL ? PILL : r + out);
    const [w, r, p, m, mr] = toggle('checkbox');
    const ring = layout('ring', ctl.body, { ...pad(out), cornerRadiusTL: around(r) }, { width: w + 2 * out, height: 16 + 2 * out });
    const halo = stroke(ring, clear(on), width).color;
    const track = layout('track', ring, { ...pad(p), cornerRadiusTL: r }, { width: w, height: 16 });
    const bg = fill(track, PAPER);
    const sheen = sheenOf(f, track, 12);
    const edge = stroke(track, STRONG, 1).color;
    const v = veils(track);
    const spacer = layout('spacer', track, { layoutWidthScaleType: 1 }, { fractionalWidth: 0 });
    const dot = layout('mark', track, { cornerRadiusTL: mr }, { width: m, height: m, opacity: 0 });
    const face = fill(dot, clear(PAPER));
    const rim = stroke(dot, clear(STRONG), 1).color;
    const shape = f.add('Shape', { name: 'tick', parentId: dot, x: m / 2, y: m / 2 });
    const path = f.add('PointsPath', { parentId: shape });
    for (const [x, y] of [[-3.5, 0], [-1, 2.5], [3.5, -2.5]] as const) f.add('StraightVertex', { parentId: path, x, y });
    const tick = f.add('SolidColor', { parentId: f.add('Stroke', { parentId: shape, thickness: 1.5, cap: 1, join: 1 }),
      colorValue: PAPER });
    text(layout('label', ctl.body, FILL), 'label', RUN_STYLES.Toggle!, INK, middle);
    const isSwitch = { prop: 'kind', is: spec('Toggle').enums.kind!.indexOf('switch') };
    const shown = (show: boolean): Key[] => [[dot, K.opacity, 'double', show ? 1 : 0]];
    return interactive(ctl, {
      ...v,
      focused: (is) => [[halo, K.color, 'color', is === 'true' ? on : clear(on)]],
      kind: (k) => {
        const [w, r, p, m, mr] = toggle(k);
        return [[ring, K.width, 'double', w + 2 * out], [ring + 1, K.radius, 'double', around(r)],
          [track, K.width, 'double', w], [track + 1, K.radius, 'double', r],
          ...([K.padLeft, K.padRight, K.padTop, K.padBottom] as const).map((key): Key => [track + 1, key, 'double', p]),
          [dot, K.width, 'double', m], [dot, K.height, 'double', m], [dot + 1, K.radius, 'double', mr],
          [face, K.color, 'color', k === 'checkbox' ? clear(PAPER) : PAPER],
          [rim, K.color, 'color', k === 'switch' ? STRONG : clear(STRONG)],
          [tick, K.color, 'color', k === 'checkbox' ? PAPER : clear(PAPER)]];
      },
      checked: (is) => [[bg, K.color, 'color', is === 'true' ? INK : PAPER], [edge, K.color, 'color', is === 'true' ? INK : STRONG],
        [sheen, GRADIENT_OPACITY, 'double', is === 'true' ? 1 : 0], [spacer, K.frac, 'double', is === 'true' ? 1 : 0]],
    }, { mark: [['knob', [isSwitch], shown(true)],
      ['checked', [{ ...isSwitch, not: true }, { prop: 'checked', is: true }], shown(true)],
      ['unchecked', [{ ...isSwitch, not: true }, { prop: 'checked', is: false }], shown(false)]] });
  },
};
