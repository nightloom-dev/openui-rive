// What every primitive's drawing is built from (ADR-0021 p.3): the Theme, the building blocks over one RivFile
// (artboard, layout, fill, stroke, text, interactive, veils) and the types of a primitive's look. The shared drawing
// of each primitive is in primitives.ts; a kit replaces any of them in kits/kitgen/kits/<kit>/.
import type { BACKDROPS, Contract } from '../kit-lint.ts';
import { iconTable } from './icons.ts';
import type { TextStyle } from './metrics.ts';
import { defs, path, type RivFile } from './riv.ts';

/** The look and motion of a kit. Colors are 0xAARRGGBB; frames are 1/60 s. */
export type Theme = {
  /** The kit's own drawing of primitives (`kits/kitgen/kits/<kit>/`); a primitive it does not draw is drawn by
   *  primitives.ts from this theme. */
  draw?: Overrides;
  /** The kit's own text font (ADR-0016): `file` under `kits/kitgen/fonts/`, `name` like `JetBrainsMono-Regular`. Absent:
   *  the shared Noto Sans. `build.ts` reads the file and passes its bytes to `themeKit`. */
  font?: { file: string; name: string };
  /** Monospace font of style `code` (ADR-0016), same shape as `font`; `themeKit` gets its bytes as `mono`. It is a
   *  second FontAsset of the .riv and the source of `code` in metrics.json; the Text artboard draws `code` in it. */
  mono?: { file: string; name: string };
  /** Colors of the chart series (ADR-0019): written as `chart1…chartN` colors of `Tokens`. Absent: none, the host
   *  draws its own palette. */
  chart?: number[];
  /** The page under the canvas (ADR-0021 п.4): `Tokens.bg` its color, `Tokens.backdrop` its pattern (enum `Backdrop`),
   *  `Tokens.backdropInk` the color of the pattern. Absent: not written, the host takes them from the base kit. */
  bg?: number;
  backdrop?: (typeof BACKDROPS)[number];
  backdropInk?: number;
  /** Style of the Chart plot (ADR-0021 п.4, `KitTokens.chartArea`/`chartGrid`): written as string fields of `Tokens`. Absent:
   *  none, the host draws the plain look of ADR-0019. */
  chartArea?: 'gradient' | 'hatch';
  chartGrid?: 'dashed' | 'dotted';
  /** Width of the Chart line and its phosphor glow, CSS px (`KitTokens.chartLine`/`chartGlow`): number fields of `Tokens`. */
  chartLine?: number;
  chartGlow?: number;
  /** The Slider the host bends while it is dragged (KIT.md `Slider.bent`, `KitTokens.slider`): written as the Tokens
   *  fields `slider<Key>` (colors and CSS px). Absent: not written, the host does not bend the kit's Slider. */
  slider?: { track: number; fill: number; tick: number; knob: number; ink: number; line: number; knobW: number; knobH: number };
  /** Text.style sizes; the Tag and Fallback runs use `caption`, Number `h1`, the controls `label`. */
  type: Record<string, TextStyle>;
  /** Default values of the global `Tokens` view model. */
  tokens: Record<string, number>;
  ink: number; paper: number; line: number; muted: number;
  /** Color of the neutral Scrim (at 40 %); toned Scrims use the tone's mark. */
  shade: number;
  /** `mark` draws dots, bars and toned text, `tint` fills tags. */
  tones: Record<string, { mark: number; tint: number }>;
  /** Surface per variant: fill and outline width. */
  surfaces: Record<string, { bg: number; border: number }>;
  buttons: Record<string, { bg: number; border: number; ink: number }>;
  /** Drawn over a control's fill on hover and on press. */
  veil: { hover: number; pressed: number };
  /** The focus ring along the inside of the artboard edge: color, stroke width, and `gap` px from the artboard edge
   * to the control's body (the ring lies in it). */
  focus: { color: number; width: number; gap: number };
  /** Outline width of Button, Input, Select and Fallback. */
  border: number;
  /** Body opacity of a disabled control. */
  disabled: number;
  /** Corner radius of Button; Tokens.radius when not set (PILL: pill buttons). */
  buttonRadius?: number;
  /** Corner radius of the end a Bar grows to. */
  barRadius: number;
  /** Toggle per kind: track width, track radius, track padding, mark size, mark radius. */
  toggles: Record<string, [number, number, number, number, number]>;
  /** Surface outlines draw themselves (a trim path from 0 to 1) while Surface enters. */
  drawOutline?: boolean;
  /** Ghost bars pulse from the first color to the second and back. */
  ghost: [number, number];
  motion: {
    /** Keyframe interpolation: 0 hold (steps), 1 linear, 2 cubic through `ease` (x1, y1, x2, y2). */
    interpolation: 0 | 1 | 2;
    ease: [number, number, number, number];
    /** Enter: length in frames, the opacity curve and Bar's growth (0..1) as [frame, value] keys. */
    enter: number; fade: [number, number][]; grow: [number, number][];
    /** Exit: length in frames and the opacity curve. */
    exit: number; fadeOut: [number, number][];
    /** ms a switch layer (hover, pressed, a prop) blends over. */
    switchMs: number;
    /** Ghost pulse period, frames. */
    pulse: number;
    /** s Number counts to a new value. */
    countUp: number;
  };
};

