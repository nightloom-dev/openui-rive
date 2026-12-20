// The 21 KIT.md primitives on Rive Layouts, drawn in a Theme: the Editorial kit (kits/editorial.riv, EDITORIAL
// below) and themes 2–4 (themes.ts) are this code with other parameters. View models, their props and enum values
// are read from the KIT.md table (parseKitMd), so names cannot drift from the contract.
import { readFileSync } from 'node:fs';
import { parseKitMd, STREAM_PHASES, TOKEN_FIELDS } from '../kit-lint.ts';
import type { KitOutput } from './button.ts';
import { iconTable, ICON_FONT } from './icons.ts';
import { checkCoverage, fontMetrics, withMono, type TextStyle } from './metrics.ts';
import { defs, manifest, path, RivFile } from './riv.ts';

/** The look and motion of a kit. Colors are 0xAARRGGBB; frames are 1/60 s. */
export type Theme = {
  /** The kit's own text font (ADR-0016): `file` under `kits/kitgen/fonts/`, `name` like `JetBrainsMono-Regular`. Absent:
   *  the shared Noto Sans. `build.ts` reads the file and passes its bytes to `themeKit`. */
  font?: { file: string; name: string };
  /** Monospace font of style `code` (ADR-0016), same shape as `font`; `themeKit` gets its bytes as `mono`. It is a
   *  second FontAsset of the .riv and the source of `code` in metrics.json; the Text artboard draws `code` in it. */
  mono?: { file: string; name: string };
  /** Colors of the chart series (ADR-0019): written as `chart1…chartN` colors of `Tokens`. Absent: none, the host
   *  draws its own palette. */
  chart?: number[];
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
  /** A stripe this wide, in the tone's mark, along the left edge of Surface. */
  edge?: number;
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

export const TEXT_STYLES: Record<string, TextStyle> = {
  h1: { size: 32, lineHeight: 40 }, h2: { size: 24, lineHeight: 32 }, h3: { size: 20, lineHeight: 28 },
  body: { size: 16, lineHeight: 24 }, caption: { size: 12, lineHeight: 16 }, label: { size: 14, lineHeight: 20 },
  code: { size: 14, lineHeight: 20 },
};
/** The same color, fully transparent: what a state fades from, so a transition mixes only the alpha. */
export const clear = (c: number) => (c & 0xffffff) >>> 0;
export const PILL = 9999; // corner radius; the runtime clamps it to half the shorter side

// Warm neutral greys and one accent.
const INK = 0xff1d1c1a;
const PAPER = 0xffffffff;
const LINE = 0xffe3e1dc;
const TONES: Record<string, { mark: number; tint: number }> = {
  neutral: { mark: 0xff8a867e, tint: 0xffeeece8 },
  accent: { mark: 0xff2a5bd7, tint: 0xffe6ecfb },
  positive: { mark: 0xff1e8a4f, tint: 0xffe2f2e8 },
  negative: { mark: 0xffc8392e, tint: 0xfffbe7e5 },
  warning: { mark: 0xffb7791f, tint: 0xfff9efdb },
};
const ACCENT = TONES.accent!.mark;
export const EDITORIAL: Theme = {
  type: TEXT_STYLES,
  tokens: { space: 8, radius: 6, textScale: 1, springStiffness: 170, springDamping: 26, enterStagger: 30 },
  ink: INK, paper: PAPER, line: LINE, muted: 0xff6f6c66, shade: INK, tones: TONES,
  surfaces: { card: { bg: PAPER, border: 1 }, panel: { bg: 0xfff7f6f3, border: 0 }, inset: { bg: 0xffefede9, border: 0 },
    modal: { bg: PAPER, border: 1 }, header: { bg: 0xfffaf9f7, border: 0 }, clear: { bg: 0x00ffffff, border: 0 } },
  buttons: { primary: { bg: ACCENT, border: clear(ACCENT), ink: PAPER }, secondary: { bg: PAPER, border: LINE, ink: INK },
    tertiary: { bg: clear(PAPER), border: clear(PAPER), ink: ACCENT },
    danger: { bg: TONES.negative!.mark, border: clear(PAPER), ink: PAPER } },
  veil: { hover: 0x0f000000, pressed: 0x1f000000 },
  focus: { color: ACCENT, width: 2, gap: 3 },
  border: 1, disabled: 0.4, barRadius: 2,
  toggles: { checkbox: [16, 3, 4, 8, 1.5], radio: [16, PILL, 5, 6, PILL], switch: [28, PILL, 2, 12, PILL] },
  ghost: [0xffe3e1dc, 0xfff2f0ec],
  motion: { interpolation: 2, ease: [0.2, 0, 0, 1], enter: 24, fade: [[0, 0], [18, 1]], grow: [[0, 0], [24, 1]],
    exit: 12, fadeOut: [[0, 1], [12, 0]], switchMs: 150, pulse: 90, countUp: 0.6 },
};

/** Values a fresh view model instance shows before the host sets any (enum props default to their first value). */
const DEFAULTS: Record<string, Record<string, string | number>> = {
  Text: { text: 'Text', style: 'body' }, Tag: { label: 'Tag' }, Progress: { value: 0.5 }, Bar: { value: 1 },
  Fallback: { text: 'Unknown' }, Button: { label: 'Button' }, Input: { placeholder: 'Placeholder' },
  Toggle: { label: 'Toggle' }, Slider: { label: 'Slider', value: 0.5 }, Select: { label: 'Select' },
  MenuItem: { label: 'Menu item' }, Tab: { label: 'Tab' }, Arc: { end: 0.75, thickness: 0.35 },
  Icon: { name: iconTable().neutral, size: 20 },
};
// Stroke width of the Arc band: it reaches from the hole to past the circle, where the clip cuts it.
// ponytail: a ring thicker than BAND px (a pie over 512 px across) misses its outer edge; a wider band leaves
// pinholes near the center of a pie (SwiftShader, 384 px and up), so a bigger Arc needs another construction.
const BAND = 256;

const K = {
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
const CORNERS = ['cornerRadiusTL', 'cornerRadiusTR', 'cornerRadiusBR', 'cornerRadiusBL'] as const;
// Layout enums (layout_enums.hpp): scale type 1 fill, 2 hug; units 2 percent; alignment 3 center left, 5 center right,
// 6 bottom left.
const FILL = { layoutWidthScaleType: 1, layoutHeightScaleType: 1 } as const;
const X = ['Left', 'Right'];
// Authored width of a hugging text: Text::measure wraps at min(this, the width the layout offers), and without a
// layout participant of its own the text reads this, not the layout's width (rive-runtime text.cpp).
const UNBOUNDED = 1e6;
const FPS = 60;
/** Artboards with `reveal` (0..1, the host's reveal progress): text and cards. */
const REVEALS = ['Text', 'Surface'];
/** Length of the `patched` flash in frames, and the opacity it dips to. */
const FLASH = 14;
const FLASH_DIP = 0.55;

/** [object, property key, field, value] set by one state of a switch layer. */
type Key = [number, number, Field, number];
type Field = 'double' | 'color' | 'uint';
type Track = { object: number; key: number; field: Field; frames: [number, number][] };
/** A VM prop compared with `is` (enum: value index; trigger: 'fired'), or with `not`, its opposite. */
type Cond = { prop: string; is: number | boolean | string; not?: boolean };
/** What the SM drives on one artboard: `root` fades on enter/exit, `switches` map an enum or boolean prop's value to
 * keys, `layers` are switch layers with their own [state name, conditions, keys], `enter` replaces the plain fade-in
 * with variants picked by conditions (Bar grows along its axis). Pointer listeners on `listen` write hover and
 * pressed to the VM (KIT.md interactive artboards). `loop` tracks play for ever in a layer of their own. */
type Look = { root: number; switches?: Record<string, (value: string) => Key[]>;
  layers?: Record<string, [string, Cond[], Key[]][]>; enter?: [Cond[], Track[]][]; listen?: number; loop?: Track[] };

export const editorialKit = (font: Uint8Array): KitOutput => themeKit(EDITORIAL, font);

export function themeKit(th: Theme, font: Uint8Array, mono?: Uint8Array): KitOutput {
  /** Text runs of primitives other than Text, for Kit.measure(primitive). */
  const RUN_STYLES: Record<string, TextStyle> = { Tag: th.type.caption!, Fallback: th.type.caption!, Number: th.type.h1!,
    ...Object.fromEntries(['Button', 'Input', 'Toggle', 'Slider', 'Select', 'MenuItem', 'Tab'].map((n) => [n, th.type.label!])) };
  const SPACE = th.tokens.space!;
  const tone = (t: string) => th.tones[t] ?? fail(`no colors for tone ${t}`);
  const mark = (t: string) => tone(t).mark;
  const ink = (t: string) => (t === 'neutral' ? th.ink : mark(t));
  const line = (t: string) => (t === 'neutral' ? th.line : mark(t));
  const scrim = (t: string) => (((t === 'neutral' ? th.shade : mark(t)) & 0xffffff) | 0x66000000) >>> 0;
  const surface = (v: string) => th.surfaces[v] ?? fail(`no look for Surface variant ${v}`);
  const button = (v: string) => th.buttons[v] ?? fail(`no look for Button variant ${v}`);
  const toggle = (k: string) => th.toggles[k] ?? fail(`no look for Toggle kind ${k}`);
  const { ink: INK, paper: PAPER, line: LINE, muted: MUTED } = th;
  const ACCENT = mark('accent');
  const [x1, y1, x2, y2] = th.motion.ease;

  const kitMd = readFileSync(new URL('../KIT.md', import.meta.url), 'utf8');
  const kit = { ...parseKitMd(kitMd), ...parseKitMd(kitMd, 'Optional artboards') };
  const f = new RivFile();
  f.add('Backboard');
  const fontName = th.font?.name ?? 'NotoSans-Regular';
  const fontId = f.add('FontAsset', { name: fontName.split('-')[0], assetId: 0 });
  f.add('FileAssetContents', { bytes: font });
  const iconFontId = f.add('FontAsset', { name: 'Lucide', assetId: 1 });
  f.add('FileAssetContents', { bytes: readFileSync(ICON_FONT) });
  let metrics = fontMetrics(font, fontName, { ...th.type, ...RUN_STYLES });
  if (th.font) checkCoverage(metrics);
  let monoId = fontId;
  if (th.mono) {
    if (!mono) fail('theme has a mono font but no bytes');
    monoId = f.add('FontAsset', { name: th.mono.name.split('-')[0], assetId: 2 });
    f.add('FileAssetContents', { bytes: mono });
    metrics = withMono(metrics, mono, th.mono.name, th.type.code!);
  }
  const percent = f.add('DataConverterOperationValue', { operationType: 2, operationValue: 100 });
  const unit = (minOutput: number, maxOutput: number) => f.add('DataConverterRangeMapper', { flags: 1 | 2,
    minInput: 0, maxInput: 1, minOutput, maxOutput });
  const clamped = unit(0, 1);
  const flipped = unit(1, 0);
  // Arc: the hole is 1 - thickness of the circle, in percent (thickness 1: no hole, a pie).
  const holeSize = unit(100, 0);

  // Enums, view models and their default instances come before the artboards.
  const names = ['Surface', 'Text', 'Divider', 'Tag', 'Progress', 'Bar', 'Dot', 'Segment', 'Scrim', 'Fallback',
    'Button', 'Input', 'Toggle', 'Slider', 'Select', 'MenuItem', 'Tab', 'Number', 'Arc', 'Ghost', 'Image', 'Icon'];
  const spec = (name: string) => kit[name] ?? fail(`KIT.md has no ${name}`);
  const enumName = (name: string, prop: string) => (prop === 'tone' ? 'Tone' : name + prop[0]!.toUpperCase() + prop.slice(1));
  const enums = new Map<string, number>();
  for (const name of names) {
    for (const [prop, values] of Object.entries(spec(name).enums)) {
      if (enums.has(enumName(name, prop))) continue;
      enums.set(enumName(name, prop), f.add('DataEnumCustom', { name: enumName(name, prop) }));
      for (const key of values) f.add('DataEnumValue', { key });
    }
  }
  // Global `Stream` (KIT.md): the phase enum comes with the other enums, before the view models.
  const phaseEnum = f.add('DataEnumCustom', { name: 'StreamPhase' });
  for (const key of STREAM_PHASES) f.add('DataEnumValue', { key });
  const vms = new Map<string, { id: number; P: Record<string, number>; types: Record<string, string> }>();
  for (const name of names) {
    const types: Record<string, string> = { ...spec(name).props,
      ...(spec(name).interactive ? { hover: 'boolean', pressed: 'boolean', focused: 'boolean', disabled: 'boolean' } : {}),
      enter: 'trigger', exit: 'trigger', patched: 'trigger', ...(REVEALS.includes(name) ? { reveal: 'number' } : {}) };
    const id = f.add('ViewModel', { name: `${name}VM` });
    const P: Record<string, number> = {};
    for (const [prop, type] of Object.entries(types)) {
      P[prop] = type === 'enum'
        ? f.add('ViewModelPropertyEnumCustom', { name: prop, enumId: enums.get(enumName(name, prop))! })
        : f.add(PROPERTY[type] ?? fail(`${name}.${prop}: ${type} props are not generated yet`), { name: prop });
    }
    vms.set(name, { id, P, types });
  }
  const tokensVm = f.add('ViewModel', { name: 'Tokens', viewModelType: 2 });
  const T = Object.fromEntries(TOKEN_FIELDS.map((name) => [name, f.add('ViewModelPropertyNumber', { name })]));
  const chartProps = (th.chart ?? []).map((_, i) => f.add('ViewModelPropertyColor', { name: `chart${i + 1}` }));
  const streamVm = f.add('ViewModel', { name: 'Stream', viewModelType: 2 });
  const phase = f.add('ViewModelPropertyEnumCustom', { name: 'phase', enumId: phaseEnum });
  const rate = f.add('ViewModelPropertyNumber', { name: 'tokenRate' });
  const stalled = f.add('ViewModelPropertyNumber', { name: 'stalledMs' });
  // Number: the value eases to each new one over motion.countUp s (file level ease, the first interpolator of the
  // file), then prints with Number.decimals places (bound on the converter).
  const numberVm = vms.get('Number')!;
  f.add('CubicEaseInterpolator', { x1, y1, x2, y2 });
  const ease = f.add('DataConverterInterpolator', { duration: th.motion.countUp, interpolatorId: 0 });
  const digits = f.add('DataConverterToString', { flags: 1 });
  f.add('DataBindContext', { propertyKey: defs.DataConverterToString.props.decimals[0],
    sourcePathIds: path(numberVm.id, numberVm.P.decimals!) });
  const countUp = f.add('DataConverterGroup');
  for (const converterId of [ease, digits]) f.add('DataConverterGroupItem', { converterId });
  for (const [name, { id, P, types }] of vms) {
    f.add('ViewModelInstance', { name: 'Default', viewModelId: id });
    for (const [prop, type] of Object.entries(types)) {
      const d = prop === 'reveal' ? 1 : DEFAULTS[name]?.[prop];
      const viewModelPropertyId = P[prop]!;
      if (type === 'string') f.add('ViewModelInstanceString', { viewModelPropertyId, propertyValue: String(d ?? '') });
      else if (type === 'number') f.add('ViewModelInstanceNumber', { viewModelPropertyId, propertyValue: Number(d ?? 0) });
      else if (type === 'boolean') f.add('ViewModelInstanceBoolean', { viewModelPropertyId, propertyValue: false });
      else if (type === 'trigger') f.add('ViewModelInstanceTrigger', { viewModelPropertyId });
      else if (type === 'image') f.add('ViewModelInstanceAssetImage', { viewModelPropertyId });
      else {
        const index = Math.max(0, spec(name).enums[prop]!.indexOf(String(d)));
        f.add('ViewModelInstanceEnum', { viewModelPropertyId, propertyValue: index });
      }
    }
  }
  f.add('ViewModelInstance', { name: 'Default', viewModelId: streamVm });
  f.add('ViewModelInstanceEnum', { viewModelPropertyId: phase, propertyValue: 0 });
  f.add('ViewModelInstanceNumber', { viewModelPropertyId: rate, propertyValue: 0 });
  f.add('ViewModelInstanceNumber', { viewModelPropertyId: stalled, propertyValue: 0 });
  f.add('ViewModelInstance', { name: 'Default', viewModelId: tokensVm });
  for (const name of TOKEN_FIELDS) {
    f.add('ViewModelInstanceNumber', { viewModelPropertyId: T[name]!, propertyValue: th.tokens[name] ?? fail(name) });
  }
  th.chart?.forEach((propertyValue, i) => f.add('ViewModelInstanceColor', { viewModelPropertyId: chartProps[i]!, propertyValue }));

  // Building blocks. A layout's style is the object right after it; a bind binds the object before it.
  let current = names[0]!;
  let abId = 0;
  let vm = vms.get(current)!;
  const artboard = (name: string, width: number, height: number, style = {}) => {
    current = name;
    vm = vms.get(name)!;
    const ab = f.add('Artboard', { name, width, height, styleId: 1, viewModelId: vm.id });
    f.add('LayoutComponentStyle', { parentId: ab, ...style });
    abId = ab;
    return ab;
  };
  const layout = (name: string, parentId: number, style = {}, props = {}) => {
    const id = f.add('LayoutComponent', { name, parentId, styleId: f.peek('slot') + 1, ...props });
    f.add('LayoutComponentStyle', { parentId: id, ...style });
    return id;
  };
  const token = (key: number, name: string) => f.add('DataBindContext', { propertyKey: key, sourcePathIds: path(tokensVm, T[name]!) });
  const bindVm = (key: number, prop: string) => f.add('DataBindContext', { propertyKey: key, sourcePathIds: path(vm.id, vm.P[prop]!) });
  const fill = (parentId: number, colorValue: number) =>
    f.add('SolidColor', { parentId: f.add('Fill', { parentId }), colorValue });
  const stroke = (parentId: number, colorValue: number, thickness: number) => {
    const id = f.add('Stroke', { parentId, thickness });
    return { stroke: id, color: f.add('SolidColor', { parentId: id, colorValue }) };
  };
  /** A run of `box` in its own style: bound to the VM string `prop`, or the fixed `value`. */
  const run = (box: number, style: TextStyle, colorValue: number, prop?: string, value = DEFAULTS[current]?.[prop ?? ''], font = fontId) => {
    const paint = f.add('TextStylePaint', { parentId: box, fontSize: style.size, lineHeight: style.lineHeight,
      fontAssetId: font });
    const color = fill(paint, colorValue);
    f.add('TextValueRun', { parentId: box, styleId: paint, text: String(value ?? '') });
    if (prop) bindVm(K.text, prop);
    return { paint, color };
  };
  /** A text run bound to the VM string `prop`, in a text box that fills `parentId`. */
  const text = (parentId: number, prop: string, style: TextStyle, colorValue: number, props = {}, reveal = false, font = fontId) => {
    const box = f.add('Text', { name: prop, parentId, ...props });
    if (reveal) bindVm(K.opacity, 'reveal'); // a bind belongs to the object before it
    return { box, ...run(box, style, colorValue, prop, undefined, font) };
  };
  const centered = { alignValue: 2, verticalAlignValue: 2 };
  const middle = { verticalAlignValue: 2 };
  /** Padding (or `margin`) of `n` px on `sides`, with its units: without them the runtime ignores it. */
  const pad = (n: number, sides = ['Left', 'Right', 'Top', 'Bottom'], what = 'padding') =>
    Object.fromEntries(sides.flatMap((side) => [[`${what}${side}`, n], [`${what}${side}UnitsValue`, 1]]));
  const margin = (n: number) => pad(n, undefined, 'margin');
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
   * in from the artboard edge, dims when disabled. Corners: `radius`, or Tokens.radius when not set. */
  const control = (name: string, style = {}, radius?: number) => {
    const ab = artboard(name, ...SIZES[name]!);
    const corners = () => (radius === undefined ? token(K.radius, 'radius') : undefined);
    const { color: on, width, gap } = th.focus;
    const root = layout(name.toLowerCase(), ab, { ...FILL, ...margin(width / 2), ...pad(gap - width / 2),
      cornerRadiusTL: radius ?? th.tokens.radius });
    corners();
    const ring = stroke(root, clear(on), width).color;
    const body = layout('body', root, { ...FILL, cornerRadiusTL: radius ?? th.tokens.radius, ...style });
    corners();
    const focus = (v: string): Key => [ring, K.color, 'color', v === 'true' ? on : clear(on)];
    return { root, body, focus, ab };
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
  const interactive = ({ root, body, focus, ab }: ReturnType<typeof control>,
    { hover, pressed, ...switches }: ReturnType<typeof veils> & Look['switches'], layers?: Look['layers']): Look => ({
    root, listen: ab,
    switches: { focused: (on) => [focus(on)],
      disabled: (on) => [[body, K.opacity, 'double', on === 'true' ? th.disabled : 1]], ...switches },
    layers: { hover: enabledOnly('hover', hover), pressed: enabledOnly('pressed', pressed), ...layers },
  });

  const looks: Record<string, () => Look> = {
    // Theme options: `drawOutline` trims the outline from 0 to 1 while entering; `edge` adds a toned stripe at the
    // left (hidden with the rest by `clear`), the root clips it to the corners.
    Surface: () => {
      const ab = artboard('Surface', ...SIZES.Surface!);
      const root = layout('surface', ab, { ...FILL, cornerRadiusTL: th.tokens.radius }, th.edge ? { clip: true } : {});
      token(K.radius, 'radius');
      // `plate` carries the look and fades with `reveal` (root's opacity belongs to enter, exit and patched).
      const plate = f.add('LayoutComponent', { name: 'plate', parentId: root, styleId: f.peek('slot') + 1 });
      f.add('DataBindContext', { propertyKey: K.opacity, sourcePathIds: path(vm.id, vm.P.reveal!) });
      f.add('LayoutComponentStyle', { parentId: plate, ...FILL, cornerRadiusTL: th.tokens.radius });
      token(K.radius, 'radius');
      const bg = fill(plate, surface('card').bg);
      const border = stroke(plate, line('neutral'), surface('card').border);
      const variant = (v: string): Key[] => [[bg, K.color, 'color', surface(v).bg],
        [border.stroke, K.thickness, 'double', surface(v).border]];
      const tone = (t: string): Key[] => [[border.color, K.color, 'color', line(t)]];
      const look: Look = { root, switches: { variant, tone } };
      if (th.drawOutline) {
        const trim = f.add('TrimPath', { parentId: border.stroke, end: 1, modeValue: 1 });
        look.enter = [[[], [{ object: trim, key: defs.TrimPath.props.end[0], field: 'double',
          frames: [[0, 0], [th.motion.enter, 1]] }]]];
      }
      if (th.edge) {
        const edge = layout('edge', plate, { layoutHeightScaleType: 1 }, { width: th.edge });
        const c = fill(edge, mark('neutral'));
        look.switches = { variant: (v) => [...variant(v), [edge, K.opacity, 'double', v === 'clear' ? 0 : 1]],
          tone: (t) => [...tone(t), [c, K.color, 'color', mark(t)]] };
      }
      return look;
    },
    // Hugs its height (KIT.md, Exception 1): the artboard and `box` measure the text at the width the host gives.
    // The text sits in a layout, not on the artboard, because only a layout hands its width to the text it draws.
    Text: () => {
      const ab = artboard('Text', ...SIZES.Text!, { flexDirectionValue: 0, intrinsicallySizedValue: true,
        layoutHeightScaleType: 2 });
      const box = layout('box', ab, { layoutWidthScaleType: 1, layoutHeightScaleType: 2, intrinsicallySizedValue: true });
      const wrap = { layoutWidthScaleType: 1, layoutHeightScaleType: 2, intrinsicallySizedValue: true };
      const body = layout('body', box, wrap);
      const t = text(body, 'text', th.type.body!, INK, { sizingValue: 1, width: UNBOUNDED }, true);
      // A FontAsset reference cannot be keyed, so a mono theme draws `code` in a second run of its own, and `style`
      // swaps the two (display none), as Ghost does with its kinds.
      const code = th.mono && layout('code', box, { ...wrap, displayValue: 1 });
      const c = code ? text(code, 'text', th.type.code!, INK, { sizingValue: 1, width: UNBOUNDED }, true, monoId) : undefined;
      return { root: box, switches: {
        style: (s) => [[t.paint, K.fontSize, 'double', th.type[s]!.size], [t.paint, K.lineHeight, 'double', th.type[s]!.lineHeight],
          ...(code ? [[body + 1, K.display, 'uint', s === 'code' ? 1 : 0] as Key, [code + 1, K.display, 'uint', s === 'code' ? 0 : 1] as Key] : [])],
        tone: (tn) => [[t.color, K.color, 'color', ink(tn)], ...(c ? [[c.color, K.color, 'color', ink(tn)] as Key] : [])],
      } };
    },
    Divider: () => toned('Divider', line),
    Tag: () => {
      const ab = artboard('Tag', ...SIZES.Tag!);
      const root = layout('tag', ab, { ...FILL, cornerRadiusTL: th.tokens.radius, ...pad(SPACE, X) });
      token(K.radius, 'radius');
      token(K.padLeft, 'space');
      token(K.padRight, 'space');
      const bg = fill(root, tone('neutral').tint);
      const t = text(root, 'label', RUN_STYLES.Tag!, ink('neutral'), centered);
      return { root, switches: { tone: (tn) => [[bg, K.color, 'color', tone(tn).tint], [t.color, K.color, 'color', ink(tn)]] } };
    },
    // The fill's width is `value` in percent of the track, through the ×100 converter.
    Progress: () => {
      const ab = artboard('Progress', ...SIZES.Progress!);
      const track = layout('track', ab, { ...FILL, layoutAlignmentType: 3, cornerRadiusTL: th.tokens.radius });
      token(K.radius, 'radius');
      fill(track, tone('neutral').tint);
      const bar = f.add('LayoutComponent', { name: 'fill', parentId: track, width: 100 * Number(DEFAULTS.Progress!.value),
        styleId: f.peek('slot') + 1 });
      f.add('DataBindContext', { propertyKey: K.width, converterId: percent, sourcePathIds: path(vm.id, vm.P.value!) });
      f.add('LayoutComponentStyle', { parentId: bar, widthUnitsValue: 2, layoutHeightScaleType: 1,
        cornerRadiusTL: th.tokens.radius });
      token(K.radius, 'radius');
      fill(bar, mark('accent'));
      return { root: track };
    },
    // The host sizes the rect to `value` (SPEC §5.3: height through the rect), so the kit fills the rect, rounds the
    // end the bar grows to and grows it from its base on enter; `value` itself is not drawn.
    Bar: () => {
      const ab = artboard('Bar', ...SIZES.Bar!, { flexDirectionValue: 0, layoutAlignmentType: 6 });
      const root = f.add('LayoutComponent', { name: 'bar', parentId: ab, width: 100, height: 100,
        styleId: f.peek('slot') + 1 });
      const style = f.add('LayoutComponentStyle', { parentId: root, widthUnitsValue: 2, heightUnitsValue: 2,
        linkCornerRadius: false, cornerRadiusTL: th.barRadius, cornerRadiusTR: th.barRadius });
      const c = fill(root, mark('neutral'));
      const grow = (key: number): Track[] => [{ object: root, key, field: 'double',
        frames: th.motion.grow.map(([frame, v]) => [frame, 100 * v]) }];
      return {
        root,
        switches: {
          tone: (t) => [[c, K.color, 'color', mark(t)]],
          // Rounded corners at the growing end: top when vertical, right when horizontal.
          horizontal: (h) => CORNERS.map((corner, i): Key => [style,
            defs.LayoutComponentStyle.props[corner][0], 'double', (h === 'true' ? [1, 2] : [0, 1]).includes(i) ? th.barRadius : 0]),
        },
        enter: [[[{ prop: 'horizontal', is: false }], grow(K.height)], [[{ prop: 'horizontal', is: true }], grow(K.width)]],
      };
    },
    Dot: () => toned('Dot', mark, PILL),
    // Length is the rect width and the host rotates it; round ends join segments of a line smoothly.
    Segment: () => toned('Segment', mark, PILL),
    Scrim: () => toned('Scrim', scrim),
    Fallback: () => {
      const ab = artboard('Fallback', ...SIZES.Fallback!);
      const root = layout('fallback', ab, { ...FILL, cornerRadiusTL: th.tokens.radius, ...pad(SPACE, X) });
      token(K.radius, 'radius');
      token(K.padLeft, 'space');
      token(K.padRight, 'space');
      fill(root, surface('panel').bg);
      stroke(root, LINE, th.border);
      text(root, 'text', RUN_STYLES.Fallback!, MUTED, centered);
      return { root };
    },
    Button: () => {
      const c = control('Button', { layoutAlignmentType: 4, ...pad(SPACE, X) }, th.buttonRadius);
      padX();
      const bg = fill(c.body, button('primary').bg);
      const border = stroke(c.body, button('primary').border, th.border);
      const v = veils(c.body);
      const t = text(layout('label', c.body, FILL), 'label', RUN_STYLES.Button!, button('primary').ink, centered);
      return interactive(c, { ...v, variant: (x) => [[bg, K.color, 'color', button(x).bg],
        [border.color, K.color, 'color', button(x).border], [t.color, K.color, 'color', button(x).ink]] });
    },
    // One text box holds the value and the placeholder runs; the placeholder shows only while `text` is "". The caret
    // is a bar after a gap of `caretX` px (the host measures the text before the caret), both flex items of `scroll`; the text box is not a flex item (a text
    // takes the whole box of its layout, padding included, hence the layouts inside the padded body), so it lies under
    // them. `scroll` hugs the caret but is never narrower than `line`, which clips it and holds it at its right end:
    // a single line text longer than the field scrolls to the caret while focused. Blurred or multiline, `scroll` is
    // as wide as `line` (max width 100 %): the text shows from its start, or wraps at the field's width.
    Input: () => {
      const c = control('Input', { ...pad(SPACE, X), ...pad(6, ['Top', 'Bottom']) });
      padX();
      fill(c.body, PAPER);
      const border = stroke(c.body, LINE, th.border);
      const v = veils(c.body);
      const line = layout('line', c.body, { ...FILL, layoutAlignmentType: 5 }, { clip: true });
      const scroll = layout('scroll', line, { layoutWidthScaleType: 2, layoutHeightScaleType: 1, layoutAlignmentType: 3,
        minWidth: 100, minWidthUnitsValue: 2, maxWidth: 100, maxWidthUnitsValue: 2 });
      const box = f.add('Text', { name: 'text', parentId: scroll, ...middle, wrapValue: 1, overflowValue: 2 });
      run(box, RUN_STYLES.Input!, INK, 'text');
      const hint = run(box, RUN_STYLES.Input!, MUTED, 'placeholder');
      // Selection: a gap of `selX` px, then a translucent bar `selW` px wide (0: none), before the caret's gap. With a
      // selection the host sends caretX 0: the caret then stands at the right end of the bar.
      const selGap = f.add('LayoutComponent', { name: 'selX', parentId: scroll, styleId: f.peek('slot') + 1 });
      bindVm(K.width, 'selX');
      f.add('LayoutComponentStyle', { parentId: selGap });
      const sel = f.add('LayoutComponent', { name: 'selW', parentId: scroll, styleId: f.peek('slot') + 1,
        height: RUN_STYLES.Input!.lineHeight });
      bindVm(K.width, 'selW');
      f.add('LayoutComponentStyle', { parentId: sel });
      fill(sel, (ACCENT & 0xffffff) | 0x47000000);
      const gap = f.add('LayoutComponent', { name: 'caretX', parentId: scroll, styleId: f.peek('slot') + 1 });
      bindVm(K.width, 'caretX');
      f.add('LayoutComponentStyle', { parentId: gap });
      const caret = layout('caret', scroll, {}, { width: 1.5, height: RUN_STYLES.Input!.lineHeight, opacity: 0 });
      fill(caret, INK);
      const maxWidth = (units: number): Key[] => [[scroll + 1, K.maxWidthUnits, 'uint', units]];
      return interactive(c, {
        ...v,
        focused: (on) => [c.focus(on), [caret, K.opacity, 'double', on === 'true' ? 1 : 0]],
        invalid: (on) => [[border.color, K.color, 'color', on === 'true' ? mark('negative') : LINE]],
        // Single line: centered, no wrap, clipped at the edge; multiline: from the top, wrapped, a line that does not
        // fit is hidden (enums in text_engine.hpp). The overflow change also makes the runtime lay the text out again:
        // vertical align and wrap alone have no change handler (rive-runtime text.cpp).
        multiline: (on) => on === 'true'
          ? [[line + 1, K.align, 'uint', 0], [scroll + 1, K.align, 'uint', 0], [box, K.vAlign, 'uint', 0],
            [box, K.wrap, 'uint', 0], [box, K.overflow, 'uint', 1]]
          : [[line + 1, K.align, 'uint', 5], [scroll + 1, K.align, 'uint', 3], [box, K.vAlign, 'uint', 2],
            [box, K.wrap, 'uint', 1], [box, K.overflow, 'uint', 2]],
      }, { empty: [['yes', [{ prop: 'text', is: '' }], [[hint.color, K.color, 'color', MUTED]]],
        ['no', [{ prop: 'text', is: '', not: true }], [[hint.color, K.color, 'color', clear(MUTED)]]]],
      // Units 0: no max width, `scroll` grows with the caret.
      scroll: [['on', [{ prop: 'multiline', is: false }, { prop: 'focused', is: true }], maxWidth(0)],
        ['blurred', [{ prop: 'multiline', is: false }, { prop: 'focused', is: false }], maxWidth(2)],
        ['multiline', [{ prop: 'multiline', is: true }], maxWidth(2)]] });
    },
    // The mark sits after a spacer whose flex grow is 0 (unchecked) or 1 (checked). The track's padding leaves a
    // checkbox or radio mark no room, so it stays centered; a switch knob slides across its wider track.
    Toggle: () => {
      const c = control('Toggle', { layoutAlignmentType: 3, gapHorizontal: SPACE, gapHorizontalUnitsValue: 1 });
      const [w, r, p, m, mr] = toggle('checkbox');
      const track = layout('track', c.body, { ...pad(p), cornerRadiusTL: r }, { width: w, height: 16 });
      const bg = fill(track, LINE);
      const edge = stroke(track, mark('neutral'), 1.5);
      const v = veils(track);
      const spacer = layout('spacer', track, { layoutWidthScaleType: 1 }, { fractionalWidth: 0 });
      const dot = layout('mark', track, { cornerRadiusTL: mr }, { width: m, height: m, opacity: 0 });
      fill(dot, PAPER);
      text(layout('label', c.body, FILL), 'label', RUN_STYLES.Toggle!, INK, middle);
      const isSwitch = { prop: 'kind', is: spec('Toggle').enums.kind!.indexOf('switch') };
      const shown = (on: boolean): Key[] => [[dot, K.opacity, 'double', on ? 1 : 0]];
      return interactive(c, {
        ...v,
        kind: (k) => {
          const [w, r, p, m, mr] = toggle(k);
          return [[track, K.width, 'double', w], [track + 1, K.radius, 'double', r],
            ...([K.padLeft, K.padRight, K.padTop, K.padBottom] as const).map((key): Key => [track + 1, key, 'double', p]),
            [dot, K.width, 'double', m], [dot, K.height, 'double', m], [dot + 1, K.radius, 'double', mr]];
        },
        checked: (on) => [[bg, K.color, 'color', on === 'true' ? ACCENT : LINE],
          [edge.color, K.color, 'color', on === 'true' ? ACCENT : mark('neutral')], [spacer, K.frac, 'double', on === 'true' ? 1 : 0]],
      }, { mark: [['knob', [isSwitch], shown(true)],
        ['checked', [{ ...isSwitch, not: true }, { prop: 'checked', is: true }], shown(true)],
        ['unchecked', [{ ...isSwitch, not: true }, { prop: 'checked', is: false }], shown(false)]] });
    },
    // The rail is [done, thumb, rest]: done and rest fill the row with flex grow `value` and 1 - `value` (clamped), so
    // the thumb's left edge sits at value × (rail - thumb).
    Slider: () => {
      const c = control('Slider', { flexDirectionValue: 0 });
      const label = layout('label', c.body, { layoutWidthScaleType: 1 }, { height: RUN_STYLES.Slider!.lineHeight });
      text(label, 'label', RUN_STYLES.Slider!, INK, middle);
      const rail = layout('rail', c.body, { layoutWidthScaleType: 1, layoutAlignmentType: 3 }, { height: 16 });
      const part = (name: string, converterId: number, color: number) => {
        const id = f.add('LayoutComponent', { name, parentId: rail, height: 4,
          fractionalWidth: Number(DEFAULTS.Slider!.value), styleId: f.peek('slot') + 1 });
        f.add('DataBindContext', { propertyKey: K.frac, converterId, sourcePathIds: path(vm.id, vm.P.value!) });
        f.add('LayoutComponentStyle', { parentId: id, layoutWidthScaleType: 1, cornerRadiusTL: 2 });
        fill(id, color);
      };
      part('done', clamped, ACCENT);
      const thumb = layout('thumb', rail, { cornerRadiusTL: PILL }, { width: 16, height: 16 });
      fill(thumb, PAPER);
      const v = veils(thumb);
      stroke(thumb, ACCENT, 2);
      part('rest', flipped, LINE);
      return interactive(c, v);
    },
    // The chevron is a path (ADR-0016, ibn): the same in every kit, whatever the font has. A 12x12 box that the row
    // centers; the Shape sits at its middle, the points are relative to the Shape.
    Select: () => {
      const c = control('Select', { layoutAlignmentType: 3, ...pad(SPACE, X) });
      padX();
      fill(c.body, PAPER);
      const border = stroke(c.body, LINE, th.border);
      const v = veils(c.body);
      text(layout('label', c.body, FILL), 'label', RUN_STYLES.Select!, INK, middle);
      const box = layout('chevron', c.body, {}, { width: 12, height: 12 });
      const shape = f.add('Shape', { name: 'chevron-shape', parentId: box, x: 6, y: 6 });
      const arrow = f.add('PointsPath', { parentId: shape });
      for (const [x, y] of [[-4, -2], [0, 2], [4, -2]] as const) f.add('StraightVertex', { parentId: arrow, x, y });
      const ink = f.add('Stroke', { parentId: shape, thickness: 1.5, cap: 1, join: 1 });
      const chevron = { color: f.add('SolidColor', { parentId: ink, colorValue: MUTED }) };
      return interactive(c, { ...v, open: (on) => [[border.color, K.color, 'color', on === 'true' ? ACCENT : LINE],
        [chevron.color, K.color, 'color', on === 'true' ? ACCENT : MUTED]],
      invalid: (on) => [[border.color, K.color, 'color', on === 'true' ? mark('negative') : LINE]] });
    },
    MenuItem: () => {
      const c = control('MenuItem', { layoutAlignmentType: 3, ...pad(SPACE, X) });
      padX();
      const tint = tone('accent').tint;
      const bg = fill(c.body, clear(tint));
      const v = veils(c.body);
      const t = text(layout('label', c.body, FILL), 'label', RUN_STYLES.MenuItem!, INK, middle);
      return interactive(c, { ...v, selected: (on) => [[bg, K.color, 'color', on === 'true' ? tint : clear(tint)],
        [t.color, K.color, 'color', on === 'true' ? ACCENT : INK]] });
    },
    Tab: () => {
      const c = control('Tab', { flexDirectionValue: 0 });
      const v = veils(c.body);
      const t = text(layout('label', c.body, FILL), 'label', RUN_STYLES.Tab!, MUTED, centered);
      const indicator = fill(layout('indicator', c.body, { layoutWidthScaleType: 1 }, { height: 2 }), clear(ACCENT));
      return interactive(c, { ...v, active: (on) => [[t.color, K.color, 'color', on === 'true' ? INK : MUTED],
        [indicator, K.color, 'color', on === 'true' ? ACCENT : clear(ACCENT)]] });
    },
    // prefix, the value and suffix are runs of one line; the value run counts up through the countUp converter.
    Number: () => {
      const ab = artboard('Number', ...SIZES.Number!);
      const root = layout('number', ab, FILL);
      const box = f.add('Text', { name: 'value', parentId: root, ...middle, wrapValue: 1 });
      run(box, RUN_STYLES.Number!, INK, 'prefix');
      run(box, RUN_STYLES.Number!, INK, undefined, '0');
      f.add('DataBindContext', { propertyKey: K.text, converterId: countUp, sourcePathIds: path(vm.id, vm.P.value!) });
      run(box, RUN_STYLES.Number!, INK, 'suffix');
      return { root };
    },
    // The circle is the largest square of the rect, which clips to its round shape. Inside it the hole (1 - thickness
    // of its size, centered) carries a band BAND/2 px wider on each side, stroked BAND wide: the stroke covers from
    // the hole's edge outwards and the clip cuts it at the circle. The trim path draws start..end of the band,
    // clockwise from 12 o'clock, so its ends are radial: Arcs of one rect tile a pie or a ring.
    Arc: () => {
      const ab = artboard('Arc', ...SIZES.Arc!, { layoutAlignmentType: 4 });
      // A square fills its parent's main axis, takes the same size across (aspect ratio 1, auto cross size, so it
      // stays centered) and stops at 100 % of it: in the row it is w × w when w <= h, else w × h, and the circle in
      // the column inside makes that h × h.
      const AUTO = 3;
      const square = layout('square', ab, { layoutWidthScaleType: 1, heightUnitsValue: AUTO, aspectRatio: 1,
        maxHeight: 100, maxHeightUnitsValue: 2, flexDirectionValue: 0, layoutAlignmentType: 4 });
      const circle = layout('circle', square, { layoutHeightScaleType: 1, widthUnitsValue: AUTO, aspectRatio: 1,
        maxWidth: 100, maxWidthUnitsValue: 2, layoutAlignmentType: 4, cornerRadiusTL: PILL }, { clip: true });
      const hole = f.add('LayoutComponent', { name: 'hole', parentId: circle, styleId: f.peek('slot') + 1 });
      for (const key of [K.width, K.height]) {
        f.add('DataBindContext', { propertyKey: key, converterId: holeSize, sourcePathIds: path(vm.id, vm.P.thickness!) });
      }
      f.add('LayoutComponentStyle', { parentId: hole, widthUnitsValue: 2, heightUnitsValue: 2 });
      const band = layout('band', hole, { ...FILL, cornerRadiusTL: PILL, ...margin(-BAND / 2) });
      const s = stroke(band, mark('neutral'), BAND);
      // The path of a round layout starts at 9 o'clock; offset 0.25 turns 0 to 12 o'clock.
      f.add('TrimPath', { parentId: s.stroke, end: Number(DEFAULTS.Arc!.end), offset: 0.25, modeValue: 1 });
      for (const prop of ['start', 'end'] as const) {
        f.add('DataBindContext', { propertyKey: defs.TrimPath.props[prop][0], converterId: clamped,
          sourcePathIds: path(vm.id, vm.P[prop]!) });
      }
      return { root: circle, switches: { tone: (t) => [[s.color, K.color, 'color', mark(t)]] } };
    },
    // A placeholder while a reference streams in: `block` one rounded box, `line` a bar of text, `chart` bars of
    // several heights. The kinds not shown are `display: none`; the bars pulse between the theme's ghost colors.
    Ghost: () => {
      const ab = artboard('Ghost', ...SIZES.Ghost!);
      const root = layout('ghost', ab, FILL);
      const bars: number[] = [];
      const bar = (parentId: number, style = {}, props = {}) => {
        const id = layout('bar', parentId, { cornerRadiusTL: th.tokens.radius, ...style }, props);
        token(K.radius, 'radius');
        bars.push(fill(id, th.ghost[0]));
      };
      const block = layout('block', root, FILL);
      bar(block, FILL);
      const line = layout('line', root, { ...FILL, layoutAlignmentType: 3, displayValue: 1 });
      bar(line, { widthUnitsValue: 2, heightUnitsValue: 2 }, { width: 100, height: 60 });
      const chart = layout('chart', root, { ...FILL, layoutAlignmentType: 6, gapHorizontal: SPACE,
        gapHorizontalUnitsValue: 1, displayValue: 1 });
      for (const height of [45, 70, 55, 90, 65]) bar(chart, { layoutWidthScaleType: 1, heightUnitsValue: 2 }, { height });
      const kinds: Record<string, number> = { block, line, chart };
      return { root, switches: { kind: (k) => Object.entries(kinds).map(([kind, id]): Key =>
        [id + 1, K.display, 'uint', kind === k ? 0 : 1]) },
      loop: bars.map((object) => ({ object, key: K.color, field: 'color' as const,
        frames: [[0, th.ghost[0]], [th.motion.pulse / 2, th.ghost[1]], [th.motion.pulse, th.ghost[0]]] })) };
    },
    // The placeholder panel shows until the host sets `src`; the image covers the rect (cropped, centered) and is
    // clipped to its rounded corners.
    Image: () => {
      const ab = artboard('Image', ...SIZES.Image!);
      const root = layout('image', ab, { ...FILL, cornerRadiusTL: th.tokens.radius }, { clip: true });
      token(K.radius, 'radius');
      fill(root, surface('inset').bg);
      f.add('Image', { name: 'src', parentId: root, originX: 0, originY: 0, fit: 2 });
      f.add('DataBindContext', { propertyKey: defs.Image.props.assetId[0], sourcePathIds: path(vm.id, vm.P.src!) });
      return { root };
    },
    // One glyph of the icon font, centered in the rect; `name` is the glyph, `size` its font size (see KIT.md).
    Icon: () => {
      const ab = artboard('Icon', ...SIZES.Icon!);
      const root = layout('icon', ab, FILL);
      const box = f.add('Text', { name: 'name', parentId: root, ...centered });
      const paint = f.add('TextStylePaint', { parentId: box, fontSize: Number(DEFAULTS.Icon!.size), lineHeight: -1,
        fontAssetId: iconFontId });
      bindVm(K.fontSize, 'size');
      const color = fill(paint, INK);
      f.add('TextValueRun', { parentId: box, styleId: paint, text: String(DEFAULTS.Icon!.name) });
      bindVm(K.text, 'name');
      return { root, switches: { tone: (tn) => [[color, K.color, 'color', ink(tn)]] } };
    },
  };

  for (const name of names) {
    const look = looks[name]!();
    const ease = f.add('CubicEaseInterpolator', { x1, y1, x2, y2 });
    stateMachine(f, abId, vm, look, ease, spec(name).enums, th.motion);
  }

  return { riv: f.bytes(), manifest: manifest(f), metrics };
}

/** Default artboard sizes (preview only: the host sets the rect, KIT.md). */
const SIZES: Record<string, [number, number]> = {
  Surface: [240, 160], Text: [240, 24], Divider: [240, 1], Tag: [56, 24], Progress: [240, 6], Bar: [24, 120],
  Dot: [10, 10], Segment: [120, 2], Scrim: [240, 160], Fallback: [240, 40], Button: [120, 40], Input: [240, 40],
  Toggle: [160, 28], Slider: [240, 48], Select: [200, 40], MenuItem: [200, 36], Tab: [96, 40], Number: [120, 40],
  Arc: [88, 88], Ghost: [240, 24], Image: [240, 160], Icon: [24, 24],
};
const PROPERTY: Record<string, 'ViewModelPropertyString' | 'ViewModelPropertyNumber' | 'ViewModelPropertyBoolean'
  | 'ViewModelPropertyTrigger' | 'ViewModelPropertyAssetImage'> = { string: 'ViewModelPropertyString',
  number: 'ViewModelPropertyNumber', boolean: 'ViewModelPropertyBoolean', trigger: 'ViewModelPropertyTrigger',
  image: 'ViewModelPropertyAssetImage' };

function fail(msg: string): never {
  throw new Error(msg);
}

/**
 * Animations, then the SM: layer `life` fades `root` in on `enter` (or plays the look's enter variants) and out on
 * `exit`, along the theme's curves; `loop` plays the look's loop; one layer per switch prop jumps to the state of the
 * prop's current value (any-state transitions).
 */
function stateMachine(f: RivFile, ab: number, vm: { id: number; P: Record<string, number>; types: Record<string, string> },
  look: Look, ease: number, enums: Record<string, string[]>, m: Theme['motion']) {
  const between = m.interpolation === 2 ? { interpolationType: 2, interpolatorId: ease } : { interpolationType: m.interpolation };
  const animation = (name: string, frames: number, tracks: Track[], loop = false) => {
    const id = f.add('LinearAnimation', { name, fps: FPS, duration: frames, loopValue: loop ? 1 : undefined });
    for (const t of tracks) {
      f.add('KeyedObject', { objectId: t.object });
      f.add('KeyedProperty', { propertyKey: t.key });
      t.frames.forEach(([frame, value], i) => {
        const last = i === t.frames.length - 1;
        const kf = { frame, value, ...(last ? {} : between) };
        f.add(KEYFRAME[t.field], kf);
      });
    }
    return id;
  };
  const opacity = (...frames: [number, number][]): Track => ({ object: look.root, key: K.opacity, field: 'double', frames });
  type State = { anim: number; when?: Cond[]; then?: number; duration?: number };
  const layers: [string, State[]][] = [];

  const enters = look.enter ?? [[[], []]];
  const life: State[] = [{ anim: animation('shown', 1, [opacity([0, 1])]) }];
  enters.forEach(([when, tracks], i) => life.push({
    anim: animation(`enter${i}`, m.enter, [opacity(...m.fade), ...tracks]),
    when: [{ prop: 'enter', is: 'fired' }, ...when], then: 0 }));
  life.push({ anim: animation('exit', m.exit, [opacity(...m.fadeOut)]), when: [{ prop: 'exit', is: 'fired' }] });
  layers.push(['life', life]);
  // `patched`: a short dip of the artboard's opacity, not the root's: `life` owns the root's opacity, so a flash
  // there would cover an enter and bring an exiting node back.
  const dip: Track = { object: ab, key: K.opacity, field: 'double',
    frames: [[0, 1], [FLASH / 2, FLASH_DIP], [FLASH, 1]] };
  layers.push(['patch', [{ anim: animation('idle', 1, []) },
    { anim: animation('patched', FLASH, [dip]),
      when: [{ prop: 'patched', is: 'fired' }], then: 0 }]]);
  if (look.loop) {
    const frames = Math.max(...look.loop.flatMap((t) => t.frames.map(([frame]) => frame)));
    layers.push(['loop', [{ anim: animation('loop', frames, look.loop, true) }]]);
  }
  const switches = Object.entries(look.switches ?? {}).map(([prop, keys]): [string, [string, Cond[], Key[]][]] =>
    [prop, (enums[prop] ?? ['false', 'true']).map((v, i) =>
      [v, [{ prop, is: vm.types[prop] === 'boolean' ? v === 'true' : i }], keys(v)])]);
  for (const [layer, states] of [...switches, ...Object.entries(look.layers ?? {})]) {
    layers.push([layer, states.map(([name, when, keys]) => ({
      anim: animation(`${layer}-${name}`, 1, keys.map(([object, key, field, value]) => ({ object, key, field,
        frames: [[0, value]] }))),
      when,
      duration: m.switchMs,
    }))]);
  }

  // Layer state ids: 0 entry, 1 any, 2 exit, then the animation states in order.
  const condition = ({ prop, is, not }: Cond) => {
    f.add('TransitionViewModelCondition', { opValue: not ? 1 : 0 });
    const type = vm.types[prop]!;
    const [bindable, key] = COMPARED[type] ?? fail(`${prop}: no condition on ${type} props`);
    f.add(bindable);
    f.add('DataBindContext', { propertyKey: K[key], sourcePathIds: path(vm.id, vm.P[prop]!) });
    f.add('TransitionPropertyViewModelComparator');
    if (type === 'trigger') f.add('TransitionValueTriggerComparator');
    else if (type === 'boolean') f.add('TransitionValueBooleanComparator', { value: Boolean(is) });
    else if (type === 'string') f.add('TransitionValueStringComparator', { value: String(is) });
    else f.add('TransitionValueEnumComparator', { value: Number(is) });
  };
  f.add('StateMachine', { name: 'SM' });
  for (const [name, states] of layers) {
    f.add('StateMachineLayer', { name });
    f.add('EntryState');
    if (!states[0]!.when) f.add('StateTransition', { stateToId: 3 }); // a layer that starts playing at once
    f.add('AnyState');
    states.forEach((s, i) => {
      if (!s.when) return;
      f.add('StateTransition', { stateToId: 3 + i, duration: s.duration });
      s.when.forEach(condition);
    });
    f.add('ExitState');
    for (const s of states) {
      f.add('AnimationState', { animationId: s.anim });
      // Exit time 100 %: when the animation ends.
      if (s.then !== undefined) f.add('StateTransition', { stateToId: 3 + s.then, flags: 4 | 8, exitTime: 100 });
    }
  }
  // Main path for hover and press (SPEC §6.2): the pointer on `listen` writes the VM booleans the layers above read.
  if (look.listen === undefined) return;
  const writes: [number, [string, boolean][]][] = [[0, [['hover', true]]], [1, [['hover', false], ['pressed', false]]],
    [2, [['pressed', true]]], [3, [['pressed', false]]]]; // listener types: enter, exit, down, up
  for (const [listenerTypeValue, values] of writes) {
    f.add('StateMachineListenerSingle', { targetId: look.listen, listenerTypeValue });
    for (const [prop, propertyValue] of values) {
      f.add('BindablePropertyBoolean', { propertyValue });
      f.add('DataBindContext', { propertyKey: K.bool, flags: 1, sourcePathIds: path(vm.id, vm.P[prop]!) });
      f.add('ListenerViewModelChange');
    }
  }
}

const KEYFRAME = { double: 'KeyFrameDouble', color: 'KeyFrameColor', uint: 'KeyFrameUint' } as const;
/** The BindableProperty that reads a VM prop of each type into a transition condition, and its value key in K. */
const COMPARED: Record<string, readonly ['BindablePropertyTrigger' | 'BindablePropertyBoolean' | 'BindablePropertyString'
  | 'BindablePropertyEnum', 'trigger' | 'bool' | 'string' | 'enum']> = {
  trigger: ['BindablePropertyTrigger', 'trigger'], boolean: ['BindablePropertyBoolean', 'bool'],
  string: ['BindablePropertyString', 'string'], enum: ['BindablePropertyEnum', 'enum'],
};
