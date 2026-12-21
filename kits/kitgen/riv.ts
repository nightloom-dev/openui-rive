// Binary .riv writer. Format and keys: rive-runtime d729d2a3 (pinned by @rive-app/webgl2-advanced 2.60.0):
// include/rive/runtime_header.hpp, src/importers/runtime_object_reader.cpp, include/rive/generated/**/*_base.hpp.
// File = "RIVE", varuint major, varuint minor, varuint fileId, property ToC (varuint keys, 0, 2-bit field types),
// then objects: varuint typeKey, (varuint propertyKey, value)*, 0.
// `defs` is checked against the headers by check-keys.ts (README.md).

import type { Manifest } from '../kit-lint.ts';

export const FORMAT = { major: 7, minor: 6 } as const;
/** Fill.fillRule clockwise: the only rule a Fill with a Feather is drawn by (see `defs.Fill`). */
export const CLOCKWISE = 2;

type Field = 'uint' | 'double' | 'string' | 'bytes' | 'bool' | 'color';
type Value = number | string | boolean | Uint8Array;
/**
 * Id spaces. An object with `id` takes the next index of that space; objects with `resets` start those spaces at 0
 * first. `slot` is the artboard object list (File::readObjects, claimsArtboardSlot): the artboard is 0, then every
 * Component and KeyFrameInterpolator after it. Ids written into the file (parentId, styleId, animationId, ...)
 * are these indices.
 */
type Space = 'slot' | 'asset' | 'enum' | 'enumValue' | 'converter' | 'viewModel' | 'vmProperty' | 'animation' | 'state';
/** `refs`: id properties → the kinds they may point at (checkRefs). */
type Def = { type: number; props: Record<string, readonly [number, Field]>; id?: Space; resets?: readonly Space[];
  vmType?: string; refs?: Record<string, readonly string[]> };

const component = { name: [4, 'string'], parentId: [5, 'uint'] } as const;
const node = { ...component, x: [13, 'double'], y: [14, 'double'], rotation: [15, 'double'],
  scaleX: [16, 'double'], scaleY: [17, 'double'], opacity: [18, 'double'] } as const;
// fractionalWidth: flex grow and shrink of a layout whose width fills a row.
const layoutComponent = { ...node, clip: [196, 'bool'], width: [7, 'double'], height: [8, 'double'],
  styleId: [494, 'uint'], fractionalWidth: [706, 'double'] } as const;
const vmComponent = { name: [557, 'string'] } as const;
const vmValue = { viewModelPropertyId: [554, 'uint'] } as const;
const dataBind = { propertyKey: [586, 'uint'], flags: [587, 'uint'], sourcePathIds: [588, 'bytes'] } as const;
const animation = { name: [55, 'string'] } as const;
// interpolationType: 0 hold, 1 linear, 2 cubic through interpolatorId (a KeyFrameInterpolator's slot).
const keyFrame = { frame: [67, 'uint'], interpolationType: [68, 'uint'], interpolatorId: [69, 'uint'] } as const;
const slot = 'slot' as const;
const vmProperty = 'vmProperty' as const;
const state = 'state' as const;
const LAYOUTS = ['Artboard', 'LayoutComponent'];
const inLayout = { parentId: LAYOUTS };
const inText = { parentId: ['Text'] };
const paint = { parentId: [...LAYOUTS, 'TextStylePaint', 'Shape'] };
const vmValueOf = (kind: string) => ({ viewModelPropertyId: [kind] });
const INTERPOLATORS = ['CubicEaseInterpolator'];
const eased = { interpolatorId: INTERPOLATORS };
const CONVERTERS = ['DataConverterOperationValue', 'DataConverterRangeMapper', 'DataConverterToString',
  'DataConverterInterpolator', 'DataConverterGroup'];