/** The KIT.md artboards a kit draws, in file order. */
export const PRIMITIVES = ['Surface', 'Text', 'Divider', 'Tag', 'Progress', 'Bar', 'Dot', 'Segment', 'Scrim',
  'Fallback', 'Button', 'Input', 'Toggle', 'Slider', 'Select', 'MenuItem', 'Tab', 'Number', 'Arc', 'Ghost', 'Image',
  'Icon'] as const;
export type Primitive = (typeof PRIMITIVES)[number];
/** Draws one primitive: makes its artboard (`c.artboard`) and what is in it, returns what its SM drives. */
export type Draw = (c: Ctx) => Look;
export type Overrides = Partial<Record<Primitive, Draw>>;
// The families of ADR-0021: a kit keeps each in a file of its own (kits/kitgen/kits/<kit>/), so they are worked on in
// parallel.
export type Materials = Pick<Overrides, 'Surface' | 'Text' | 'Divider' | 'Scrim' | 'Ghost' | 'Fallback'>;
export type Controls = Pick<Overrides, 'Button' | 'Tab' | 'Toggle' | 'Tag' | 'MenuItem'>;
export type Values = Pick<Overrides, 'Slider' | 'Progress' | 'Bar' | 'Arc' | 'Segment' | 'Dot'>;
export type Fields = Pick<Overrides, 'Number' | 'Input' | 'Select' | 'Image' | 'Icon'>;

/** The same color, fully transparent: what a state fades from, so a transition mixes only the alpha. */
export const clear = (c: number) => (c & 0xffffff) >>> 0;
export const PILL = 9999; // corner radius; the runtime clamps it to half the shorter side

/** Values a fresh view model instance shows before the host sets any (enum props default to their first value). */
export const DEFAULTS: Record<string, Record<string, string | number>> = {
  Text: { text: 'Text', style: 'body' }, Tag: { label: 'Tag' }, Progress: { value: 0.5 }, Bar: { value: 1 },
  Fallback: { text: 'Unknown' }, Button: { label: 'Button' }, Input: { placeholder: 'Placeholder' },
  Toggle: { label: 'Toggle' }, Slider: { label: 'Slider', value: 0.5 }, Select: { label: 'Select' },
  MenuItem: { label: 'Menu item' }, Tab: { label: 'Tab' }, Arc: { end: 0.75, thickness: 0.35 },
  Icon: { name: iconTable().neutral, size: 20 },
};
/** Default artboard sizes (preview only: the host sets the rect, KIT.md). */
export const SIZES: Record<string, [number, number]> = {
  Surface: [240, 160], Text: [240, 24], Divider: [240, 1], Tag: [56, 24], Progress: [240, 6], Bar: [24, 120],
  Dot: [10, 10], Segment: [120, 2], Scrim: [240, 160], Fallback: [240, 40], Button: [120, 40], Input: [240, 40],
  Toggle: [160, 28], Slider: [240, 48], Select: [200, 40], MenuItem: [200, 36], Tab: [96, 40], Number: [120, 40],
  Arc: [88, 88], Ghost: [240, 24], Image: [240, 160], Icon: [24, 24],
};

