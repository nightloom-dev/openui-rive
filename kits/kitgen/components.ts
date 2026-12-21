// Demo components for the host's custom component path: one artboard each, self-contained (no kit tokens).
// A press on a part writes a number into the view model through a listener (BindablePropertyNumber with a
// to-source bind + ListenerViewModelChange), the look follows the view model through range converters.
import { fileURLToPath } from 'node:url';
import { path, RivFile, defs } from './riv.ts';

const TO_SOURCE = 1;
const OPACITY = defs.LayoutComponent.props.opacity[0];
const FRAC = defs.LayoutComponent.props.fractionalWidth[0];
const TEXT = defs.TextValueRun.props.text[0];
const NUMBER = defs.BindablePropertyNumber.props.propertyValue[0];
// The components carry their own dark panel (no kit tokens reach them), so they read the same on every kit.
const PAPER = 0xff1c1e24;
const EDGE = 0xff343844;
const INK = 0xfff2f3f5;
const MUTED = 0xff8b90a0;
const GOLD = 0xfff5b301;
const BLUE = 0xff4c8dff;
const TILE = 0xff252830;
const CLEAR = 0x00000000;
const FILL = { layoutWidthScaleType: 1, layoutHeightScaleType: 1 };
const pad = (n: number) => Object.fromEntries(['Left', 'Right', 'Top', 'Bottom'].flatMap((s) => [[`padding${s}`, n],
  [`padding${s}UnitsValue`, 1]]));
const gap = (n: number) => ({ gapHorizontal: n, gapHorizontalUnitsValue: 1 });

/** Artboard coordinates (x, y) of the center of each press target, in the order of the values they write. Valid at the
 * natural size only (the host keeps it and scales the artboard): Rating stars are 28 px boxes 32 px apart after a
 * 96 px caption; Gauge zones are 32 px tiles 36 px apart at y 70..108. */
export const RATING = { width: 288, height: 48, values: [1, 2, 3, 4, 5],
  centers: [1, 2, 3, 4, 5].map((i) => [134 + 32 * (i - 1), 24] as const) };
export const GAUGE = { width: 200, height: 120, values: [0, 25, 50, 75, 100],
  centers: [0, 1, 2, 3, 4].map((i) => [28 + 36 * i, 89] as const) };

export const MASCOT = { width: 96, height: 72, moods: ['idle', 'happy', 'alert', 'thinking'] };
const MOOD_COLORS = [0xff4c8dff, 0xff3ccf7a, 0xffff5a5f, 0xfff5b301];
type Line = [number, number][];
const dot = (x: number, y: number, h = 2): Line => [[x, y - h / 2], [x, y + h / 2]];
// Eyes and mouth of each mood, stroked lines on a face of radius 23 centered at 0, 0 (thinking's mouth is three
// dots of their own).
const FACES: Record<string, Line[]> = {
  idle: [dot(-8, -4), dot(8, -4), [[-7, 8], [7, 8]]],
  happy: [[[-11, -3], [-8, -7], [-5, -3]], [[5, -3], [8, -7], [11, -3]],
    [-9, -6, -3, 0, 3, 6, 9].map((x) => [x, Math.round((5 + 5 * (1 - (x / 9) ** 2)) * 100) / 100])],
  alert: [dot(-8, -4, 6), dot(8, -4, 6), [[-12, -11], [-5, -13]], [[5, -13], [12, -11]],
    [0, 1, 2, 3, 4, 5, 6, 7, 8].map((k) => [Math.round(Math.sin(k * Math.PI / 4) * 350) / 100,
      9 + Math.round(Math.cos(k * Math.PI / 4) * 350) / 100])],
  thinking: [dot(-4, -8), dot(10, -8), [[-12, -12], [-6, -14]]],
};

/** The shape of `Partial<CustomComponentSpec>` (src/contracts): the host merges it into what it reads from the .riv. */
type Sidecar = { name: string; artboard: string; description: string; aspectRatio: number; defaultHeight: number;
  props: { name: string; type: 'number' | 'string' | 'boolean' | 'enum'; enumValues?: string[]; bindable?: true;
    defaultValue: number | string | boolean; description: string }[];
  events: string[] };