export const defs = {
  Backboard: { type: 23, props: {} },
  FontAsset: { type: 141, props: { name: [203, 'string'], assetId: [204, 'uint'] }, id: 'asset' },
  FileAssetContents: { type: 106, props: { bytes: [212, 'bytes'] } },
  DataEnumCustom: { type: 438, props: { name: [572, 'string'] }, id: 'enum', resets: ['enumValue'] },
  DataEnumValue: { type: 445, props: { key: [578, 'string'] }, id: 'enumValue' },
  // View models go before the artboards.
  // viewModelType 2 = global (view_model_type.hpp).
  ViewModel: { type: 435, props: { ...vmComponent, viewModelType: [981, 'uint'] }, id: 'viewModel',
    resets: [vmProperty] },
  ViewModelPropertyBoolean: { type: 448, props: vmComponent, id: vmProperty, vmType: 'boolean' },
  ViewModelPropertyString: { type: 443, props: vmComponent, id: vmProperty, vmType: 'string' },
  ViewModelPropertyNumber: { type: 431, props: vmComponent, id: vmProperty, vmType: 'number' },
  ViewModelPropertyColor: { type: 440, props: vmComponent, id: vmProperty, vmType: 'color' },
  ViewModelPropertyTrigger: { type: 502, props: vmComponent, id: vmProperty, vmType: 'trigger' },
  ViewModelPropertyAssetImage: { type: 585, props: vmComponent, id: vmProperty, vmType: 'image' },
  ViewModelPropertyEnumCustom: { type: 439, props: { ...vmComponent, enumId: [574, 'uint'] }, id: vmProperty,
    vmType: 'enum', refs: { enumId: ['DataEnumCustom'] } },
  // operationType 2 = multiply (arithmetic_operation.hpp). File level, before the artboards; binds name it by index.
  DataConverterOperationValue: { type: 500, props: { operationType: [682, 'uint'], operationValue: [681, 'double'] },
    id: 'converter' },
  // Maps [minInput, maxInput] linearly to [minOutput, maxOutput]; flags 1 | 2 clamp the input to that range.
  DataConverterRangeMapper: { type: 519, props: { flags: [715, 'uint'], minInput: [716, 'double'],
    maxInput: [717, 'double'], minOutput: [718, 'double'], maxOutput: [719, 'double'] }, id: 'converter' },
  // Number to text: flags 1 rounds to `decimals` places (data_converter_to_string_flags.hpp).
  DataConverterToString: { type: 490, props: { flags: [764, 'uint'], decimals: [765, 'uint'] }, id: 'converter' },
  // Eases a new value in over `duration` seconds; interpolatorId: index among the file level KeyFrameInterpolators
  // (the ones before the first artboard, BackboardImporter::addInterpolator).
  DataConverterInterpolator: { type: 534, props: { duration: [756, 'double'], interpolatorId: [758, 'uint'] },
    id: 'converter' },
  // Runs the converters of the DataConverterGroupItems that follow it, in order.
  DataConverterGroup: { type: 499, props: {}, id: 'converter' },
  DataConverterGroupItem: { type: 498, props: { converterId: [679, 'uint'] }, refs: { converterId: CONVERTERS } },
  // Instances are Components: inside an artboard they would take its slots, so they too go before the artboards.
  // Values name a property of the view model of the instance they follow.
  ViewModelInstance: { type: 437, props: { ...component, viewModelId: [566, 'uint'] }, id: slot,
    refs: { viewModelId: ['ViewModel'] } },
  ViewModelInstanceBoolean: { type: 449, props: { ...vmValue, propertyValue: [593, 'bool'] }, id: slot,
    refs: vmValueOf('ViewModelPropertyBoolean') },
  ViewModelInstanceString: { type: 433, props: { ...vmValue, propertyValue: [561, 'string'] }, id: slot,
    refs: vmValueOf('ViewModelPropertyString') },
  ViewModelInstanceNumber: { type: 442, props: { ...vmValue, propertyValue: [575, 'double'] }, id: slot,
    refs: vmValueOf('ViewModelPropertyNumber') },
  ViewModelInstanceColor: { type: 426, props: { ...vmValue, propertyValue: [555, 'color'] }, id: slot,
    refs: vmValueOf('ViewModelPropertyColor') },
  ViewModelInstanceTrigger: { type: 501, props: vmValue, id: slot, refs: vmValueOf('ViewModelPropertyTrigger') },
  ViewModelInstanceEnum: { type: 432, props: { ...vmValue, propertyValue: [560, 'uint'] }, id: slot,
    refs: vmValueOf('ViewModelPropertyEnumCustom') },
  // No propertyValue (a file asset index): the host sets the image (ViewModelInstanceAssetImage.value).
  ViewModelInstanceAssetImage: { type: 587, props: vmValue, id: slot, refs: vmValueOf('ViewModelPropertyAssetImage') },

  Artboard: { type: 1, props: { ...layoutComponent, originX: [11, 'double'], originY: [12, 'double'],
    defaultStateMachineId: [236, 'uint'], viewModelId: [583, 'uint'] }, id: slot, resets: [slot, 'animation'],
    refs: { styleId: ['LayoutComponentStyle'], viewModelId: ['ViewModel'] } },
  LayoutComponent: { type: 409, props: layoutComponent, id: slot,
    refs: { ...inLayout, styleId: ['LayoutComponentStyle'] } },
  // Units (Yoga): 1 points, 2 percent, 3 auto. Scale types: 0 fixed, 1 fill, 2 hug. Alignment: 4 center (layout_enums.hpp).
  // flexDirectionValue: 0 column, 2 row (default). intrinsicallySizedValue: hug axes measure their content.
  // displayValue: 0 flex, 1 none (Yoga display).
  LayoutComponentStyle: { type: 420, props: { ...component, flexDirectionValue: [598, 'uint'],
    intrinsicallySizedValue: [606, 'bool'], displayValue: [596, 'uint'], aspectRatio: [524, 'double'],
    maxWidth: [500, 'double'], minWidth: [502, 'double'], minWidthUnitsValue: [627, 'uint'],
    maxHeight: [501, 'double'], maxWidthUnitsValue: [629, 'uint'], maxHeightUnitsValue: [630, 'uint'],
    marginLeft: [508, 'double'], marginRight: [509, 'double'], marginTop: [510, 'double'],
    marginBottom: [511, 'double'], marginLeftUnitsValue: [613, 'uint'], marginRightUnitsValue: [614, 'uint'],
    marginTopUnitsValue: [615, 'uint'], marginBottomUnitsValue: [616, 'uint'],
    layoutAlignmentType: [632, 'uint'], paddingLeft: [512, 'double'], paddingRight: [513, 'double'],
    paddingTop: [514, 'double'], paddingBottom: [515, 'double'], gapHorizontal: [498, 'double'],
    // Units of padding and gap default to 0, undefined: Yoga ignores the value until they are set (1 points).
    paddingLeftUnitsValue: [617, 'uint'], paddingRightUnitsValue: [618, 'uint'], paddingTopUnitsValue: [619, 'uint'],
    paddingBottomUnitsValue: [620, 'uint'], gapHorizontalUnitsValue: [625, 'uint'],
    widthUnitsValue: [607, 'uint'], heightUnitsValue: [608, 'uint'], layoutWidthScaleType: [655, 'uint'],
    layoutHeightScaleType: [656, 'uint'], linkCornerRadius: [639, 'bool'], cornerRadiusTL: [640, 'double'],
    cornerRadiusTR: [641, 'double'], cornerRadiusBL: [642, 'double'], cornerRadiusBR: [643, 'double'] }, id: slot,
    refs: inLayout },
  // fillRule: 0 non-zero, 1 even-odd, 2 clockwise. The webgl2 renderer (2.60, GPU and SwiftShader alike) draws a Fill
  // with a Feather only by the clockwise rule and drops it silently by the others; check() refuses that.
  Fill: { type: 20, props: { ...component, fillRule: [40, 'uint'] }, id: slot, refs: paint },
  // cap and join: 0 butt/miter, 1 round (stroke_cap.hpp, stroke_join.hpp).
  Stroke: { type: 24, props: { ...component, thickness: [47, 'double'], cap: [48, 'uint'], join: [49, 'uint'] },
    id: slot, refs: paint },
  // A drawn path: a Shape holds paints and PointsPaths, a PointsPath holds StraightVertexes (the Select chevron).
  Shape: { type: 3, props: node, id: slot, refs: inLayout },
  PointsPath: { type: 16, props: { ...node, isClosed: [32, 'bool'] }, id: slot, refs: { parentId: ['Shape'] } },
  StraightVertex: { type: 5, props: { ...component, x: [24, 'double'], y: [25, 'double'] }, id: slot,
    refs: { parentId: ['PointsPath'] } },
  // Rectangle and Ellipse are parametric paths of a Shape: width and height, origin 0..1 (0.5 = centered on the Shape).
  // Corner radii (Rectangle) apply per corner when linkCornerRadius is false (the TL value is for all when true).
  Rectangle: { type: 7, props: { ...node, width: [20, 'double'], height: [21, 'double'], originX: [123, 'double'],
    originY: [124, 'double'], linkCornerRadius: [164, 'bool'], cornerRadiusTL: [31, 'double'],
    cornerRadiusTR: [161, 'double'], cornerRadiusBL: [162, 'double'], cornerRadiusBR: [163, 'double'] }, id: slot,
    refs: { parentId: ['Shape'] } },
  Ellipse: { type: 4, props: { ...node, width: [20, 'double'], height: [21, 'double'], originX: [123, 'double'],
    originY: [124, 'double'] }, id: slot, refs: { parentId: ['Shape'] } },
  // A gradient replaces the SolidColor of a Fill or Stroke; GradientStops follow it. Points are in the Shape's space;
  // a RadialGradient is centered at start and reaches its edge at end.
  LinearGradient: { type: 22, props: { ...component, startX: [42, 'double'], startY: [33, 'double'],
    endX: [34, 'double'], endY: [35, 'double'], opacity: [46, 'double'] }, id: slot,
    refs: { parentId: ['Fill', 'Stroke'] } },
  RadialGradient: { type: 17, props: { ...component, startX: [42, 'double'], startY: [33, 'double'],
    endX: [34, 'double'], endY: [35, 'double'], opacity: [46, 'double'] }, id: slot,
    refs: { parentId: ['Fill', 'Stroke'] } },
  GradientStop: { type: 19, props: { ...component, colorValue: [38, 'color'], position: [39, 'double'] }, id: slot,
    refs: { parentId: ['LinearGradient', 'RadialGradient'] } },
  // A blur of its Fill or Stroke (shadow, glow). strength: blur in px; offsetX and offsetY move the blurred copy;
  // spaceValue 0 local, 1 world; inner (Fill only) blurs inside the shape instead of outside.
  Feather: { type: 533, props: { ...component, spaceValue: [748, 'uint'], strength: [749, 'double'],
    offsetX: [750, 'double'], offsetY: [751, 'double'], inner: [752, 'bool'] }, id: slot,
    refs: { parentId: ['Fill', 'Stroke'] } },
  // A dashed Stroke: the Dashes that follow (length, then gap, alternating) repeat along the path.
  DashPath: { type: 506, props: { ...component, offset: [690, 'double'], offsetIsPercentage: [691, 'bool'] }, id: slot,
    refs: { parentId: ['Stroke'] } },
  Dash: { type: 507, props: { ...component, length: [692, 'double'], lengthIsPercentage: [693, 'bool'] }, id: slot,
    refs: { parentId: ['DashPath'] } },
  // Clips what its parent draws (its siblings and their children) to the Shape `sourceId`; fillRule 0 non-zero,
  // 1 even-odd.
  ClippingShape: { type: 42, props: { ...component, sourceId: [92, 'uint'], fillRule: [93, 'uint'],
    isVisible: [94, 'bool'] }, id: slot, refs: { ...inLayout, sourceId: ['Shape'] } },
  // A stroke effect: draws only start..end (0..1) of its stroke's path; modeValue 1 sequential (trim_path.hpp).
  TrimPath: { type: 47, props: { ...component, start: [114, 'double'], end: [115, 'double'], offset: [116, 'double'],
    modeValue: [117, 'uint'] }, id: slot, refs: { parentId: ['Stroke'] } },
  SolidColor: { type: 18, props: { ...component, colorValue: [37, 'color'] }, id: slot,
    refs: { parentId: ['Fill', 'Stroke'] } },
  // align: 0 left, 1 right, 2 center. verticalAlign: 0 top, 1 bottom, 2 middle. sizing: 0 auto width, 1 auto height,
  // 2 fixed (text_engine.hpp).
  Text: { type: 134, props: { ...node, alignValue: [281, 'uint'], sizingValue: [284, 'uint'],
    overflowValue: [287, 'uint'], width: [285, 'double'], height: [286, 'double'],
    verticalAlignValue: [685, 'uint'], wrapValue: [683, 'uint'] }, id: slot, refs: inLayout },
  // Drawn from the image the VM sets (no file asset); in a layout, sized to it by `fit` (2 cover, image.hpp).
  Image: { type: 100, props: { ...node, assetId: [206, 'uint'], originX: [380, 'double'], originY: [381, 'double'],
    fit: [974, 'uint'] }, id: slot, refs: inLayout },
  // lineHeight in px; -1 (default) derives it from the font.
  TextStylePaint: { type: 137, props: { ...component, fontSize: [274, 'double'], lineHeight: [370, 'double'],
    fontAssetId: [279, 'uint'] }, id: slot, refs: { ...inText, fontAssetId: ['FontAsset'] } },
  TextValueRun: { type: 135, props: { ...component, styleId: [272, 'uint'], text: [268, 'string'] }, id: slot,
    refs: { ...inText, styleId: ['TextStylePaint'] } },
  // Binds the last object before it that is not a DataBindContext (File::read, lastBindableObject).
  // Flags 0 = source (view model) to target, 1 = target to source. converterId: index of a file level converter.
  DataBindContext: { type: 447, props: { ...dataBind, converterId: [660, 'uint'] },
    refs: { converterId: CONVERTERS } },
  BindablePropertyBoolean: { type: 472, props: { propertyValue: [634, 'bool'] } },
  // propertyValue is a double (bindable_property_number_base.hpp: typeKey 473, propertyValue 636).
  BindablePropertyNumber: { type: 473, props: { propertyValue: [636, 'double'] } },
  BindablePropertyString: { type: 471, props: { propertyValue: [635, 'string'] } },
  BindablePropertyEnum: { type: 474, props: { propertyValue: [637, 'uint'] } },
  BindablePropertyTrigger: { type: 503, props: { propertyValue: [686, 'uint'] } },

  LinearAnimation: { type: 31, props: { ...animation, fps: [56, 'uint'], duration: [57, 'uint'],
    loopValue: [59, 'uint'] }, id: 'animation' },
  // Keys a property of the object it names; the keyframes after the KeyedProperty must match its field type.
  KeyedObject: { type: 25, props: { objectId: [51, 'uint'] }, refs: { objectId: [] } },
  KeyedProperty: { type: 26, props: { propertyKey: [53, 'uint'] } },
  KeyFrameColor: { type: 37, props: { ...keyFrame, value: [88, 'color'] }, refs: eased },
  KeyFrameDouble: { type: 30, props: { ...keyFrame, value: [70, 'double'] }, refs: eased },
  KeyFrameUint: { type: 450, props: { ...keyFrame, value: [631, 'uint'] }, refs: eased },
  CubicEaseInterpolator: { type: 28, props: { x1: [63, 'double'], y1: [64, 'double'], x2: [65, 'double'],
    y2: [66, 'double'] }, id: slot },

  StateMachine: { type: 53, props: animation },
  StateMachineLayer: { type: 57, props: { name: [138, 'string'] }, resets: [state] },
  EntryState: { type: 63, props: {}, id: state },
  AnyState: { type: 62, props: {}, id: state },
  ExitState: { type: 64, props: {}, id: state },
  AnimationState: { type: 61, props: { animationId: [149, 'uint'] }, id: state,
    refs: { animationId: ['LinearAnimation'] } },
  // Follows its source state. Flags: 4 enable exit time, 8 exit time is a percentage. duration in ms.
  StateTransition: { type: 65, props: { stateToId: [151, 'uint'], flags: [152, 'uint'], duration: [158, 'uint'],
    exitTime: [160, 'uint'] }, refs: { stateToId: ['AnimationState', 'ExitState'] } },
  // Op 0 equal, 1 not equal. Then two comparators (left, right) follow it.
  TransitionViewModelCondition: { type: 482, props: { opValue: [650, 'uint'] } },
  // Left side: the view model value bound to the BindableProperty written before it.
  TransitionPropertyViewModelComparator: { type: 479, props: {} },
  TransitionValueBooleanComparator: { type: 481, props: { value: [647, 'bool'] } },
  TransitionValueStringComparator: { type: 486, props: { value: [654, 'string'] } },
  // value: index of the enum value.
  TransitionValueEnumComparator: { type: 485, props: { value: [653, 'uint'] } },
  // With a trigger on the left: true once per fire.
  TransitionValueTriggerComparator: { type: 505, props: { value: [689, 'uint'] } },
  // listenerTypeValue: 0 enter, 1 exit, 2 down, 3 up (listener_type.hpp). Actions follow it.
  StateMachineListenerSingle: { type: 114, props: { name: [138, 'string'], targetId: [224, 'uint'],
    listenerTypeValue: [225, 'uint'] }, refs: { targetId: LAYOUTS } },
  // Writes the BindableProperty written before it to the view model through its to-source bind.
  ListenerViewModelChange: { type: 487, props: {} },
} as const satisfies Record<string, Def>;

