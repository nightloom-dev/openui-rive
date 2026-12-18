// Editorial kit: KIT.md primitives on Rive Layouts. View models, their props and enum values are read from the
// KIT.md table (parseKitMd), so names cannot drift from the contract; the look is the constants below.
// K1 has the 10 simple primitives, so the file is kits/editorial-wip.riv (kit-lint partial mode) until K3 renames it
// to kits/editorial.riv with all 21.
import { readFileSync } from 'node:fs';
import { parseKitMd, TOKEN_FIELDS } from '../kit-lint.ts';
import type { KitOutput } from './button.ts';
import { fontMetrics, type TextStyle } from './metrics.ts';
import { defs, manifest, path, RivFile } from './riv.ts';

export const TEXT_STYLES: Record<string, TextStyle> = {
  h1: { size: 32, lineHeight: 40 }, h2: { size: 24, lineHeight: 32 }, h3: { size: 20, lineHeight: 28 },
  body: { size: 16, lineHeight: 24 }, caption: { size: 12, lineHeight: 16 }, label: { size: 14, lineHeight: 20 },
  code: { size: 14, lineHeight: 20 },
};
/** Text runs of primitives other than Text, for Kit.measure(primitive). */
const RUN_STYLES: Record<string, TextStyle> = { Tag: { size: 12, lineHeight: 16 }, Fallback: { size: 12, lineHeight: 16 } };
const TOKENS: Record<string, number> = { space: 8, radius: 6, textScale: 1, springStiffness: 170, springDamping: 26,
  enterStagger: 30 };

// Colors are 0xAARRGGBB. Warm neutral greys and one accent; `mark` draws dots, bars and toned text, `tint` fills tags.
const INK = 0xff1d1c1a;
const PAPER = 0xffffffff;
const LINE = 0xffe3e1dc;
const MUTED = 0xff6f6c66;
const TONES: Record<string, { mark: number; tint: number }> = {
  neutral: { mark: 0xff8a867e, tint: 0xffeeece8 },
  accent: { mark: 0xff2a5bd7, tint: 0xffe6ecfb },
  positive: { mark: 0xff1e8a4f, tint: 0xffe2f2e8 },
  negative: { mark: 0xffc8392e, tint: 0xfffbe7e5 },
  warning: { mark: 0xffb7791f, tint: 0xfff9efdb },
};
const tone = (t: string) => TONES[t] ?? fail(`no colors for tone ${t}`);
const mark = (t: string) => tone(t).mark;
const ink = (t: string) => (t === 'neutral' ? INK : mark(t));
const line = (t: string) => (t === 'neutral' ? LINE : mark(t));
const scrim = (t: string) => ((ink(t) & 0xffffff) | 0x66000000) >>> 0;
const SURFACES: Record<string, { bg: number; border: number }> = {
  card: { bg: PAPER, border: 1 }, panel: { bg: 0xfff7f6f3, border: 0 }, inset: { bg: 0xffefede9, border: 0 },
  modal: { bg: PAPER, border: 1 }, header: { bg: 0xfffaf9f7, border: 0 }, clear: { bg: 0x00ffffff, border: 0 },
};
const surface = (v: string) => SURFACES[v] ?? fail(`no look for Surface variant ${v}`);
/** Values a fresh view model instance shows before the host sets any (enum props default to their first value). */
const DEFAULTS: Record<string, Record<string, string | number>> = {
  Text: { text: 'Text', style: 'body' }, Tag: { label: 'Tag' }, Progress: { value: 0.5 }, Bar: { value: 1 },
  Fallback: { text: 'Unknown' },
};

const K = {
  color: defs.SolidColor.props.colorValue[0], thickness: defs.Stroke.props.thickness[0],
  opacity: defs.LayoutComponent.props.opacity[0], width: defs.LayoutComponent.props.width[0],
  height: defs.LayoutComponent.props.height[0], text: defs.TextValueRun.props.text[0],
  fontSize: defs.TextStylePaint.props.fontSize[0], lineHeight: defs.TextStylePaint.props.lineHeight[0],
  radius: defs.LayoutComponentStyle.props.cornerRadiusTL[0], padLeft: defs.LayoutComponentStyle.props.paddingLeft[0],
  padRight: defs.LayoutComponentStyle.props.paddingRight[0], trigger: defs.BindablePropertyTrigger.props.propertyValue[0],
  bool: defs.BindablePropertyBoolean.props.propertyValue[0], enum: defs.BindablePropertyEnum.props.propertyValue[0],
} as const;
const CORNERS = ['cornerRadiusTL', 'cornerRadiusTR', 'cornerRadiusBR', 'cornerRadiusBL'] as const;
// Layout enums (layout_enums.hpp): scale type 1 fill, 2 hug; units 2 percent; alignment 3 center left, 6 bottom left.
const FILL = { layoutWidthScaleType: 1, layoutHeightScaleType: 1 } as const;
const PILL = 9999; // corner radius; the runtime clamps it to half the shorter side
// Authored width of a hugging text: Text::measure wraps at min(this, the width the layout offers), and without a
// layout participant of its own the text reads this, not the layout's width (rive-runtime text.cpp).
const UNBOUNDED = 1e6;
const FPS = 60;
const SWITCH_MS = 150;

