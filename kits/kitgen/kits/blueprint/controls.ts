// Blueprint: its own drawing of Button, Tab, Toggle, Tag, MenuItem (ADR-0021 p.3), after the reference
// (kits/kitgen/design/blueprint: README.md, objects/Button.md, the showcase's #c-button and the tabs of #c-chart).
// A key is ink and wire, never the accent: a 1 px `line-strong` outline the pen draws on enter, sides that run past
// the corners as extension lines under the pointer, a 45° hatch at a 5 px pitch while pressed, a dashed outline for a
// hidden edge (disabled) and a crawling one for what is selected (the active Tab, the selected MenuItem) and focused.
// A primitive not here is drawn by primitives.ts from the theme.
import { centered, clear, FILL, K, margin, middle, pad, PILL, SIZES, X, type Cond, type Controls, type Ctx, type Key,
  type Look, type Primitive, type Track } from '../../draw.ts';
import { dashed } from '../../effects.ts';
import { defs } from '../../riv.ts';

// tokens.json colors the Theme has no field for.
const LINE_STRONG = 0xc7f1f4ee; // line-strong: the outline of a key
const FAINT = 0xff6f8fb2; // ink-faint: the text and the dashes of a disabled key
/** The hatch lines are drawn at .55 of their color. */
const hatchOf = (color: number) => ((color & 0xffffff) | 0x8c000000) >>> 0;
/** px the extension lines run past a corner: the focus gap (Theme.focus.gap); the artboard ends there. */
const STUB = 4;
/** px between two hatch lines along an edge. */
const PITCH = 5;
const HIDDEN = [3, 3]; // the dashes of a hidden edge (a disabled key)
const SELECTED = [4, 4]; // the crawling outline of a selected thing
const FOCUS = [5, 3]; // the crawling focus ring
/** Frames the crawling dashes take for one period (8 px at 12 px/s, README «Сетка и инструменты»). */
const CRAWL = 40;
/** px from the Toggle's box to its focus ring: the 28 px artboard leaves room for 3 of the system's 4. */
const RING = 3;

const col = (object: number, value: number): Key => [object, K.color, 'color', value];
const shown = (object: number, on: boolean): Key => [object, K.opacity, 'double', on ? 1 : 0];
const crawl = (...dashes: number[]): Track[] => dashes.map((object) => ({ object, key: defs.DashPath.props.offset[0],
  field: 'double', frames: [[0, 0], [CRAWL, -8]] }));
const ENABLED: Cond = { prop: 'disabled', is: false };
const DISABLED: Cond = { prop: 'disabled', is: true };

/** The hatch of a pressed key, hidden until then: one stroke along a line at 45°, as thick as the longest hatch line,
 * dashed 1 px on and PITCH/√2 - 1 off, so each dash is a hatch line from top right to bottom left. Along the line
 * (u) and across it (v), a point (x, y) of the layout is at u = (x + y)/√2, v = (y - x)/√2.
 * ponytail: covers a key up to W + H ≈ 1000 px and H ≈ 200 px; a bigger one needs a longer and thicker band. */
function hatch(c: Ctx, parentId: number, color: number) {
  const { f } = c;
  const shape = f.add('Shape', { name: 'hatch', parentId, rotation: Math.PI / 4, opacity: 0 });
  const line = f.add('PointsPath', { parentId: shape });
  for (const x of [-40, 720]) f.add('StraightVertex', { parentId: line, x, y: -350 });
  const s = f.add('Stroke', { parentId: shape, thickness: 1000 });
  const paint = f.add('SolidColor', { parentId: s, colorValue: hatchOf(color) });
  dashed(f, s, [1, PITCH / Math.SQRT2 - 1]);
  return { shape, color: paint };
}

/** Extension lines on one edge of `body` (a column): a row of no height in the flow, STUB px wider than the body at
 * both ends: [stub across, stub along, gap, stub along, stub across]. The stubs along go up from the top corners and
 * down from the bottom ones. Hidden (opacity 0) until hover. */