export type Kind = keyof typeof defs;
type Props<K extends Kind> = { [P in keyof (typeof defs)[K]['props']]?: Value };
export type RivObject = { [K in Kind]: { kind: K; props: Props<K> } }[Kind];

/** Objects of one file in stream order; `add` returns the object's id in its space (-1 if it has none). */
export class RivFile {
  readonly objects: RivObject[] = [];
  private next = new Map<Space, number>();
  // For check(): each space's scope (bumped by every reset), its value at each object, the kind at each id.
  private scope = new Map<Space, number>();
  private scopes: Map<Space, number>[] = [];
  private indexAt = new Map<string, number>(); // id → index of its object in `objects`

  add<K extends Kind>(kind: K, props: Props<K> = {}): number {
    const def: Def = defs[kind];
    for (const s of def.resets ?? []) {
      this.next.set(s, 0);
      this.scope.set(s, (this.scope.get(s) ?? 0) + 1);
    }
    this.objects.push({ kind, props } as RivObject);
    this.scopes.push(new Map(this.scope));
    if (!def.id) return -1;
    const id = this.next.get(def.id) ?? 0;
    this.next.set(def.id, id + 1);
    this.indexAt.set(`${def.id}/${this.scope.get(def.id) ?? 0}/${id}`, this.objects.length - 1);
    return id;
  }