export const K = {
  color: defs.SolidColor.props.colorValue[0], thickness: defs.Stroke.props.thickness[0],
  opacity: defs.LayoutComponent.props.opacity[0], width: defs.LayoutComponent.props.width[0],
  height: defs.LayoutComponent.props.height[0], text: defs.TextValueRun.props.text[0],
  fontSize: defs.TextStylePaint.props.fontSize[0], lineHeight: defs.TextStylePaint.props.lineHeight[0],
  radius: defs.LayoutComponentStyle.props.cornerRadiusTL[0], padLeft: defs.LayoutComponentStyle.props.paddingLeft[0],
  padRight: defs.LayoutComponentStyle.props.paddingRight[0], padTop: defs.LayoutComponentStyle.props.paddingTop[0],
  padBottom: defs.LayoutComponentStyle.props.paddingBottom[0], trigger: defs.BindablePropertyTrigger.props.propertyValue[0],
  bool: defs.BindablePropertyBoolean.props.propertyValue[0], enum: defs.BindablePropertyEnum.props.propertyValue[0],
  string: defs.BindablePropertyString.props.propertyValue[0], frac: defs.LayoutComponent.props.fractionalWidth[0],
  align: defs.LayoutComponentStyle.props.layoutAlignmentType[0], vAlign: defs.Text.props.verticalAlignValue[0],
  wrap: defs.Text.props.wrapValue[0], overflow: defs.Text.props.overflowValue[0],
  display: defs.LayoutComponentStyle.props.displayValue[0],
  maxWidthUnits: defs.LayoutComponentStyle.props.maxWidthUnitsValue[0],
} as const;
// Layout enums (layout_enums.hpp): scale type 1 fill, 2 hug; units 2 percent; alignment 3 center left, 5 center right,
// 6 bottom left.
export const FILL = { layoutWidthScaleType: 1, layoutHeightScaleType: 1 } as const;
export const X = ['Left', 'Right'];
// Authored width of a hugging text: Text::measure wraps at min(this, the width the layout offers), and without a
// layout participant of its own the text reads this, not the layout's width (rive-runtime text.cpp).
export const UNBOUNDED = 1e6;
export const centered = { alignValue: 2, verticalAlignValue: 2 };
export const middle = { verticalAlignValue: 2 };
/** Padding (or `margin`) of `n` px on `sides`, with its units: without them the runtime ignores it. */
export const pad = (n: number, sides = ['Left', 'Right', 'Top', 'Bottom'], what = 'padding') =>
  Object.fromEntries(sides.flatMap((side) => [[`${what}${side}`, n], [`${what}${side}UnitsValue`, 1]]));
export const margin = (n: number) => pad(n, undefined, 'margin');

/** [object, property key, field, value] set by one state of a switch layer. */
export type Key = [number, number, Field, number];
export type Field = 'double' | 'color' | 'uint';
export type Track = { object: number; key: number; field: Field; frames: [number, number][] };
/** A VM prop compared with `is` (enum: value index; trigger: 'fired'), or with `not`, its opposite. */
export type Cond = { prop: string; is: number | boolean | string; not?: boolean };
/** What the SM drives on one artboard: `root` fades on enter/exit, `switches` map an enum or boolean prop's value to
 * keys, `layers` are switch layers with their own [state name, conditions, keys], `enter` replaces the plain fade-in
 * with variants picked by conditions (Bar grows along its axis). Pointer listeners on `listen` write hover and
 * pressed to the VM (KIT.md interactive artboards). `loop` tracks play for ever in a layer of their own. `patched`
 * tracks play with the `patched` flash. An enter variant or `patched` lasts until its last key. `pulse` tracks play
 * when the VM trigger `pulse` fires (Surface, pulse.ts). */
export type Look = { root: number; switches?: Record<string, (value: string) => Key[]>;
  layers?: Record<string, [string, Cond[], Key[]][]>; enter?: [Cond[], Track[]][]; listen?: number; loop?: Track[];
  patched?: Track[]; pulse?: Track[] };
/** A primitive's view model: its id, its props' ids and types. */
export type Vm = { id: number; P: Record<string, number>; types: Record<string, string> };
/** Ids themeKit wrote before the artboards: font assets, the global `Tokens` and its props, the converters. */
export type Ids = { font: number; mono: number; icons: number; tokens: number; T: Record<string, number>;
  percent: number; clamped: number; flipped: number; holeSize: number; countUp: number };