function extensions(c: Ctx, body: number, bottom: boolean) {
  const { layout, fill, INK } = c;
  const name = bottom ? 'ext-bottom' : 'ext-top';
  const row = layout(name, body, { layoutWidthScaleType: 1, ...pad(-STUB, X, 'margin'),
    ...pad(-0.5, ['Top', 'Bottom'], 'margin') }, { height: 1, opacity: 0 });
  const across = (side: string) => fill(layout(`${name}-${side}`, row, {}, { width: STUB, height: 1 }), INK);
  const along = (side: string) => fill(layout(`${name}-${side}-v`, row, { ...pad(-0.5, X, 'margin'),
    ...(bottom ? {} : pad(0.5 - STUB, ['Top'], 'margin')) }, { width: 1, height: STUB + 0.5 }), INK);
  across('left');
  along('left');
  layout(`${name}-gap`, row, { layoutWidthScaleType: 1 });
  along('right');
  across('right');
  return row;
}

/** A key (Button, Tab, MenuItem): the control's body carries the fill, the hover veil, the outline (`outline`), the
 * dashed `rim` (`dash`), the extension rows (`ext`) around `face`; `face` clips the hatch and holds the label. The
 * focus ring is dashed. Authored colors are the default state's. */
function key(c: Ctx, name: Primitive, o: { ink: number; bg?: number; outline?: number; ext?: boolean; dash: number[];
  align: object }) {
  const { th, f, control, layout, fill, stroke, text, padX, RUN_STYLES, SPACE, INK } = c;
  const k = control(name, { flexDirectionValue: 0 });
  const ring = dashed(f, k.ring, FOCUS);
  const bg = fill(k.body, o.bg ?? clear(INK));
  const veil = fill(k.body, clear(th.veil.hover));
  const line = o.outline === undefined ? undefined : stroke(k.body, o.outline, th.border);
  const trim = line && f.add('TrimPath', { parentId: line.stroke, end: 1, modeValue: 1 });
  const rim = stroke(k.body, clear(INK), th.border);
  const rimDash = dashed(f, rim.stroke, o.dash);
  const rows = o.ext ? [extensions(c, k.body, false)] : [];
  const face = layout('face', k.body, { ...FILL, ...pad(SPACE, X) }, { clip: true });
  padX();
  const h = hatch(c, face, INK);
  const label = text(layout('label', face, FILL), 'label', RUN_STYLES[name]!, o.ink, o.align);
  if (o.ext) rows.push(extensions(c, k.body, true));
  return { k, ring, bg, veil, line, trim, rim: rim.color, rimDash, rows, hatch: h, label: label.color };
}

/** States of a selectable key's look (`prop`: active, selected): label and dashed rim; `hoverInk` lifts the label of
 * an unselected key under the pointer to ink. */
function selectable(c: Ctx, prop: string, label: number, rim: number, rest: number, hoverInk: boolean) {
  const { INK } = c;
  const on: Cond = { prop, is: true };
  const off: Cond = { prop, is: false };
  return [
    ['disabled-on', [DISABLED, on], [col(label, FAINT), col(rim, FAINT)]],
    ['disabled', [DISABLED, off], [col(label, FAINT), col(rim, clear(FAINT))]],
    [prop, [ENABLED, on], [col(label, INK), col(rim, INK)]],
    ['hover', [ENABLED, off, { prop: 'hover', is: true }], [col(label, hoverInk ? INK : rest), col(rim, clear(INK))]],
    ['rest', [ENABLED, off, { prop: 'hover', is: false }], [col(label, rest), col(rim, clear(INK))]],
  ] as [string, Cond[], Key[]][];
}