  /** The id the next object of `space` will get (for forward references such as styleId). */
  peek(space: Space): number {
    return this.next.get(space) ?? 0;
  }

  /**
   * Ids that point at the wrong kind of object: the runtime takes any id silently (a styleId naming a Fill loads
   * and draws nothing). Checks `refs` (`[]` = any object of the artboard), view model values against the view model
   * of their instance, bind paths against the bound property's type (through a converter: what it reads and writes)
   * and against the artboard (its own view model or a global one, also for the binds of a converter it uses), keyed
   * properties against the keyed object, enum indices (instance values, condition comparators) against the size of
   * their enum, a converter's interpolatorId against the file level interpolators.
   */
  check(): string[] {
    const errors: string[] = [];
    const enumSizes: number[] = [];
    const vmProps: Kind[][] = [];
    const vmEnums: (number | undefined)[][] = []; // per VM property: the size of its enum
    const globalVms = new Set<number>();
    let ownVm: number | undefined; // the view model of the artboard being read; none before the first artboard
    let instanceVm = -1;
    let comparedEnum: number | undefined; // size of the enum the last bind fed into a condition
    let bound: RivObject | undefined;
    let keyed: Kind | undefined;
    let keyedField: Field | undefined;
    const propOf = (kind: Kind | undefined, key: unknown) =>
      kind && Object.entries((defs[kind] as Def).props).find(([, [k]]) => k === key);
    // Per converter: the VM property types it reads and writes, and the view models its own binds read.
    const converters: { in?: Kind; out?: Kind; reads: number[] }[] = [];
    const firstArtboard = this.objects.findIndex((o) => o.kind === 'Artboard');
    const fileInterpolators = this.objects.slice(0, firstArtboard < 0 ? undefined : firstArtboard)
      .filter((o) => INTERPOLATORS.includes(o.kind)).length;
    const owned = (vm: number) => vm === ownVm || globalVms.has(vm);
    const notOwned = (vm: number) => `view model ${vm}, not the artboard's own (${ownVm ?? 'none'}) or a global one`;
    this.objects.forEach((o, i) => {
      const def: Def = defs[o.kind];
      const p = o.props as Record<string, Value | undefined>;
      const fail = (msg: string) => errors.push(`object ${i} ${o.kind}: ${msg}`);
      const outOfRange = (value: unknown, size: number | undefined) => {
        if (size !== undefined && Number(value) >= size) fail(`enum value ${value} out of range (${size} values)`);
      };
      if (o.kind === 'DataEnumCustom') enumSizes.push(0);
      else if (o.kind === 'DataEnumValue') enumSizes[enumSizes.length - 1]!++;
      else if (o.kind === 'ViewModel') {
        if (p.viewModelType === 2) globalVms.add(vmProps.length);
        vmProps.push([]);
        vmEnums.push([]);
      } else if (def.vmType) {
        vmProps.at(-1)?.push(o.kind);
        vmEnums.at(-1)?.push(o.kind === 'ViewModelPropertyEnumCustom' ? enumSizes[Number(p.enumId)] : undefined);
      } else if (def.id === 'converter') {
        const [from, to] = CONVERTS[o.kind] ?? [];
        converters.push({ in: from, out: to, reads: [] });
      } else if (o.kind === 'DataConverterGroupItem') { // a group reads what its first item does, writes its last's
        const group = converters.at(-1)!;
        const item = converters[Number(p.converterId)];
        group.in ??= item?.in;
        group.out = item?.out;
        group.reads.push(...(item?.reads ?? []));
      } else if (o.kind === 'Artboard') ownVm = p.viewModelId === undefined ? -1 : Number(p.viewModelId);
      else if (o.kind === 'ViewModelInstance') instanceVm = Number(p.viewModelId);
      else if (o.kind === 'ViewModelInstanceEnum') {
        outOfRange(p.propertyValue, vmEnums[instanceVm]?.[Number(p.viewModelPropertyId)]);
      } else if (o.kind === 'TransitionValueEnumComparator') outOfRange(p.value ?? 0, comparedEnum);
      if (o.kind === 'DataConverterInterpolator' && Number(p.interpolatorId ?? -1) >= fileInterpolators) {
        fail(`interpolatorId ${p.interpolatorId} is nothing, expected one of the ${fileInterpolators} file level ${
          INTERPOLATORS.join(' or ')}s`);
      }
      for (const [prop, kinds] of Object.entries(def.refs ?? {})) {
        const id = p[prop];
        if (id === undefined) continue;
        const space = kinds[0] ? (defs[kinds[0] as Kind] as Def).id! : 'slot';
        const target = this.objects[this.indexAt.get(`${space}/${this.scopes[i]!.get(space) ?? 0}/${id}`) ?? -1];
        const found = prop === 'viewModelPropertyId' ? vmProps[instanceVm]?.[id as number] : target?.kind;
        if (!found || (kinds.length > 0 && !kinds.includes(found))) {
          fail(`${prop} ${id} is ${found ?? 'nothing'}, expected ${kinds.join(' or ') || 'an object of the artboard'}`);
        }
        if (o.kind === 'Feather' && target?.kind === 'Fill' && target.props.fillRule !== CLOCKWISE) {
          fail(`feathers Fill ${id} of fillRule ${target.props.fillRule ?? 0}: the runtime draws it only by ${CLOCKWISE} (clockwise)`);
        }
        if (o.kind === 'KeyedObject') keyed = found;
      }
      if (o.kind === 'KeyedProperty') {
        keyedField = propOf(keyed, p.propertyKey)?.[1][1];
        if (!keyedField) fail(`${keyed} has no property ${p.propertyKey}`);
      } else if (o.kind in KEYFRAME_FIELD) {
        if (keyedField && keyedField !== KEYFRAME_FIELD[o.kind]) fail(`keys a ${keyedField} property`);
      }
      if (o.kind !== 'DataBindContext') {
        bound = o;
        return;
      }
      const [name, [, field] = []] = propOf(bound?.kind, p.propertyKey) ?? [];
      const [vm = -1, prop = -1] = readPath(p.sourcePathIds as Uint8Array);
      const source = vmProps[vm]?.[prop];
      comparedEnum = bound?.kind === 'BindablePropertyEnum' ? vmEnums[vm]?.[prop] : undefined;
      const want = BIND_SOURCE[`${bound?.kind}.${name}`] ?? BIND_SOURCE[field ?? ''];
      const conv = p.converterId === undefined ? undefined : converters[Number(p.converterId)];
      const [takes, gives] = conv ? [conv.in, conv.out] : [want, want];
      if (!field) fail(`${bound?.kind} has no property ${p.propertyKey}`);
      else if (!source || source !== takes || gives !== want) {
        const type = (k?: Kind) => (k ? (defs[k] as Def).vmType : 'nothing');
        const through = conv ? ` through a ${type(takes)} to ${type(gives)} converter` : '';
        fail(`binds ${bound?.kind} ${field} to ${source ?? 'nothing'}${through} at [${vm}, ${prop}]`);
      } else if (bound && (defs[bound.kind] as Def).id === 'converter') {
        converters.at(-1)!.reads.push(vm); // read in the view model of each bind that uses the converter
      } else if (!owned(vm)) fail(`reads ${notOwned(vm)}`);
      for (const r of conv?.reads ?? []) if (!owned(r)) fail(`converter ${p.converterId} reads ${notOwned(r)}`);
    });
    return errors;
  }

