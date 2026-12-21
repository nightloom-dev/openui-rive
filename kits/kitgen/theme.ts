// The 21 KIT.md primitives on Rive Layouts, drawn in a Theme: every kit (themes.ts) is this code with other
// parameters. View models, their props and enum values
// are read from the KIT.md table (parseKitMd), so names cannot drift from the contract. Each primitive is drawn by its
// own function (primitives.ts), which a kit may replace (`Theme.draw`, kits/kitgen/kits/<kit>/).
import { readFileSync } from 'node:fs';
import { BACKDROPS, parseKitMd, SLIDER_TOKENS, sliderToken, STREAM_PHASES, TOKEN_FIELDS } from '../kit-lint.ts';
import type { KitOutput } from './button.ts';
import { context, DEFAULTS, fail, K, PILL, PRIMITIVES, runStyles, type Cond, type Key, type Look, type Theme, type Track,
  type Vm } from './draw.ts';
import { ICON_FONT } from './icons.ts';
import { checkCoverage, fontMetrics, withMono, type TextStyle } from './metrics.ts';
import { DRAW } from './primitives.ts';
import { defs, manifest, path, RivFile } from './riv.ts';

export { clear, PILL, type Theme } from './draw.ts';

export const TEXT_STYLES: Record<string, TextStyle> = {
  h1: { size: 32, lineHeight: 40 }, h2: { size: 24, lineHeight: 32 }, h3: { size: 20, lineHeight: 28 },
  body: { size: 16, lineHeight: 24 }, caption: { size: 12, lineHeight: 16 }, label: { size: 14, lineHeight: 20 },
  code: { size: 14, lineHeight: 20 },
};

/** Toggle look shared by the themes: track width, track radius, track padding, mark size, mark radius. */
export const TOGGLES: Theme['toggles'] = { checkbox: [16, 3, 4, 8, 1.5], radio: [16, PILL, 5, 6, PILL], switch: [28, PILL, 2, 12, PILL] };

const FPS = 60;
/** Artboards with `reveal` (0..1, the host's reveal progress): text and cards. */
const REVEALS = ['Text', 'Surface'];
/** Length of the `patched` flash in frames, and the opacity it dips to. */
const FLASH = 14;
const FLASH_DIP = 0.55;