/** [object, property key, field, value] set by one state of a switch layer. */
type Key = [number, number, 'double' | 'color', number];
type Track = { object: number; key: number; field: 'double' | 'color'; frames: [number, number][] };
type Cond = { prop: string; is: number | boolean | 'fired' };
/** What the SM drives on one artboard: `root` fades on enter/exit, `switches` map an enum or boolean prop's value to
 * keys, `enter` replaces the plain fade-in with variants picked by conditions (Bar grows along its axis). */
type Look = { root: number; switches?: Record<string, (value: string) => Key[]>; enter?: [Cond[], Track[]][] };

export function editorialKit(font: Uint8Array): KitOutput {
  const kit = parseKitMd(readFileSync(new URL('../KIT.md', import.meta.url), 'utf8'));
  const f = new RivFile();
  f.add('Backboard');
  const fontId = f.add('FontAsset', { name: 'NotoSans', assetId: 0 });
  f.add('FileAssetContents', { bytes: font });
  const percent = f.add('DataConverterOperationValue', { operationType: 2, operationValue: 100 });

  // Enums, view models and their default instances come before the artboards.
  const names = ['Surface', 'Text', 'Divider', 'Tag', 'Progress', 'Bar', 'Dot', 'Segment', 'Scrim', 'Fallback'];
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
  const vms = new Map<string, { id: number; P: Record<string, number>; types: Record<string, string> }>();
  for (const name of names) {
    const types: Record<string, string> = { ...spec(name).props, enter: 'trigger', exit: 'trigger' };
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
  for (const [name, { id, P, types }] of vms) {
    f.add('ViewModelInstance', { name: 'Default', viewModelId: id });
    for (const [prop, type] of Object.entries(types)) {
      const d = DEFAULTS[name]?.[prop];
      const viewModelPropertyId = P[prop]!;
      if (type === 'string') f.add('ViewModelInstanceString', { viewModelPropertyId, propertyValue: String(d ?? '') });
      else if (type === 'number') f.add('ViewModelInstanceNumber', { viewModelPropertyId, propertyValue: Number(d ?? 0) });
      else if (type === 'boolean') f.add('ViewModelInstanceBoolean', { viewModelPropertyId, propertyValue: false });
      else if (type === 'trigger') f.add('ViewModelInstanceTrigger', { viewModelPropertyId });
      else {
        const index = Math.max(0, spec(name).enums[prop]!.indexOf(String(d)));
        f.add('ViewModelInstanceEnum', { viewModelPropertyId, propertyValue: index });
      }
    }
  }
  f.add('ViewModelInstance', { name: 'Default', viewModelId: tokensVm });
  for (const name of TOKEN_FIELDS) {
    f.add('ViewModelInstanceNumber', { viewModelPropertyId: T[name]!, propertyValue: TOKENS[name] ?? fail(name) });
  }

  // Building blocks. A layout's style is the object right after it; a bind binds the object before it.
  let current = names[0]!;
  let vm = vms.get(current)!;
  const artboard = (name: string, width: number, height: number, style = {}) => {
    current = name;
    vm = vms.get(name)!;
    const ab = f.add('Artboard', { name, width, height, styleId: 1, viewModelId: vm.id });
    f.add('LayoutComponentStyle', { parentId: ab, ...style });
    return ab;
  };
  const layout = (name: string, parentId: number, style = {}) => {
    const id = f.add('LayoutComponent', { name, parentId, styleId: f.peek('slot') + 1 });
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
  /** A text run bound to the VM string `prop`, in a text box that fills `parentId`. */
  const text = (parentId: number, prop: string, style: TextStyle, colorValue: number, props = {}) => {
    const box = f.add('Text', { name: prop, parentId, ...props });
    const paint = f.add('TextStylePaint', { parentId: box, fontSize: style.size, lineHeight: style.lineHeight,
      fontAssetId: fontId });
    const color = fill(paint, colorValue);
    f.add('TextValueRun', { parentId: box, styleId: paint, text: String(DEFAULTS[current]?.[prop] ?? '') });
    bindVm(K.text, prop);
    return { box, paint, color };
  };
  const centered = { alignValue: 2, verticalAlignValue: 2 };
  /** A filled layout that takes the whole artboard, colored by `tone`. */
  const toned = (name: string, color: (t: string) => number, radius = 0): Look => {
    const ab = artboard(name, ...SIZES[name]!);
    const root = layout(name.toLowerCase(), ab, { ...FILL, cornerRadiusTL: radius });
    const c = fill(root, color('neutral'));
    return { root, switches: { tone: (t) => [[c, K.color, 'color', color(t)]] } };
  };

  const looks: Record<string, () => Look> = {
    Surface: () => {
      const ab = artboard('Surface', ...SIZES.Surface!);
      const root = layout('surface', ab, { ...FILL, cornerRadiusTL: TOKENS.radius });
      token(K.radius, 'radius');
      const bg = fill(root, surface('card').bg);
      const border = stroke(root, line('neutral'), surface('card').border);
      return { root, switches: {
        variant: (v) => [[bg, K.color, 'color', surface(v).bg], [border.stroke, K.thickness, 'double', surface(v).border]],
        tone: (t) => [[border.color, K.color, 'color', line(t)]],
      } };
    },
    // Hugs its height (KIT.md, Exception 1): the artboard and `box` measure the text at the width the host gives.
    // The text sits in a layout, not on the artboard, because only a layout hands its width to the text it draws.
    Text: () => {
      const ab = artboard('Text', ...SIZES.Text!, { flexDirectionValue: 0, intrinsicallySizedValue: true,
        layoutHeightScaleType: 2 });
      const box = layout('box', ab, { layoutWidthScaleType: 1, layoutHeightScaleType: 2, intrinsicallySizedValue: true });
      const t = text(box, 'text', TEXT_STYLES.body!, INK, { sizingValue: 1, width: UNBOUNDED });
      return { root: box, switches: {
        style: (s) => [[t.paint, K.fontSize, 'double', TEXT_STYLES[s]!.size],
          [t.paint, K.lineHeight, 'double', TEXT_STYLES[s]!.lineHeight]],
        tone: (tn) => [[t.color, K.color, 'color', ink(tn)]],
      } };
    },
    Divider: () => toned('Divider', line),
    Tag: () => {
      const ab = artboard('Tag', ...SIZES.Tag!);
      const root = layout('tag', ab, { ...FILL, cornerRadiusTL: TOKENS.radius, paddingLeft: TOKENS.space,
        paddingRight: TOKENS.space });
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
      const track = layout('track', ab, { ...FILL, layoutAlignmentType: 3, cornerRadiusTL: TOKENS.radius });
      token(K.radius, 'radius');
      fill(track, tone('neutral').tint);
      const bar = f.add('LayoutComponent', { name: 'fill', parentId: track, width: 100 * Number(DEFAULTS.Progress!.value),
        styleId: f.peek('slot') + 1 });
      f.add('DataBindContext', { propertyKey: K.width, converterId: percent, sourcePathIds: path(vm.id, vm.P.value!) });
      f.add('LayoutComponentStyle', { parentId: bar, widthUnitsValue: 2, layoutHeightScaleType: 1,
        cornerRadiusTL: TOKENS.radius });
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
        linkCornerRadius: false, cornerRadiusTL: 2, cornerRadiusTR: 2 });
      const c = fill(root, mark('neutral'));
      const grow = (key: number): Track[] => [{ object: root, key, field: 'double', frames: [[0, 0], [24, 100]] }];
      return {
        root,
        switches: {
          tone: (t) => [[c, K.color, 'color', mark(t)]],
          // Rounded corners at the growing end: top when vertical, right when horizontal.
          horizontal: (h) => CORNERS.map((corner, i): Key => [style,
            defs.LayoutComponentStyle.props[corner][0], 'double', (h === 'true' ? [1, 2] : [0, 1]).includes(i) ? 2 : 0]),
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
      const root = layout('fallback', ab, { ...FILL, cornerRadiusTL: TOKENS.radius, paddingLeft: TOKENS.space,
        paddingRight: TOKENS.space });
      token(K.radius, 'radius');
      token(K.padLeft, 'space');
      token(K.padRight, 'space');
      fill(root, SURFACES.panel!.bg);
      stroke(root, LINE, 1);
      text(root, 'text', RUN_STYLES.Fallback!, MUTED, centered);
      return { root };
    },
  };

  for (const name of names) {
    const look = looks[name]!();
    const ease = f.add('CubicEaseInterpolator', { x1: 0.2, y1: 0, x2: 0, y2: 1 });
    stateMachine(f, vm, look, ease, spec(name).enums);
  }

  return { riv: f.bytes(), manifest: manifest(f),
    metrics: fontMetrics(font, 'NotoSans-Regular', { ...TEXT_STYLES, ...RUN_STYLES }) };
}

/** Default artboard sizes (preview only: the host sets the rect, KIT.md). */
const SIZES: Record<string, [number, number]> = {
  Surface: [240, 160], Text: [240, 24], Divider: [240, 1], Tag: [56, 24], Progress: [240, 6], Bar: [24, 120],
  Dot: [10, 10], Segment: [120, 2], Scrim: [240, 160], Fallback: [240, 40],
};
const PROPERTY: Record<string, 'ViewModelPropertyString' | 'ViewModelPropertyNumber' | 'ViewModelPropertyBoolean'
  | 'ViewModelPropertyTrigger'> = { string: 'ViewModelPropertyString', number: 'ViewModelPropertyNumber',
  boolean: 'ViewModelPropertyBoolean', trigger: 'ViewModelPropertyTrigger' };

function fail(msg: string): never {
  throw new Error(msg);
}

/**
 * Animations, then the SM: layer `life` fades `root` in on `enter` (or plays the look's enter variants) and out on
 * `exit`; one layer per switch prop jumps to the state of the prop's current value (any-state transitions).
 */
function stateMachine(f: RivFile, vm: { id: number; P: Record<string, number>; types: Record<string, string> },
  look: Look, ease: number, enums: Record<string, string[]>) {
  const animation = (name: string, frames: number, tracks: Track[]) => {
    const id = f.add('LinearAnimation', { name, fps: FPS, duration: frames });
    for (const t of tracks) {
      f.add('KeyedObject', { objectId: t.object });
      f.add('KeyedProperty', { propertyKey: t.key });
      t.frames.forEach(([frame, value], i) => {
        const last = i === t.frames.length - 1;
        const kf = { frame, value, ...(last ? {} : { interpolationType: 2, interpolatorId: ease }) };
        if (t.field === 'color') f.add('KeyFrameColor', kf);
        else f.add('KeyFrameDouble', kf);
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
    anim: animation(`enter${i}`, 24, [opacity([0, 0], [18, 1]), ...tracks]),
    when: [{ prop: 'enter', is: 'fired' }, ...when], then: 0 }));
  life.push({ anim: animation('exit', 12, [opacity([0, 1], [12, 0])]), when: [{ prop: 'exit', is: 'fired' }] });
  layers.push(['life', life]);
  for (const [prop, keys] of Object.entries(look.switches ?? {})) {
    const values = enums[prop] ?? ['false', 'true'];
    layers.push([prop, values.map((v, i) => ({
      anim: animation(`${prop}-${v}`, 1, keys(v).map(([object, key, field, value]) => ({ object, key, field,
        frames: [[0, value]] }))),
      when: [{ prop, is: vm.types[prop] === 'boolean' ? v === 'true' : i }],
      duration: SWITCH_MS,
    }))]);
  }

  // Layer state ids: 0 entry, 1 any, 2 exit, then the animation states in order.
  const condition = ({ prop, is }: Cond) => {
    f.add('TransitionViewModelCondition', { opValue: 0 });
    const [bindable, key] = is === 'fired' ? ['BindablePropertyTrigger', K.trigger] as const
      : typeof is === 'boolean' ? ['BindablePropertyBoolean', K.bool] as const : ['BindablePropertyEnum', K.enum] as const;
    f.add(bindable);
    f.add('DataBindContext', { propertyKey: key, sourcePathIds: path(vm.id, vm.P[prop]!) });
    f.add('TransitionPropertyViewModelComparator');
    if (is === 'fired') f.add('TransitionValueTriggerComparator');
    else if (typeof is === 'boolean') f.add('TransitionValueBooleanComparator', { value: is });
    else f.add('TransitionValueEnumComparator', { value: is });
  };
  f.add('StateMachine', { name: 'SM' });
  for (const [name, states] of layers) {
    f.add('StateMachineLayer', { name });
    f.add('EntryState');
    if (name === 'life') f.add('StateTransition', { stateToId: 3 });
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
}