export type Component = { riv: Uint8Array; sidecar: Sidecar };

/** Shared by both: a file with the font, one view model `name` with the given props and its default instance. */
type PropDef = [string, 'number' | 'string' | 'boolean' | 'enum', number | string | boolean];
function begin(font: Uint8Array, name: string, props: PropDef[], enumValues: string[] = []) {
  const f = new RivFile();
  f.add('Backboard');
  const fontId = f.add('FontAsset', { name: 'NotoSans', assetId: 0 });
  f.add('FileAssetContents', { bytes: font });
  const vm = f.add('ViewModel', { name });
  const P: Record<string, number> = {};
  const enumId = enumValues.length ? f.add('DataEnumCustom', { name: `${name}Mood` }) : 0;
  for (const key of enumValues) f.add('DataEnumValue', { key });
  const vmProp = { number: 'ViewModelPropertyNumber', string: 'ViewModelPropertyString',
    boolean: 'ViewModelPropertyBoolean' } as const;
  for (const [n, t] of props) {
    P[n] = t === 'enum' ? f.add('ViewModelPropertyEnumCustom', { name: n, enumId }) : f.add(vmProp[t], { name: n });
  }
  return { f, fontId, vm, P };
}

type Ctx = ReturnType<typeof begin>;

function instance({ f, vm, P }: Ctx, props: PropDef[]) {
  f.add('ViewModelInstance', { name: 'Default', viewModelId: vm });
  for (const [n, t, v] of props) {
    if (t === 'number') f.add('ViewModelInstanceNumber', { viewModelPropertyId: P[n]!, propertyValue: v as number });
    else if (t === 'boolean') f.add('ViewModelInstanceBoolean', { viewModelPropertyId: P[n]!, propertyValue: v as boolean });
    else if (t === 'enum') f.add('ViewModelInstanceEnum', { viewModelPropertyId: P[n]!, propertyValue: v as number });
    else f.add('ViewModelInstanceString', { viewModelPropertyId: P[n]!, propertyValue: v as string });
  }
}

const layout = ({ f }: Ctx, name: string, parentId: number, style = {}, props = {}, bind?: () => void) => {
  const id = f.add('LayoutComponent', { name, parentId, styleId: f.peek('slot') + 1, ...props });
  bind?.(); // a bind belongs to the object before it, so before the style
  f.add('LayoutComponentStyle', { parentId: id, ...style });
  return id;
};

const fill = ({ f }: Ctx, parentId: number, colorValue: number) =>
  f.add('SolidColor', { parentId: f.add('Fill', { parentId }), colorValue });

const stroke = ({ f }: Ctx, parentId: number, colorValue: number, thickness = 1) =>
  f.add('SolidColor', { parentId: f.add('Stroke', { parentId, thickness, cap: 1, join: 1 }), colorValue });

/** One line of text in `parentId` (no wrap, an ellipsis past the edge): runs of [text, size, color, bound property,
 * converter], one style each; a run with a property shows it (a number through its converter). */
function text(c: Ctx, parentId: number, name: string, runs: [string, number, number, string?, number?][], align = 0) {
  const { f, fontId, vm, P } = c;
  const box = f.add('Text', { name, parentId, alignValue: align, verticalAlignValue: 2, wrapValue: 1, overflowValue: 3 });
  const styles = runs.map(([, size, color]) => {
    const style = f.add('TextStylePaint', { parentId: box, fontSize: size, lineHeight: Math.round(size * 1.3),
      fontAssetId: fontId });
    fill(c, style, color);
    return style;
  });
  runs.forEach(([value, , , prop, converterId], k) => {
    f.add('TextValueRun', { parentId: box, styleId: styles[k]!, text: value });
    if (prop) f.add('DataBindContext', { propertyKey: TEXT, converterId, sourcePathIds: path(vm, P[prop]!) });
  });
}

/** A five-pointed star of outer radius `r` centered in a `size` px box, as a Shape (paints go after it). A bound
 * opacity (`bind`) attaches to the Shape. */