  bytes(fileId = 0): Uint8Array {
    const errors = this.check();
    if (errors.length) throw new Error(errors.join('\n'));
    return encodeRiv(this.objects, fileId);
  }
}

const KEYFRAME_FIELD: Record<string, Field> = { KeyFrameDouble: 'double', KeyFrameColor: 'color', KeyFrameUint: 'uint' };

/** The view model property a bind may read: by the bound property (`Kind.property`), else by its field type. */
const BIND_SOURCE: Record<string, Kind> = {
  'BindablePropertyTrigger.propertyValue': 'ViewModelPropertyTrigger',
  'BindablePropertyEnum.propertyValue': 'ViewModelPropertyEnumCustom', 'Image.assetId': 'ViewModelPropertyAssetImage',
  double: 'ViewModelPropertyNumber', uint: 'ViewModelPropertyNumber', string: 'ViewModelPropertyString',
  bool: 'ViewModelPropertyBoolean',
};
/** What a converter reads and writes, as view model property types; a group: its first item's input, last's output.
 * ponytail: DataConverterToString also prints enums, strings, colors and booleans (data_converter_to_string.cpp);
 * the kits print only numbers, so anything else through it is reported. Add the input when a kit needs it.
 * ponytail: DataConverterInterpolator also eases colors (data_converter_interpolator.cpp: number or color in, the
 * same out); the kits ease only numbers (Number), so a color bound through one is reported. A color kit needs `in`
 * and `out` to follow the bound property instead of a fixed pair. */
