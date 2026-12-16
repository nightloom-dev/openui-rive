// Binary .riv writer. Format and keys: rive-runtime d729d2a3 (pinned by @rive-app/webgl2-advanced 2.60.0):
// include/rive/runtime_header.hpp, src/importers/runtime_object_reader.cpp, include/rive/generated/**/*_base.hpp.
// File = "RIVE", varuint major, varuint minor, varuint fileId, property ToC (varuint keys, 0, 2-bit field types),
// then objects: varuint typeKey, (varuint propertyKey, value)*, 0. Ids are varuint indices (artboard objects
// from 0 = the artboard, view models and assets in file order).

export const FORMAT = { major: 7, minor: 6 } as const;

type Field = 'uint' | 'double' | 'string' | 'bytes' | 'bool' | 'color';
type Value = number | string | boolean | Uint8Array;
type Defs = Record<string, { type: number; props: Record<string, readonly [number, Field]> }>;

const component = { name: [4, 'string'], parentId: [5, 'uint'] } as const;
const node = { ...component, x: [13, 'double'], y: [14, 'double'], rotation: [15, 'double'],
  scaleX: [16, 'double'], scaleY: [17, 'double'], opacity: [18, 'double'] } as const;
const layoutComponent = { ...node, clip: [196, 'bool'], width: [7, 'double'], height: [8, 'double'],
  styleId: [494, 'uint'] } as const;
const vmComponent = { name: [557, 'string'] } as const;
const dataBind = { propertyKey: [586, 'uint'], flags: [587, 'uint'], sourcePathIds: [588, 'bytes'] } as const;
const animation = { name: [55, 'string'] } as const;