export const controls: Controls = {
  // objects/Button.md: primary is filled with ink (text on-ink), secondary outlined, ghost (`tertiary`) only text in
  // ink-muted that turns ink under the pointer, danger filled with `negative`; a disabled key is a dashed ink-faint
  // outline. The pen draws the outline on enter. Hover: extension lines (and the 7 % ink veil of secondary).
  Button: (c) => {
    const { th, button, spec, enabledOnly, MUTED } = c;
    const ink = (v: string, hover = false) => (v === 'tertiary' && !hover ? MUTED : button(v).ink);
    const b = key(c, 'Button', { ink: ink('primary'), bg: button('primary').bg, outline: button('primary').border, ext: true,
      dash: HIDDEN, align: centered });
    const line = b.line!;
    const variants = spec('Button').enums.variant!;
    const look = (v: string, hover = false): Key[] => [col(b.bg, button(v).bg), col(b.label, ink(v, hover)),
      col(line.color, button(v).border), col(b.rim, clear(FAINT)),
      col(b.hatch.color, hatchOf(button(v).ink))];
    const states = variants.flatMap((v, i): [string, Cond[], Key[]][] => {
      const is: Cond = { prop: 'variant', is: i };
      return v === 'tertiary'
        ? [[v, [is, ENABLED, { prop: 'hover', is: false }], look(v)], [`${v}-hover`, [is, ENABLED, { prop: 'hover', is: true }], look(v, true)]]
        : [[v, [is, ENABLED], look(v)]];
    });
    states.push(['disabled', [DISABLED], [col(b.bg, clear(button('primary').bg)), col(b.label, FAINT),
      col(line.color, clear(LINE_STRONG)), col(b.rim, FAINT), col(b.hatch.color, hatchOf(c.INK))]]);
    const secondary: Cond = { prop: 'variant', is: variants.indexOf('secondary') };
    const hover = (ext: boolean, veil: boolean): Key[] => [...b.rows.map((r) => shown(r, ext)),
      col(b.veil, veil ? th.veil.hover : clear(th.veil.hover))];
    return {
      root: b.k.root, listen: b.k.ab,
      switches: { focused: (on) => [b.k.focus(on)] },
      layers: {
        look: states,
        hover: [['off', [{ prop: 'hover', is: false }], hover(false, false)],
          ['secondary', [{ prop: 'hover', is: true }, ENABLED, secondary], hover(true, true)],
          ['on', [{ prop: 'hover', is: true }, ENABLED, { ...secondary, not: true }], hover(true, false)],
          ['disabled', [{ prop: 'hover', is: true }, DISABLED], hover(false, false)]],
        pressed: enabledOnly('pressed', (on) => [shown(b.hatch.shape, on === 'true')]),
      },
      enter: [[[], [{ object: b.trim!, key: defs.TrimPath.props.end[0], field: 'double', frames: [[0, 0], [th.motion.enter, 1]] }]]],
      loop: crawl(b.ring),
    } satisfies Look;
  },
  // A tab is a ghost key (objects/Button.md «Вкладки»): ink-muted text, ink when active or under the pointer; the active
  // one is framed by crawling dashes.
  Tab: (c) => {
    const { enabledOnly, MUTED } = c;
    const t = key(c, 'Tab', { ink: MUTED, ext: true, dash: SELECTED, align: centered });
    return {
      root: t.k.root, listen: t.k.ab,
      switches: { focused: (on) => [t.k.focus(on)] },
      layers: {
        look: selectable(c, 'active', t.label, t.rim, MUTED, true),
        hover: enabledOnly('hover', (on) => t.rows.map((r) => shown(r, on === 'true'))),
        pressed: enabledOnly('pressed', (on) => [shown(t.hatch.shape, on === 'true')]),
      },
      loop: crawl(t.ring, t.rimDash),
    };
  },
  // A row of a menu: no extension lines (the rows touch), the 7 % ink veil under the pointer, the hatch when pressed,
  // crawling dashes round the selected one.
  MenuItem: (c) => {
    const { th, enabledOnly, INK } = c;
    const m = key(c, 'MenuItem', { ink: INK, dash: SELECTED, align: middle });
    return {
      root: m.k.root, listen: m.k.ab,
      switches: { focused: (on) => [m.k.focus(on)] },
      layers: {
        look: selectable(c, 'selected', m.label, m.rim, INK, false),
        hover: enabledOnly('hover', (on) => [col(m.veil, on === 'true' ? th.veil.hover : clear(th.veil.hover))]),
        pressed: enabledOnly('pressed', (on) => [shown(m.hatch.shape, on === 'true')]),
      },
      loop: crawl(m.ring, m.rimDash),
    };
  },
  // The box is drawn like a key: a line-strong outline, ink under the pointer and when checked, the ink mark (the switch
  // knob ink-muted until checked), the 16 % ink of a pressed key, a dashed ink-faint outline when disabled. The focus
  // ring goes round the box, not round the artboard. Kinds and the mark's place as in the shared Toggle.
  Toggle: (c) => {
    const { th, f, control, layout, fill, stroke, text, toggle, spec, enabledOnly, RUN_STYLES, SPACE, INK, MUTED } = c;
    const k = control('Toggle', { layoutAlignmentType: 3, gapHorizontal: SPACE, gapHorizontalUnitsValue: 1 });
    const well = layout('well', k.body, { layoutWidthScaleType: 2, layoutHeightScaleType: 2, ...pad(RING), ...margin(-RING) });
    const ring = stroke(well, clear(th.focus.color), th.focus.width);
    const ringDash = dashed(f, ring.stroke, FOCUS);
    const [w, r, p, m, mr] = toggle('checkbox');
    const track = layout('track', well, { ...pad(p), cornerRadiusTL: r }, { width: w, height: 16 });
    const press = fill(track, clear(th.veil.pressed));
    const line = stroke(track, LINE_STRONG, th.border);
    const rim = stroke(track, clear(FAINT), th.border);
    dashed(f, rim.stroke, HIDDEN);
    const spacer = layout('spacer', track, { layoutWidthScaleType: 1 }, { fractionalWidth: 0 });
    const dot = layout('mark', track, { cornerRadiusTL: mr }, { width: m, height: m, opacity: 0 });
    const mark = fill(dot, MUTED);
    const label = text(layout('label', k.body, FILL), 'label', RUN_STYLES.Toggle!, INK, middle).color;
    const isSwitch: Cond = { prop: 'kind', is: spec('Toggle').enums.kind!.indexOf('switch') };
    const look = (edge: number, dash: number, knob: number, text: number): Key[] => [col(line.color, edge),
      col(rim.color, dash), col(mark, knob), col(label, text)];
    return {
      root: k.root, listen: k.ab,
      switches: {
        focused: (on) => [col(ring.color, on === 'true' ? th.focus.color : clear(th.focus.color))],
        kind: (kd) => {
          const [w, r, p, m, mr] = toggle(kd);
          return [[track, K.width, 'double', w], [track + 1, K.radius, 'double', r],
            ...([K.padLeft, K.padRight, K.padTop, K.padBottom] as const).map((key): Key => [track + 1, key, 'double', p]),
            [dot, K.width, 'double', m], [dot, K.height, 'double', m], [dot + 1, K.radius, 'double', mr],
            [well + 1, K.radius, 'double', kd === 'radio' ? PILL : 0]];
        },
        checked: (on) => [[spacer, K.frac, 'double', on === 'true' ? 1 : 0]],
      },
      layers: {
        mark: [['knob', [isSwitch], [shown(dot, true)]],
          ['checked', [{ ...isSwitch, not: true }, { prop: 'checked', is: true }], [shown(dot, true)]],
          ['unchecked', [{ ...isSwitch, not: true }, { prop: 'checked', is: false }], [shown(dot, false)]]],
        look: [['disabled', [DISABLED], look(clear(LINE_STRONG), FAINT, FAINT, FAINT)],
          ['checked', [ENABLED, { prop: 'checked', is: true }], look(INK, clear(FAINT), INK, INK)],
          ['hover', [ENABLED, { prop: 'checked', is: false }, { prop: 'hover', is: true }], look(INK, clear(FAINT), MUTED, INK)],
          ['rest', [ENABLED, { prop: 'checked', is: false }, { prop: 'hover', is: false }], look(LINE_STRONG, clear(FAINT), MUTED, INK)]],
        pressed: enabledOnly('pressed', (on) => [col(press, on === 'true' ? th.veil.pressed : clear(th.veil.pressed))]),
      },
      loop: crawl(ringDash),
    };
  },
  // A label on the sheet: a 1 px outline inside the rect, no fill when neutral (line, ink-muted text), the tone's
  // mark for the outline and the text over its dark tint otherwise.
  Tag: ({ th, artboard, layout, token, fill, stroke, text, tone, mark, RUN_STYLES, SPACE, LINE, MUTED }) => {
    const ab = artboard('Tag', ...SIZES.Tag!);
    const root = layout('tag', ab, { ...FILL, ...margin(0.5), cornerRadiusTL: th.tokens.radius, ...pad(SPACE, X) });
    token(K.radius, 'radius');
    token(K.padLeft, 'space');
    token(K.padRight, 'space');
    const bg = fill(root, clear(tone('neutral').tint));
    const edge = stroke(root, LINE, th.border);
    const t = text(root, 'label', RUN_STYLES.Tag!, MUTED, centered);
    return { root, switches: { tone: (tn) => tn === 'neutral'
      ? [col(bg, clear(tone(tn).tint)), col(edge.color, LINE), col(t.color, MUTED)]
      : [col(bg, tone(tn).tint), col(edge.color, mark(tn)), col(t.color, mark(tn))] } };
  },
};