const CONVERTS: Partial<Record<Kind, readonly [Kind, Kind]>> = {
  DataConverterOperationValue: ['ViewModelPropertyNumber', 'ViewModelPropertyNumber'],
  DataConverterRangeMapper: ['ViewModelPropertyNumber', 'ViewModelPropertyNumber'],
  DataConverterInterpolator: ['ViewModelPropertyNumber', 'ViewModelPropertyNumber'],
  DataConverterToString: ['ViewModelPropertyNumber', 'ViewModelPropertyString'],
};

class Bytes {
  private buf: number[] = [];
  varuint(n: number) {
    if (!Number.isInteger(n) || n < 0) throw new Error(`varuint out of range: ${n}`);
    do {
      const b = n % 128;
      n = Math.floor(n / 128);
      this.buf.push(n > 0 ? b | 128 : b);
    } while (n > 0);
  }
  raw(bytes: Uint8Array) {
    for (const b of bytes) this.buf.push(b);
  }
  view(size: number, set: (v: DataView) => void) {
    const a = new Uint8Array(size);
    set(new DataView(a.buffer));
    this.raw(a);
  }
  out() {
    return Uint8Array.from(this.buf);
  }
}

function writeValue(w: Bytes, field: Field, v: Value) {
  switch (field) {
    case 'uint': return w.varuint(v as number);
    case 'bool': return w.raw(Uint8Array.of(v ? 1 : 0));
    case 'double': return w.view(4, (d) => d.setFloat32(0, v as number, true));
    case 'color': return w.view(4, (d) => d.setUint32(0, v as number, true));
    case 'string':
    case 'bytes': {
      const b = typeof v === 'string' ? new TextEncoder().encode(v) : (v as Uint8Array);
      w.varuint(b.length);
      return w.raw(b);
    }
  }
}