function star(c: Ctx, parentId: number, size: number, r: number, bind?: () => void) {
  const shape = c.f.add('Shape', { parentId, x: size / 2, y: size / 2 + r * 0.06 });
  bind?.();
  const p = c.f.add('PointsPath', { parentId: shape, isClosed: true });
  for (let k = 0; k < 10; k++) {
    const a = -Math.PI / 2 + (k * Math.PI) / 5;
    const d = k % 2 ? r * 0.48 : r;
    c.f.add('StraightVertex', { parentId: p, x: Math.round(Math.cos(a) * d * 100) / 100,
      y: Math.round(Math.sin(a) * d * 100) / 100 });
  }
  return shape;
}

/** SM `SM`; a down on `target` writes `value` to the property `prop` (listeners go after the state machine). */
function writes(c: Ctx, target: number, prop: string, value: number) {
  const { f, vm, P } = c;
  f.add('StateMachineListenerSingle', { targetId: target, listenerTypeValue: 2 });
  f.add('BindablePropertyNumber', { propertyValue: value });
  f.add('DataBindContext', { propertyKey: NUMBER, flags: TO_SOURCE, sourcePathIds: path(vm, P[prop]!) });
  f.add('ListenerViewModelChange');
}

const range = ({ f }: Ctx, minInput: number, maxInput: number, minOutput: number, maxOutput: number) =>
  f.add('DataConverterRangeMapper', { flags: 1 | 2, minInput, maxInput, minOutput, maxOutput });

function rating(font: Uint8Array): Component {
  const props: [string, 'number' | 'string', number | string][] = [['rating', 'number', 0], ['label', 'string', 'Rating']];
  const c = begin(font, 'Rating', props);
  const { f, vm, P } = c;
  // The gold of star i shows from rating i (fades in from rating i - 1); below it the star is an outline.
  const lit = RATING.values.map((i) => range(c, i - 1, i, 0, 1));
  instance(c, props);
  const ab = f.add('Artboard', { name: 'Rating', width: RATING.width, height: RATING.height, styleId: 1, viewModelId: vm });
  f.add('LayoutComponentStyle', { parentId: ab });
  const root = layout(c, 'root', ab, { ...FILL, ...pad(12), ...gap(4), layoutAlignmentType: 3, cornerRadiusTL: 8,
    linkCornerRadius: true });
  fill(c, root, PAPER);
  stroke(c, root, EDGE);
  // The caption takes what the stars leave (96 px at the natural size), on one line.
  const caption = layout(c, 'label', root, { layoutWidthScaleType: 1, marginRight: 8, marginRightUnitsValue: 1 },
    { fractionalWidth: 1, height: 24 });
  text(c, caption, 'label', [['Rating', 14, INK, 'label']]);
  const stars = RATING.values.map((i) => {
    const box = layout(c, `star${i}`, root, {}, { width: 28, height: 28 });
    fill(c, box, CLEAR); // the press target is the whole box
    stroke(c, star(c, box, 28, 12), 0xff5d6272, 1.5);
    const gold = star(c, box, 28, 12, () =>
      f.add('DataBindContext', { propertyKey: OPACITY, converterId: lit[i - 1]!, sourcePathIds: path(vm, P.rating!) }));
    fill(c, gold, GOLD);
    stroke(c, gold, GOLD, 1.5);
    return box;
  });
  f.add('StateMachine', { name: 'SM' });
  stars.forEach((box, k) => writes(c, box, 'rating', RATING.values[k]!));
  return { riv: f.bytes(), sidecar: { name: 'Rating', artboard: 'Rating',
    description: 'One-line caption and five stars that turn gold up to a score from 0 to 5; pressing star N sets the score to N.',
    aspectRatio: RATING.width / RATING.height, defaultHeight: RATING.height,
    props: [{ name: 'rating', type: 'number', bindable: true, defaultValue: 0, description: 'Score from 0 to 5; pressing a star writes it back.' },
      { name: 'label', type: 'string', defaultValue: 'Rating', description: 'Caption on one line to the left of the stars.' }],
    events: [] } };
}