/** Text runs of primitives other than Text, for Kit.measure(primitive). */
export const runStyles = (th: Theme): Record<string, TextStyle> => ({ Tag: th.type.caption!,
  Fallback: th.type.caption!, Number: th.type.h1!,
  ...Object.fromEntries(['Button', 'Input', 'Toggle', 'Slider', 'Select', 'MenuItem', 'Tab'].map((n) => [n, th.type.label!])) });

export function fail(msg: string): never {
  throw new Error(msg);
}

/** The building blocks over `f` in the theme's colors. A layout's style is the object right after it; a bind binds
 * the object before it. `artboard` starts the next primitive: the binds after it read that primitive's view model. */
export function context(th: Theme, f: RivFile, ids: Ids, vms: Map<string, Vm>, kit: Contract) {
  const tone = (t: string) => th.tones[t] ?? fail(`no colors for tone ${t}`);
  const mark = (t: string) => tone(t).mark;
  const ink = (t: string) => (t === 'neutral' ? th.ink : mark(t));
  const line = (t: string) => (t === 'neutral' ? th.line : mark(t));
  const scrim = (t: string) => (((t === 'neutral' ? th.shade : mark(t)) & 0xffffff) | 0x66000000) >>> 0;
  const surface = (v: string) => th.surfaces[v] ?? fail(`no look for Surface variant ${v}`);
  const button = (v: string) => th.buttons[v] ?? fail(`no look for Button variant ${v}`);
  const toggle = (k: string) => th.toggles[k] ?? fail(`no look for Toggle kind ${k}`);
  const spec = (name: string) => kit[name] ?? fail(`KIT.md has no ${name}`);

  let current = '';
  let ab = -1;
  let vm: Vm = { id: -1, P: {}, types: {} };
  const artboard = (name: string, width: number, height: number, style = {}, props = {}) => {
    current = name;
    vm = vms.get(name) ?? fail(`no view model for ${name}`);
    ab = f.add('Artboard', { name, width, height, styleId: 1, viewModelId: vm.id, ...props });
    f.add('LayoutComponentStyle', { parentId: ab, ...style });
    return ab;
  };
  const layout = (name: string, parentId: number, style = {}, props = {}) => {
    const id = f.add('LayoutComponent', { name, parentId, styleId: f.peek('slot') + 1, ...props });
    f.add('LayoutComponentStyle', { parentId: id, ...style });
    return id;
  };
  const token = (key: number, name: string) => f.add('DataBindContext', { propertyKey: key, sourcePathIds: path(ids.tokens, ids.T[name]!) });
  /** Binds the object before it to the view model prop `prop`, through `converterId` when given. */
  const bindVm = (key: number, prop: string, converterId?: number) =>
    f.add('DataBindContext', { propertyKey: key, converterId, sourcePathIds: path(vm.id, vm.P[prop]!) });
  const fill = (parentId: number, colorValue: number) =>
    f.add('SolidColor', { parentId: f.add('Fill', { parentId }), colorValue });
  const stroke = (parentId: number, colorValue: number, thickness: number) => {
    const id = f.add('Stroke', { parentId, thickness });
    return { stroke: id, color: f.add('SolidColor', { parentId: id, colorValue }) };
  };
  /** A run of `box` in its own style: bound to the VM string `prop`, or the fixed `value`. */
  const run = (box: number, style: TextStyle, colorValue: number, prop?: string, value = DEFAULTS[current]?.[prop ?? ''], font = ids.font) => {
    const paint = f.add('TextStylePaint', { parentId: box, fontSize: style.size, lineHeight: style.lineHeight,
      fontAssetId: font });
    const color = fill(paint, colorValue);
    f.add('TextValueRun', { parentId: box, styleId: paint, text: String(value ?? '') });
    if (prop) bindVm(K.text, prop);
    return { paint, color };
  };
  /** A text run bound to the VM string `prop`, in a text box that fills `parentId`. */
  const text = (parentId: number, prop: string, style: TextStyle, colorValue: number, props = {}, reveal = false, font = ids.font) => {
    const box = f.add('Text', { name: prop, parentId, ...props });
    if (reveal) bindVm(K.opacity, 'reveal'); // a bind belongs to the object before it
    return { box, ...run(box, style, colorValue, prop, undefined, font) };
  };
  /** An empty Shape named `name` at (`x`, `y`) in the layout `parentId`: a point the host reads from the instance
   *  (KIT.md `Slider.bent`: `bendFrom`, `bendTo`, `bendThumb`, `bendTicks`). */
  const marker = (name: string, parentId: number, x: number, y: number) => f.add('Shape', { name, parentId, x, y });
  /** Left and right padding of the last layout = Tokens.space. */
  const padX = () => {
    token(K.padLeft, 'space');
    token(K.padRight, 'space');
  };
  /** A filled layout that takes the whole artboard, colored by `tone`. */
  const toned = (name: string, color: (t: string) => number, radius = 0): Look => {
    const ab = artboard(name, ...SIZES[name]!);
    const root = layout(name.toLowerCase(), ab, { ...FILL, cornerRadiusTL: radius });
    const c = fill(root, color('neutral'));
    return { root, switches: { tone: (t) => [[c, K.color, 'color', color(t)]] } };
  };
  /** An interactive artboard: `root` fades on enter/exit, takes the pointer and draws the focus ring inside the
   * artboard edge (root is inset by half the ring's width, the stroke is centered on its edge); `body`, focus.gap px
   * in from the artboard edge, dims when disabled; `ring` is the ring's Stroke. Corners: `radius`, or Tokens.radius when
   * not set. */
  const control = (name: string, style = {}, radius?: number) => {
    const ab = artboard(name, ...SIZES[name]!);
    const corners = () => (radius === undefined ? token(K.radius, 'radius') : undefined);
    const { color: on, width, gap } = th.focus;
    const root = layout(name.toLowerCase(), ab, { ...FILL, ...margin(width / 2), ...pad(gap - width / 2),
      cornerRadiusTL: radius ?? th.tokens.radius });
    corners();
    const ring = stroke(root, clear(on), width);
    const body = layout('body', root, { ...FILL, cornerRadiusTL: radius ?? th.tokens.radius, ...style });
    corners();
    const focus = (v: string): Key => [ring.color, K.color, 'color', v === 'true' ? on : clear(on)];
    return { root, body, focus, ab, ring: ring.stroke };
  };
  /** Hover and press tint `target` with veils drawn over its fill. */
  const veils = (target: number) => {
    const { veil } = th;
    const hover = fill(target, clear(veil.hover));
    const pressed = fill(target, clear(veil.pressed));
    return {
      hover: (on: string): Key[] => [[hover, K.color, 'color', on === 'true' ? veil.hover : clear(veil.hover)]],
      pressed: (on: string): Key[] => [[pressed, K.color, 'color', on === 'true' ? veil.pressed : clear(veil.pressed)]],
    };
  };
  /** States of a hover or pressed layer: the look of `prop` shows only while the control is enabled (the host sends
   * no pointer to a disabled control either; this also drops the look of a control that turns disabled). */
  const enabledOnly = (prop: string, keys: (on: string) => Key[]): [string, Cond[], Key[]][] => [
    ['false', [{ prop, is: false }], keys('false')],
    ['true', [{ prop, is: true }, { prop: 'disabled', is: false }], keys('true')],
    ['disabled', [{ prop, is: true }, { prop: 'disabled', is: true }], keys('false')],
  ];
  const interactive = ({ root, body, focus, ab }: Pick<ReturnType<typeof control>, 'root' | 'body' | 'focus' | 'ab'>,
    { hover, pressed, ...switches }: ReturnType<typeof veils> & Look['switches'], layers?: Look['layers']): Look => ({
    root, listen: ab,
    switches: { focused: (on) => [focus(on)],
      disabled: (on) => [[body, K.opacity, 'double', on === 'true' ? th.disabled : 1]], ...switches },
    layers: { hover: enabledOnly('hover', hover), pressed: enabledOnly('pressed', pressed), ...layers },
  });

  return {
    th, f, ids, RUN_STYLES: runStyles(th), SPACE: th.tokens.space!,
    INK: th.ink, PAPER: th.paper, LINE: th.line, MUTED: th.muted, ACCENT: mark('accent'),
    tone, mark, ink, line, scrim, surface, button, toggle, spec,
    artboard, layout, token, bindVm, fill, stroke, run, text, marker, padX, toned, control, veils, enabledOnly, interactive,
    /** The primitive `artboard` started last, its artboard and view model. */
    get current() { return current; }, get ab() { return ab; }, get vm() { return vm; },
  };
}
export type Ctx = ReturnType<typeof context>;