/** varuint-packed id list: the value of DataBindContext.sourcePathIds, [view model, property]. */
export function path(...ids: number[]): Uint8Array {
  const w = new Bytes();
  ids.forEach((id) => w.varuint(id));
  return w.out();
}

function readPath(bytes: Uint8Array | undefined): number[] {
  const ids: number[] = [];
  let n = 0;
  let shift = 1;
  for (const b of bytes ?? []) {
    n += (b & 127) * shift;
    shift *= 128;
    if (b < 128) {
      ids.push(n);
      n = 0;
      shift = 1;
    }
  }
  return ids;
}

export function encodeRiv(objects: RivObject[], fileId = 0): Uint8Array {
  const w = new Bytes();
  w.raw(new TextEncoder().encode('RIVE'));
  w.varuint(FORMAT.major);
  w.varuint(FORMAT.minor);
  w.varuint(fileId);
  w.varuint(0); // empty property ToC: every key written here is known to the runtime
  for (const o of objects) {
    const def: Def = defs[o.kind];
    w.varuint(def.type);
    for (const [name, v] of Object.entries(o.props as Record<string, Value | undefined>)) {
      if (v === undefined) continue;
      const p = def.props[name];
      if (!p) throw new Error(`${o.kind}.${name}: unknown property`);
      w.varuint(p[0]);
      writeValue(w, p[1], v);
    }
    w.varuint(0);
  }
  return w.out();
}