// A horizontal done/rest bar, not a needle or an arc (b49.56): AC-31 checks the press write, not the shape.
// ponytail: an arc would be a TrimPath, as in the Arc primitive; no new types in riv.ts.
function gauge(font: Uint8Array): Component {
  const props: [string, 'number' | 'string', number | string][] = [['value', 'number', 0], ['label', 'string', 'Gauge'],
    ['unit', 'string', '%']];
  const c = begin(font, 'Gauge', props);
  const { f, vm, P } = c;
  const done = range(c, 0, 100, 0, 1);
  const rest = range(c, 0, 100, 1, 0);
  const shown = f.add('DataConverterToString', { flags: 1 });
  // The zone nearest the value lights (ties go up): zone v from v - 12.5 (up) to v + 12.5 (down), the end zones open.
  const step = 0.001;
  const lamp = GAUGE.values.map((v, k) => [
    k > 0 ? range(c, v - 12.5 - step, v - 12.5, 0, 1) : undefined,
    k < GAUGE.values.length - 1 ? range(c, v + 12.5 - step, v + 12.5, 1, 0) : undefined] as const);
  instance(c, props);
  const ab = f.add('Artboard', { name: 'Gauge', width: GAUGE.width, height: GAUGE.height, styleId: 1, viewModelId: vm });
  f.add('LayoutComponentStyle', { parentId: ab });
  const root = layout(c, 'root', ab, { ...FILL, ...pad(12), flexDirectionValue: 0, cornerRadiusTL: 8,
    linkCornerRadius: true });
  fill(c, root, PAPER);
  stroke(c, root, EDGE);
  const head = layout(c, 'head', root, { layoutWidthScaleType: 1, ...gap(8), layoutAlignmentType: 3 }, { height: 24 });
  text(c, layout(c, 'label', head, { layoutWidthScaleType: 1 }, { fractionalWidth: 1, height: 24 }), 'label',
    [['', 14, MUTED, 'label']]);
  // The value and its unit are two runs of one text: `40%`, no space between them.
  text(c, layout(c, 'reading', head, {}, { width: 84, height: 24 }), 'reading',
    [['0', 18, INK, 'value', shown], ['%', 14, MUTED, 'unit']], 1);
  const rail = layout(c, 'rail', root, { layoutWidthScaleType: 1, marginTop: 12, marginTopUnitsValue: 1,
    marginBottom: 14, marginBottomUnitsValue: 1 }, { height: 8 });
  for (const [name, converterId, color] of [['done', done, BLUE], ['rest', rest, EDGE]] as const) {
    const part = layout(c, name, rail, { layoutWidthScaleType: 1, layoutHeightScaleType: 1, cornerRadiusTL: 4,
      linkCornerRadius: true }, { fractionalWidth: 0 },
    () => f.add('DataBindContext', { propertyKey: FRAC, converterId, sourcePathIds: path(vm, P.value!) }));
    fill(c, part, color);
  }
  const zones = layout(c, 'zones', root, { layoutWidthScaleType: 1, ...gap(4) }, { height: 38 });
  const tile = { cornerRadiusTL: 6, linkCornerRadius: true };
  const bindOpacity = (converterId?: number) => converterId === undefined ? undefined : () =>
    f.add('DataBindContext', { propertyKey: OPACITY, converterId, sourcePathIds: path(vm, P.value!) });
  const hit = GAUGE.values.map((v, k) => {
    // A tile with its value; the lit copy (accent fill) is pulled over it by a negative margin and shown by two
    // nested opacities: the lower and the upper edge of the zone.
    const zone = layout(c, `zone${v}`, zones, { layoutWidthScaleType: 1, layoutHeightScaleType: 1, ...tile },
      { fractionalWidth: 1 });
    fill(c, zone, TILE);
    stroke(c, zone, EDGE);
    text(c, layout(c, `off${v}`, zone, { ...FILL }, { fractionalWidth: 1 }), `off${v}`, [[String(v), 13, MUTED]], 2);
    const [up, down] = lamp[k]!;
    const from = layout(c, `on${v}`, zone, { layoutHeightScaleType: 1, widthUnitsValue: 2, marginLeft: -100,
      marginLeftUnitsValue: 2 }, { width: 100 }, bindOpacity(up));
    const until = layout(c, `lit${v}`, from, { ...FILL, ...tile }, {}, bindOpacity(down));
    fill(c, until, BLUE);
    text(c, until, `lit${v}`, [[String(v), 13, 0xffffffff]], 2);
    return zone;
  });
  f.add('StateMachine', { name: 'SM' });
  hit.forEach((zone, k) => writes(c, zone, 'value', GAUGE.values[k]!));
  return { riv: f.bytes(), sidecar: { name: 'Gauge', artboard: 'Gauge',
    description: 'Horizontal gauge with a caption and the value with its unit (40%); five tiles 0, 25, 50, 75, 100 under the bar light the one nearest the value, pressing one sets it.',
    aspectRatio: GAUGE.width / GAUGE.height, defaultHeight: GAUGE.height,
    props: [{ name: 'value', type: 'number', bindable: true, defaultValue: 0, description: 'Reading from 0 to 100; pressing a zone writes it back.' },
      { name: 'label', type: 'string', defaultValue: 'Gauge', description: 'Caption above the bar.' },
      { name: 'unit', type: 'string', defaultValue: '%', description: 'Unit printed after the value, for example %.' }],
    events: [] } };
}