export function themeKit(th: Theme, font: Uint8Array, mono?: Uint8Array): KitOutput {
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
  let metrics = fontMetrics(font, fontName, { ...th.type, ...runStyles(th) });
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
  const spec = (name: string) => kit[name] ?? fail(`KIT.md has no ${name}`);
  const enumName = (name: string, prop: string) => (prop === 'tone' ? 'Tone' : name + prop[0]!.toUpperCase() + prop.slice(1));
  const enums = new Map<string, number>();
  for (const name of PRIMITIVES) {
    for (const [prop, values] of Object.entries(spec(name).enums)) {
      if (enums.has(enumName(name, prop))) continue;
      enums.set(enumName(name, prop), f.add('DataEnumCustom', { name: enumName(name, prop) }));
      for (const key of values) f.add('DataEnumValue', { key });
    }
  }
  // Global `Stream` (KIT.md): the phase enum comes with the other enums, before the view models.
  const phaseEnum = f.add('DataEnumCustom', { name: 'StreamPhase' });
  for (const key of STREAM_PHASES) f.add('DataEnumValue', { key });
  const backdropEnum = th.backdrop && f.add('DataEnumCustom', { name: 'Backdrop' });
  if (th.backdrop) for (const key of BACKDROPS) f.add('DataEnumValue', { key });
  const vms = new Map<string, Vm>();
  for (const name of PRIMITIVES) {
    const types: Record<string, string> = { ...spec(name).props,
      ...(spec(name).interactive ? { hover: 'boolean', pressed: 'boolean', focused: 'boolean', disabled: 'boolean' } : {}),
      enter: 'trigger', exit: 'trigger', patched: 'trigger', ...(REVEALS.includes(name) ? { reveal: 'number' } : {}),
      ...(name === 'Surface' ? { pulse: 'trigger' } : {}), // the host's impulses (KIT.md); a kit may not answer
      ...(name === 'Slider' ? { bent: 'boolean' } : {}) }; // the host draws the Slider bent (KIT.md); a kit may not answer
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
  const colorProps = (['bg', 'backdropInk'] as const).flatMap((name) => th[name] === undefined ? [] : [{ id: f.add('ViewModelPropertyColor', { name }), value: th[name] }]);
  const backdropProp = th.backdrop && f.add('ViewModelPropertyEnumCustom', { name: 'backdrop', enumId: backdropEnum });
  const chartStyle = (['chartArea', 'chartGrid'] as const).flatMap((name) => (th[name] ? [[f.add('ViewModelPropertyString', { name }), th[name]] as const] : []));
  const chartStroke = (['chartLine', 'chartGlow'] as const).flatMap((name) => (th[name] ? [[f.add('ViewModelPropertyNumber', { name }), th[name]] as const] : []));
  const { slider } = th;
  const sliderProps = slider ? Object.entries(SLIDER_TOKENS).map(([k, type]) => [type,
    f.add(type === 'color' ? 'ViewModelPropertyColor' : 'ViewModelPropertyNumber', { name: sliderToken(k) }),
    slider[k as keyof typeof slider]] as const) : [];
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
  for (const { id, value } of colorProps) f.add('ViewModelInstanceColor', { viewModelPropertyId: id, propertyValue: value });
  if (backdropProp) f.add('ViewModelInstanceEnum', { viewModelPropertyId: backdropProp, propertyValue: BACKDROPS.indexOf(th.backdrop!) });
  for (const [viewModelPropertyId, propertyValue] of chartStyle) f.add('ViewModelInstanceString', { viewModelPropertyId, propertyValue });
  for (const [viewModelPropertyId, propertyValue] of chartStroke) f.add('ViewModelInstanceNumber', { viewModelPropertyId, propertyValue });
  for (const [type, viewModelPropertyId, propertyValue] of sliderProps) {
    f.add(type === 'color' ? 'ViewModelInstanceColor' : 'ViewModelInstanceNumber', { viewModelPropertyId, propertyValue });
  }

  const c = context(th, f, { font: fontId, mono: monoId, icons: iconFontId, tokens: tokensVm, T, percent, clamped,
    flipped, holeSize, countUp }, vms, kit);
  for (const name of PRIMITIVES) {
    const look = (th.draw?.[name] ?? DRAW[name])(c);
    if (c.current !== name) fail(`the drawing of ${name} made the artboard ${c.current || 'none'} last`);
    const ease = f.add('CubicEaseInterpolator', { x1, y1, x2, y2 });
    stateMachine(f, c.ab, c.vm, look, ease, spec(name).enums, th.motion);
  }

  return { riv: f.bytes(), manifest: manifest(f), metrics };
}

const PROPERTY: Record<string, 'ViewModelPropertyString' | 'ViewModelPropertyNumber' | 'ViewModelPropertyBoolean'
  | 'ViewModelPropertyTrigger' | 'ViewModelPropertyAssetImage'> = { string: 'ViewModelPropertyString',
  number: 'ViewModelPropertyNumber', boolean: 'ViewModelPropertyBoolean', trigger: 'ViewModelPropertyTrigger',
  image: 'ViewModelPropertyAssetImage' };

/**
 * Animations, then the SM: layer `life` fades `root` in on `enter` (or plays the look's enter variants) and out on
 * `exit`, along the theme's curves; `loop` plays the look's loop; one layer per switch prop jumps to the state of the
 * prop's current value (any-state transitions).
 */
function stateMachine(f: RivFile, ab: number, vm: Vm,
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

  // Frames until the last key of `tracks`, at least `min`.
  const until = (min: number, tracks: Track[]) => Math.max(min, ...tracks.flatMap((t) => t.frames.map(([frame]) => frame)));
  const enters = look.enter ?? [[[], []]];
  const life: State[] = [{ anim: animation('shown', 1, [opacity([0, 1])]) }];
  enters.forEach(([when, tracks], i) => life.push({
    anim: animation(`enter${i}`, until(m.enter, tracks), [opacity(...m.fade), ...tracks]),
    when: [{ prop: 'enter', is: 'fired' }, ...when], then: 0 }));
  life.push({ anim: animation('exit', m.exit, [opacity(...m.fadeOut)]), when: [{ prop: 'exit', is: 'fired' }] });
  layers.push(['life', life]);
  // `patched`: a short dip of the artboard's opacity, not the root's: `life` owns the root's opacity, so a flash
  // there would cover an enter and bring an exiting node back.
  const dip: Track = { object: ab, key: K.opacity, field: 'double',
    frames: [[0, 1], [FLASH / 2, FLASH_DIP], [FLASH, 1]] };
  layers.push(['patch', [{ anim: animation('idle', 1, []) },
    { anim: animation('patched', until(FLASH, look.patched ?? []), [dip, ...(look.patched ?? [])]),
      when: [{ prop: 'patched', is: 'fired' }], then: 0 }]]);
  if (look.pulse) {
    const frames = Math.max(...look.pulse.flatMap((t) => t.frames.map(([frame]) => frame)));
    layers.push(['pulse', [{ anim: animation('idle', 1, []) },
      { anim: animation('pulse', frames, look.pulse), when: [{ prop: 'pulse', is: 'fired' }], then: 0 }]]);
  }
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