/** The kit-lint manifest (kits/kit-lint.ts) read back from the objects: what the file really holds. */
export function manifest(file: RivFile): Manifest {
  const vms: { name: string; global: boolean; props: Record<string, string> }[] = [];
  const out: Manifest = { artboards: {} };
  const enums: string[][] = [];
  let phaseEnum: number | undefined;
  let artboard: Manifest['artboards'][string] | undefined;
  for (const o of file.objects) {
    const def: Def = defs[o.kind];
    const p = o.props as Record<string, Value | undefined>;
    if (o.kind === 'DataEnumCustom') enums.push([]);
    else if (o.kind === 'DataEnumValue') enums.at(-1)!.push(String(p.key));
    else if (o.kind === 'ViewModelPropertyEnumCustom' && p.name === 'phase' && vms.at(-1)?.name === 'Stream') phaseEnum = Number(p.enumId);
    if (o.kind === 'ViewModel') vms.push({ name: String(p.name), global: p.viewModelType === 2, props: {} });
    else if (def.vmType) vms.at(-1)!.props[String(p.name)] = def.vmType;
    else if (o.kind === 'Artboard') {
      const vm = typeof p.viewModelId === 'number' ? vms[p.viewModelId] : undefined;
      artboard = out.artboards[String(p.name)] = vm ? { vm: vm.name, props: vm.props } : {};
    } else if (o.kind === 'StateMachine' && artboard && !artboard.sm) artboard.sm = String(p.name);
  }
  const tokens = vms.find((vm) => vm.global && vm.name === 'Tokens');
  if (tokens) out.tokens = tokens.props;
  const stream = vms.find((vm) => vm.global && vm.name === 'Stream');
  if (stream) out.stream = stream.props;
  if (stream && phaseEnum !== undefined) out.streamPhases = enums[phaseEnum];
  return out;
}