export const defs = {
  Backboard: { type: 23, props: {} },
  Artboard: { type: 1, props: { ...layoutComponent, originX: [11, 'double'], originY: [12, 'double'],
    defaultStateMachineId: [236, 'uint'], viewModelId: [583, 'uint'] } },
  LayoutComponent: { type: 409, props: layoutComponent },
  // Units (Yoga): 1 points, 2 percent, 3 auto. Scale types: 0 fixed, 1 fill, 2 hug. Alignment: 4 center (layout_enums.hpp).
  LayoutComponentStyle: { type: 420, props: { ...component, flexDirectionValue: [598, 'uint'],
    layoutAlignmentType: [632, 'uint'], paddingLeft: [512, 'double'], paddingRight: [513, 'double'], paddingTop: [514, 'double'],
    paddingBottom: [515, 'double'], gapHorizontal: [498, 'double'], widthUnitsValue: [607, 'uint'],
    heightUnitsValue: [608, 'uint'], layoutWidthScaleType: [655, 'uint'], layoutHeightScaleType: [656, 'uint'],
    linkCornerRadius: [639, 'bool'], cornerRadiusTL: [640, 'double'], cornerRadiusTR: [641, 'double'],
    cornerRadiusBL: [642, 'double'], cornerRadiusBR: [643, 'double'] } },
  Shape: { type: 3, props: node },
  Rectangle: { type: 7, props: { ...node, width: [20, 'double'], height: [21, 'double'],
    originX: [123, 'double'], originY: [124, 'double'], linkCornerRadius: [164, 'bool'],
    cornerRadiusTL: [31, 'double'] } },
  Fill: { type: 20, props: component },
  SolidColor: { type: 18, props: { ...component, colorValue: [37, 'color'] } },
  Text: { type: 134, props: { ...node, alignValue: [281, 'uint'], sizingValue: [284, 'uint'],
    overflowValue: [287, 'uint'], width: [285, 'double'], height: [286, 'double'], verticalAlignValue: [685, 'uint'] } },
  TextStylePaint: { type: 137, props: { ...component, fontSize: [274, 'double'], fontAssetId: [279, 'uint'] } },
  TextValueRun: { type: 135, props: { ...component, styleId: [272, 'uint'], text: [268, 'string'] } },
  FontAsset: { type: 141, props: { name: [203, 'string'], assetId: [204, 'uint'] } },
  FileAssetContents: { type: 106, props: { bytes: [212, 'bytes'] } },
  DataEnumCustom: { type: 438, props: { name: [572, 'string'] } },
  DataEnumValue: { type: 445, props: { key: [578, 'string'] } },
  // viewModelType 2 = global (view_model_type.hpp).
  ViewModel: { type: 435, props: { ...vmComponent, viewModelType: [981, 'uint'] } },
  ViewModelPropertyBoolean: { type: 448, props: vmComponent },
  ViewModelPropertyString: { type: 443, props: vmComponent },
  ViewModelPropertyNumber: { type: 431, props: vmComponent },
  ViewModelPropertyTrigger: { type: 502, props: vmComponent },
  ViewModelPropertyEnumCustom: { type: 439, props: { ...vmComponent, enumId: [574, 'uint'] } },
  ViewModelInstance: { type: 437, props: { ...component, viewModelId: [566, 'uint'] } },
  ViewModelInstanceBoolean: { type: 449, props: { viewModelPropertyId: [554, 'uint'], propertyValue: [593, 'bool'] } },
  ViewModelInstanceString: { type: 433, props: { viewModelPropertyId: [554, 'uint'], propertyValue: [561, 'string'] } },
  ViewModelInstanceNumber: { type: 442, props: { viewModelPropertyId: [554, 'uint'], propertyValue: [575, 'double'] } },
  ViewModelInstanceTrigger: { type: 501, props: { viewModelPropertyId: [554, 'uint'] } },
  ViewModelInstanceEnum: { type: 432, props: { viewModelPropertyId: [554, 'uint'], propertyValue: [560, 'uint'] } },
  // Binds the object written right before it. Flags 0 = source (view model) to target.
  DataBindContext: { type: 447, props: dataBind },
  BindablePropertyBoolean: { type: 472, props: { propertyValue: [634, 'bool'] } },
  BindablePropertyTrigger: { type: 503, props: {} },
  LinearAnimation: { type: 31, props: { ...animation, fps: [56, 'uint'], duration: [57, 'uint'],
    loopValue: [59, 'uint'] } },
  KeyedObject: { type: 25, props: { objectId: [51, 'uint'] } },
  KeyedProperty: { type: 26, props: { propertyKey: [53, 'uint'] } },
  KeyFrameColor: { type: 37, props: { frame: [67, 'uint'], interpolationType: [68, 'uint'], value: [88, 'color'] } },
  KeyFrameDouble: { type: 30, props: { frame: [67, 'uint'], interpolationType: [68, 'uint'], value: [70, 'double'] } },
  StateMachine: { type: 53, props: animation },
  StateMachineLayer: { type: 57, props: { name: [138, 'string'] } },
  EntryState: { type: 63, props: {} },
  AnyState: { type: 62, props: {} },
  ExitState: { type: 64, props: {} },
  AnimationState: { type: 61, props: { animationId: [149, 'uint'] } },
  // Flags: 4 enable exit time, 8 exit time is a percentage.
  StateTransition: { type: 65, props: { stateToId: [151, 'uint'], flags: [152, 'uint'], duration: [158, 'uint'],
    exitTime: [160, 'uint'] } },
  // Op 0 equal. Then two comparators (left, right) follow it.
  TransitionViewModelCondition: { type: 482, props: { opValue: [650, 'uint'] } },
  // Left side: the view model value bound to the BindableProperty written before it.
  TransitionPropertyViewModelComparator: { type: 479, props: {} },
  TransitionValueBooleanComparator: { type: 481, props: { value: [647, 'bool'] } },
  // With a trigger on the left: true once per fire.
  TransitionValueTriggerComparator: { type: 505, props: {} },
  // listenerTypeValue: 0 enter, 1 exit, 2 down, 3 up (listener_type.hpp). Actions follow it.
  StateMachineListenerSingle: { type: 114, props: { name: [138, 'string'], targetId: [224, 'uint'],
    listenerTypeValue: [225, 'uint'] } },
  // Writes the BindableProperty written before it to the view model through its to-source bind (flags 1).
  ListenerViewModelChange: { type: 487, props: {} },
} as const satisfies Defs;

type Kind = keyof typeof defs;
export type RivObject = { [K in Kind]: { kind: K; props: { [P in keyof (typeof defs)[K]['props']]?: Value } } }[Kind];

export function obj<K extends Kind>(kind: K, props: { [P in keyof (typeof defs)[K]['props']]?: Value } = {}) {
  return { kind, props } as RivObject;
}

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

/** varuint-packed id list: the value of DataBindContext.sourcePathIds. */
export function path(...ids: number[]): Uint8Array {
  const w = new Bytes();
  ids.forEach((id) => w.varuint(id));
  return w.out();
}

export function encodeRiv(objects: RivObject[], fileId = 0): Uint8Array {
  const w = new Bytes();
  w.raw(new TextEncoder().encode('RIVE'));
  w.varuint(FORMAT.major);
  w.varuint(FORMAT.minor);
  w.varuint(fileId);
  w.varuint(0); // empty property ToC: every key written here is known to the runtime
  for (const o of objects) {
    const def = defs[o.kind] as Defs[string];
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