/** A face that follows `mood` (enum): its color, eyes and mouth per value; alert pulses, thinking's mouth is three
 * dots that light in turn (looping animations). A ring around it shows while `focusField` is true. The look is state
 * machine layers: any-state transitions on the VM value, one animation each. Nothing writes back. */
function mascot(font: Uint8Array): Component {
  const props: PropDef[] = [['mood', 'enum', 0], ['focusField', 'boolean', false]];
  const c = begin(font, 'StatusMascot', props, MASCOT.moods);
  const { f, vm, P } = c;
  instance(c, props);
  const ab = f.add('Artboard', { name: 'StatusMascot', width: MASCOT.width, height: MASCOT.height, styleId: 1,
    viewModelId: vm });
  f.add('LayoutComponentStyle', { parentId: ab });
  const root = layout(c, 'root', ab, { ...FILL, layoutAlignmentType: 4, cornerRadiusTL: 8, linkCornerRadius: true });
  fill(c, root, PAPER);
  stroke(c, root, EDGE);
  // Shapes are not laid out: they stand at the center of the 60 px box, which the root centers.
  const box = layout(c, 'stage', root, {}, { width: 60, height: 60 });
  const shape = (name: string, opacity: number) => f.add('Shape', { name, parentId: box, x: 30, y: 30, opacity });
  const circle = (parentId: number, d: number) =>
    f.add('Ellipse', { parentId, width: d, height: d, originX: 0.5, originY: 0.5 });
  const ring = shape('ring', 0);
  circle(ring, 56);
  stroke(c, ring, INK, 2);
  const lines = (name: string, opacity: number, paths: Line[]) => {
    const s = shape(name, opacity);
    for (const points of paths) {
      const p = f.add('PointsPath', { parentId: s });
      for (const [x, y] of points) f.add('StraightVertex', { parentId: p, x, y });
    }
    return s;
  };
  const features = MASCOT.moods.map((m, i) => lines(m, i ? 0 : 1, FACES[m]!));
  for (const s of features) stroke(c, s, PAPER, 3);
  const typing = [-6, 0, 6].map((x, k) => {
    const s = lines(`typing${k}`, 0, [dot(x, 8, 0.5)]);
    stroke(c, s, PAPER, 4);
    return s;
  });
  // Sibling shapes draw in reverse order: the face, added last, lies under its features.
  const face = shape('face', 1);
  circle(face, 46);
  const faceColor = fill(c, face, MOOD_COLORS[0]!);

  type Track = [object: number, key: number, field: 'KeyFrameColor' | 'KeyFrameDouble', frames: [number, number][]];
  const COLOR = defs.SolidColor.props.colorValue[0];
  const animation = (name: string, frames: number, tracks: Track[]) => {
    const anim = f.add('LinearAnimation', { name, fps: 60, duration: frames, loopValue: frames > 1 ? 1 : undefined });
    for (const [objectId, propertyKey, field, keys] of tracks) {
      f.add('KeyedObject', { objectId });
      f.add('KeyedProperty', { propertyKey });
      keys.forEach(([frame, value], k) =>
        f.add(field, { frame, value, ...(k < keys.length - 1 ? { interpolationType: 1 } : {}) }));
    }
    return anim;
  };
  const moodAnimation = (m: string, i: number) => {
    const color: Track = [faceColor, COLOR, 'KeyFrameColor', m === 'alert'
      ? [[0, MOOD_COLORS[i]!], [24, 0xffffa3a5], [48, MOOD_COLORS[i]!]] : [[0, MOOD_COLORS[i]!]]];
    const shown = features.map((s, k): Track => [s, OPACITY, 'KeyFrameDouble', [[0, k === i ? 1 : 0]]]);
    const dots = typing.map((s, k): Track => [s, OPACITY, 'KeyFrameDouble', m === 'thinking'
      ? [[0, 0.45], [8 + 12 * k, 1], [26 + 12 * k, 0.45], [60, 0.45]] : [[0, 0]]]);
    return animation(`mood-${m}`, m === 'alert' ? 48 : m === 'thinking' ? 60 : 1, [color, ...shown, ...dots]);
  };
  const layers: [string, number, string, number, number][] = [
    ...MASCOT.moods.map((m, i) => ['mood', moodAnimation(m, i), 'enum', i, i] as [string, number, string, number, number]),
    ...[0, 1].map((v) => ['focusField', animation(`focus-${v}`, 1, [[ring, OPACITY, 'KeyFrameDouble', [[0, v]]]]),
      'boolean', v, v] as [string, number, string, number, number])];
  f.add('StateMachine', { name: 'SM' });
  for (const prop of ['mood', 'focusField']) {
    const states = layers.filter(([p]) => p === prop);
    f.add('StateMachineLayer', { name: prop });
    f.add('EntryState');
    f.add('AnyState');
    for (const [, , type, is, i] of states) {
      f.add('StateTransition', { stateToId: 3 + i, duration: 120 });
      f.add('TransitionViewModelCondition', { opValue: 0 });
      f.add(type === 'enum' ? 'BindablePropertyEnum' : 'BindablePropertyBoolean');
      f.add('DataBindContext', { propertyKey: type === 'enum' ? defs.BindablePropertyEnum.props.propertyValue[0]
        : defs.BindablePropertyBoolean.props.propertyValue[0], sourcePathIds: path(vm, P[prop]!) });
      f.add('TransitionPropertyViewModelComparator');
      if (type === 'enum') f.add('TransitionValueEnumComparator', { value: is });
      else f.add('TransitionValueBooleanComparator', { value: Boolean(is) });
    }
    f.add('ExitState');
    for (const [, animationId] of states) f.add('AnimationState', { animationId });
  }
  return { riv: f.bytes(), sidecar: { name: 'StatusMascot',
    artboard: 'StatusMascot',
    description: 'Round face that shows a status: mood idle (calm, blue), happy (smiling, green), alert (wide-eyed, pulsing red) or thinking (eyes up, typing dots, amber); focusField lights a ring around it.',
    aspectRatio: MASCOT.width / MASCOT.height, defaultHeight: MASCOT.height,
    props: [{ name: 'mood', type: 'enum', enumValues: MASCOT.moods, defaultValue: 'idle', description: 'One of idle, happy, alert, thinking.' },
      { name: 'focusField', type: 'boolean', defaultValue: false, description: 'True while a form field has focus: lights the ring.' }],
    events: [] } };
}

/** Path (relative to kits/components/) → bytes: `<Name>.riv` and `<Name>.openui.json`. */
export function componentFiles(font: Uint8Array, dir: URL): Map<string, Uint8Array> {
  const files = new Map<string, Uint8Array>();
  for (const { riv, sidecar } of [rating(font), gauge(font), mascot(font)]) {
    files.set(fileURLToPath(new URL(`${sidecar.name}.riv`, dir)), riv);
    files.set(fileURLToPath(new URL(`${sidecar.name}.openui.json`, dir)),
      new TextEncoder().encode(`${JSON.stringify(sidecar, null, 2)}\n`));
  }
  return files;
}
