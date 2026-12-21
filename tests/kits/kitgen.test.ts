import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { lintManifest, parseKitMd, TOKEN_FIELDS } from '../../kits/kit-lint.ts';
import { buttonKit } from '../../kits/kitgen/button.ts';
import { FONT, kitFiles, themeFont } from '../../kits/kitgen/build.ts';
import { PRIMITIVES, type Draw, type Key, type Look } from '../../kits/kitgen/draw.ts';
import { DRAW } from '../../kits/kitgen/primitives.ts';
import { themeKit } from '../../kits/kitgen/theme.ts';
import { BLUEPRINT, THEMES } from '../../kits/kitgen/themes.ts';
import { checkDefs, readHeaders, type Class } from '../../kits/kitgen/check-keys.ts';
import { clipped, ellipse, filled, glow, innerShadow, rectangle, shadow, stroked } from '../../kits/kitgen/effects.ts';
import { riveNode } from './rive-node.ts';
import { CLOCKWISE, defs, encodeRiv, manifest, path, RivFile } from '../../kits/kitgen/riv.ts';

/** The page fields kitgen adds to Tokens when the theme has `bg` (ADR-0021 п.4). */
const PAGE = { bg: 'color', backdropInk: 'color', backdrop: 'enum' };
/** The bent Slider's look kitgen adds to Tokens when the theme has `slider` (KIT.md Slider.bent). */
const SLIDER = { sliderTrack: 'color', sliderFill: 'color', sliderTick: 'color', sliderKnob: 'color', sliderInk: 'color',
  sliderLine: 'number', sliderKnobW: 'number', sliderKnobH: 'number' };

// Byte layout of the runtime .riv format (rive-runtime runtime_header.hpp, runtime_object_reader.cpp).
describe('kitgen riv writer', () => {
  it('writes the header, then objects as typeKey, (key, value)*, 0', () => {
    const f = new RivFile();
    f.add('Backboard');
    f.add('Artboard', { name: 'B', width: 1, viewModelId: 300 });
    f.add('SolidColor', { parentId: 2, colorValue: 0xff102030 });
    f.add('ViewModelInstanceBoolean', { propertyValue: true });
    // encodeRiv, not f.bytes(): these ids point nowhere, which bytes() refuses (next test).
    expect([...encodeRiv(f.objects)]).toEqual([
      ...'RIVE'.split('').map((c) => c.charCodeAt(0)), 7, 6, 0, 0, // version 7.6, file id 0, empty ToC
      23, 0, // Backboard
      1, 4, 1, 66, 7, 0, 0, 0x80, 0x3f, 0xc7, 0x04, 0xac, 0x02, 0, // Artboard: name "B", width 1f, viewModelId 300
      18, 5, 2, 37, 0x30, 0x20, 0x10, 0xff, 0, // SolidColor: parentId, color uint32 LE
      0xc1, 0x03, 0xd1, 0x04, 1, 0, // ViewModelInstanceBoolean (449): propertyValue (593) true
    ]);
  });

  it('packs bind paths as varuints and rejects unknown properties', () => {
    expect([...path(0, 200)]).toEqual([0, 0xc8, 0x01]);
    expect(() => encodeRiv([{ kind: 'Fill', props: { colorValue: 1 } } as never])).toThrow('Fill.colorValue');
  });
});

describe('kitgen id check', () => {
  // A valid artboard: VM with a string, Tokens-like number, a layout with style, text, an animation and a state.
  const valid = () => {
    const f = new RivFile();
    f.add('Backboard');
    const font = f.add('FontAsset', { assetId: 0 });
    const vm = f.add('ViewModel', { name: 'TagVM' });
    const label = f.add('ViewModelPropertyString', { name: 'label' });
    const radius = f.add('ViewModelPropertyNumber', { name: 'radius' });
    f.add('ViewModelInstance', { viewModelId: vm });
    f.add('ViewModelInstanceString', { viewModelPropertyId: label });
    const ab = f.add('Artboard', { name: 'Tag', styleId: 1, viewModelId: vm });
    f.add('LayoutComponentStyle', { parentId: ab });
    f.add('DataBindContext', { propertyKey: 640, sourcePathIds: path(vm, radius) }); // cornerRadiusTL ← number
    const fill = f.add('Fill', { parentId: ab });
    const color = f.add('SolidColor', { parentId: fill });
    const text = f.add('Text', { parentId: ab });
    const style = f.add('TextStylePaint', { parentId: text, fontAssetId: font });
    f.add('TextValueRun', { parentId: text, styleId: style });
    f.add('DataBindContext', { propertyKey: 268, sourcePathIds: path(vm, label) }); // text ← string
    const anim = f.add('LinearAnimation', { name: 'a' });
    f.add('KeyedObject', { objectId: color });
    f.add('KeyedProperty', { propertyKey: 37 });
    f.add('KeyFrameColor', { value: 0 });
    f.add('StateMachine', { name: 'SM' });
    f.add('StateMachineLayer');
    f.add('EntryState');
    f.add('StateTransition', { stateToId: 1 });
    f.add('AnimationState', { animationId: anim });
    return f;
  };

  it('accepts ids that point at the right kind of object', () => {
    expect(valid().check()).toEqual([]);
  });

  it('names each id that points at the wrong kind of object, and bytes() refuses the file', () => {
    const f = valid();
    const set = (kind: string, props: object) => Object.assign(f.objects.find((o) => o.kind === kind)!.props, props);
    set('Artboard', { styleId: 2 }); // the Fill
    set('TextValueRun', { styleId: 0 }); // the artboard
    set('ViewModelInstanceString', { viewModelPropertyId: 1 }); // the number property
    set('KeyedObject', { objectId: 5 }); // the TextStylePaint
    set('KeyedProperty', { propertyKey: 274 }); // its fontSize: a double, keyed by a KeyFrameColor
    set('StateTransition', { stateToId: 0 }); // the entry state
    expect(f.check()).toEqual([
      'object 6 ViewModelInstanceString: viewModelPropertyId 1 is ViewModelPropertyNumber, expected ViewModelPropertyString',
      'object 7 Artboard: styleId 2 is Fill, expected LayoutComponentStyle',
      'object 14 TextValueRun: styleId 0 is Artboard, expected TextStylePaint',
      'object 19 KeyFrameColor: keys a double property',
      'object 23 StateTransition: stateToId 0 is EntryState, expected AnimationState or ExitState',
    ]);
    expect(() => f.bytes()).toThrow('styleId 2 is Fill');
  });

  it('checks binds and keyed properties against the bound or keyed object', () => {
    const f = valid();
    const binds = f.objects.filter((o) => o.kind === 'DataBindContext');
    Object.assign(binds[0]!.props, { sourcePathIds: path(0, 0) }); // radius ← the string
    Object.assign(binds[1]!.props, { propertyKey: 37 }); // not a TextValueRun property
    Object.assign(f.objects.find((o) => o.kind === 'KeyedProperty')!.props, { propertyKey: 70 });
    expect(f.check()).toEqual([
      'object 9 DataBindContext: binds LayoutComponentStyle double to ViewModelPropertyString at [0, 0]',
      'object 15 DataBindContext: TextValueRun has no property 37',
      'object 18 KeyedProperty: SolidColor has no property 70',
    ]);
    Object.assign(binds[0]!.props, { sourcePathIds: path(1, 0) }); // no view model 1
    expect(f.check()[0]).toBe('object 9 DataBindContext: binds LayoutComponentStyle double to nothing at [1, 0]');
  });
});

describe('kitgen converter check', () => {
  // A number VM prop printed by a group [interpolator, to-string] into a text run, the to-string's decimals bound.
  const file = (runKey: number, decimalsFrom: number) => {
    const f = new RivFile();
    f.add('Backboard');
    const vm = f.add('ViewModel', { name: 'NumberVM' });
    const value = f.add('ViewModelPropertyNumber', { name: 'value' });
    f.add('ViewModelPropertyString', { name: 'label' });
    const ease = f.add('DataConverterInterpolator', { duration: 1 });
    const digits = f.add('DataConverterToString', { flags: 1 });
    f.add('DataBindContext', { propertyKey: 765, sourcePathIds: path(vm, decimalsFrom) }); // decimals ← a number
    const group = f.add('DataConverterGroup');
    f.add('DataConverterGroupItem', { converterId: ease });
    f.add('DataConverterGroupItem', { converterId: digits });
    const ab = f.add('Artboard', { name: 'Number', viewModelId: vm });
    const text = f.add('Text', { parentId: ab });
    f.add('TextValueRun', { parentId: text });
    f.add('DataBindContext', { propertyKey: runKey, converterId: group, sourcePathIds: path(vm, value) });
    return f;
  };

  it('lets a string converter print a number into a text run, nothing else', () => {
    expect(file(268, 0).check()).toEqual([]); // text ← value through the group
    expect(file(274, 1).check()).toEqual([
      'object 6 DataBindContext: binds DataConverterToString uint to ViewModelPropertyString at [0, 1]',
      'object 13 DataBindContext: TextValueRun has no property 274',
    ]);
    const f = file(268, 0);
    Object.assign(f.objects.at(-1)!.props, { converterId: 0 }); // the interpolator: number in, number out
    expect(f.check()).toEqual(['object 13 DataBindContext: binds TextValueRun string to ViewModelPropertyNumber through '
      + 'a number to number converter at [0, 0]']);
    const g = file(268, 0);
    Object.assign(g.objects.at(-1)!.props, { sourcePathIds: path(0, 1) }); // the label: the group reads a number
    expect(g.check()).toEqual(['object 13 DataBindContext: binds TextValueRun string to ViewModelPropertyString through '
      + 'a number to string converter at [0, 1]']);
  });

  it('resolves an interpolator converter among the file level interpolators only', () => {
    const f = new RivFile();
    f.add('Backboard');
    f.add('CubicEaseInterpolator'); // file level: index 0
    f.add('DataConverterInterpolator', { duration: 1, interpolatorId: 0 });
    f.add('Artboard', { name: 'A' });
    f.add('CubicEaseInterpolator'); // a slot of artboard A, not a file level interpolator
    expect(f.check()).toEqual([]);
    Object.assign(f.objects[2]!.props, { interpolatorId: 1 });
    expect(f.check()).toEqual(['object 2 DataConverterInterpolator: interpolatorId 1 is nothing, expected one of the 1 '
      + 'file level CubicEaseInterpolators']);
  });
});

describe('kitgen bind sources', () => {
  // An Image whose asset comes from the VM image and whose opacity from a VM number: an Image bind wants an image
  // only for assetId.
  it('wants a VM image for Image.assetId only', () => {
    const f = new RivFile();
    const vm = f.add('ViewModel', { name: 'ImageVM' });
    const src = f.add('ViewModelPropertyAssetImage', { name: 'src' });
    const fade = f.add('ViewModelPropertyNumber', { name: 'fade' });
    const ab = f.add('Artboard', { name: 'Image', viewModelId: vm });
    f.add('Image', { parentId: ab });
    f.add('DataBindContext', { propertyKey: 206, sourcePathIds: path(vm, src) }); // assetId ← src
    f.add('DataBindContext', { propertyKey: 18, sourcePathIds: path(vm, fade) }); // opacity ← fade
    expect(f.check()).toEqual([]);
    const [asset, opacity] = f.objects.filter((o) => o.kind === 'DataBindContext');
    Object.assign(asset!.props, { sourcePathIds: path(vm, fade) });
    Object.assign(opacity!.props, { sourcePathIds: path(vm, src) });
    expect(f.check()).toEqual([
      'object 5 DataBindContext: binds Image uint to ViewModelPropertyNumber at [0, 1]',
      'object 6 DataBindContext: binds Image double to ViewModelPropertyAssetImage at [0, 0]',
    ]);
  });
});

describe('kitgen bind ownership', () => {
  // Artboards A and B with view models of their own (same props), a global Tokens, and a to-string converter whose
  // decimals come from B's view model. Each artboard binds Tokens.radius and its own label; B prints its own size
  // through the converter.
  const file = () => {
    const f = new RivFile();
    f.add('Backboard');
    const a = f.add('ViewModel', { name: 'AVM' });
    f.add('ViewModelPropertyString', { name: 'label' });
    f.add('ViewModelPropertyNumber', { name: 'size' });
    const b = f.add('ViewModel', { name: 'BVM' });
    f.add('ViewModelPropertyString', { name: 'label' });
    f.add('ViewModelPropertyNumber', { name: 'size' });
    const tokens = f.add('ViewModel', { name: 'Tokens', viewModelType: 2 });
    f.add('ViewModelPropertyNumber', { name: 'radius' });
    const digits = f.add('DataConverterToString', { flags: 1 });
    f.add('DataBindContext', { propertyKey: 765, sourcePathIds: path(b, 1) }); // decimals ← B.size
    for (const [name, vm] of [['A', a], ['B', b]] as const) {
      const ab = f.add('Artboard', { name, styleId: 1, viewModelId: vm });
      f.add('LayoutComponentStyle', { parentId: ab });
      f.add('DataBindContext', { propertyKey: 640, sourcePathIds: path(tokens, 0) }); // cornerRadiusTL ← Tokens.radius
      const text = f.add('Text', { parentId: ab });
      f.add('TextValueRun', { parentId: text });
      f.add('DataBindContext', { propertyKey: 268, sourcePathIds: path(vm, 0) }); // text ← own label
      f.add('TextValueRun', { parentId: text });
      if (vm === b) f.add('DataBindContext', { propertyKey: 268, converterId: digits, sourcePathIds: path(vm, 1) });
    }
    return f;
  };
  const binds = (f: RivFile) => f.objects.filter((o) => o.kind === 'DataBindContext');

  it('lets an artboard bind its own view model and global ones', () => {
    expect(file().check()).toEqual([]);
  });

  it('names a bind or a converter that reads the view model of another artboard', () => {
    const f = file();
    Object.assign(binds(f)[2]!.props, { sourcePathIds: path(1, 0) }); // A's label ← B's label: right type
    Object.assign(binds(f)[4]!.props, { sourcePathIds: path(0, 0) }); // B's label ← A's label
    expect(f.check()).toEqual([
      'object 16 DataBindContext: reads view model 1, not the artboard\'s own (0) or a global one',
      'object 23 DataBindContext: reads view model 0, not the artboard\'s own (1) or a global one',
    ]);
    const g = file();
    Object.assign(binds(g)[0]!.props, { sourcePathIds: path(0, 1) }); // decimals ← A.size, printed in B
    expect(g.check()).toEqual([
      'object 25 DataBindContext: converter 0 reads view model 0, not the artboard\'s own (1) or a global one',
    ]);
  });
});

describe('kitgen enum range check', () => {
  // Enum Tone (2 values), a VM with an enum prop, its instance value, and an SM condition comparing that prop.
  const file = (instanceValue: number, compared: number) => {
    const f = new RivFile();
    f.add('Backboard');
    const tone = f.add('DataEnumCustom', { name: 'Tone' });
    f.add('DataEnumValue', { key: 'neutral' });
    f.add('DataEnumValue', { key: 'accent' });
    const vm = f.add('ViewModel', { name: 'DotVM' });
    const prop = f.add('ViewModelPropertyEnumCustom', { name: 'tone', enumId: tone });
    f.add('ViewModelInstance', { viewModelId: vm });
    f.add('ViewModelInstanceEnum', { viewModelPropertyId: prop, propertyValue: instanceValue });
    f.add('Artboard', { name: 'Dot', viewModelId: vm });
    f.add('StateMachine', { name: 'SM' });
    f.add('StateMachineLayer');
    f.add('AnyState');
    f.add('TransitionViewModelCondition');
    f.add('BindablePropertyEnum');
    f.add('DataBindContext', { propertyKey: 637, sourcePathIds: path(vm, prop) });
    f.add('TransitionPropertyViewModelComparator');
    f.add('TransitionValueEnumComparator', { value: compared });
    return f;
  };

  it('names an instance value or a condition value past the end of its enum', () => {
    expect(file(1, 1).check()).toEqual([]);
    expect(file(2, 5).check()).toEqual([
      'object 7 ViewModelInstanceEnum: enum value 2 out of range (2 values)',
      'object 16 TransitionValueEnumComparator: enum value 5 out of range (2 values)',
    ]);
  });
});

describe('kitgen keyframe check', () => {
  it('names a uint keyframe on a property of another type', () => {
    const f = new RivFile();
    f.add('Backboard');
    const ab = f.add('Artboard', { name: 'A' });
    const text = f.add('Text', { parentId: ab });
    f.add('LinearAnimation', { name: 'a' });
    f.add('KeyedObject', { objectId: text });
    f.add('KeyedProperty', { propertyKey: 685 }); // verticalAlignValue: uint
    f.add('KeyFrameUint', { value: 2 });
    expect(f.check()).toEqual([]);
    Object.assign(f.objects.find((o) => o.kind === 'KeyedProperty')!.props, { propertyKey: 285 }); // width: double
    expect(f.check()).toEqual(['object 6 KeyFrameUint: keys a double property']);
  });
});

describe('kitgen ids', () => {
  it('numbers artboard slots by the runtime rule: artboard 0, then Components and KeyFrameInterpolators', () => {
    const f = new RivFile();
    f.add('Backboard');
    expect(f.add('Artboard', { name: 'A' })).toBe(0);
    expect(f.add('LayoutComponent')).toBe(1);
    expect(f.add('DataBindContext')).toBe(-1); // not a Component: no slot
    expect(f.add('Fill')).toBe(2);
    expect(f.add('LinearAnimation')).toBe(0);
    expect(f.add('KeyedObject')).toBe(-1);
    expect(f.add('CubicEaseInterpolator')).toBe(3);
    expect(f.peek('slot')).toBe(4);
    expect(f.add('Artboard', { name: 'B' })).toBe(0); // a new artboard starts its own list
    expect(f.add('Fill')).toBe(1);
    expect(f.add('LinearAnimation')).toBe(0);
  });

  it('numbers view model properties per view model and states per layer', () => {
    const f = new RivFile();
    expect(f.add('ViewModel')).toBe(0);
    expect(f.add('ViewModelPropertyBoolean')).toBe(0);
    expect(f.add('ViewModelPropertyString')).toBe(1);
    expect(f.add('ViewModel')).toBe(1);
    expect(f.add('ViewModelPropertyNumber')).toBe(0);
    f.add('StateMachineLayer');
    expect([f.add('EntryState'), f.add('StateTransition'), f.add('AnyState'), f.add('AnimationState')]).toEqual([0, -1, 1, 2]);
    f.add('StateMachineLayer');
    expect(f.add('EntryState')).toBe(0);
  });
});

describe('kitgen check-keys', () => {
  it('reports a property key or slot rule that differs from the runtime headers', () => {
    // Headers as check-keys reads them, built to agree with defs: Component claims an artboard slot, Artboard (slot 0
    // of its own list) overrides that back. Then one key, one parent and one override are changed.
    const classes = new Map<string, Class>([['Component', { parent: 'Core', props: new Map(), claims: 'true' }],
      ['UserInput', { parent: 'Core', props: new Map(), claims: 'true' }]]);
    for (const [kind, def] of Object.entries(defs) as [string, { type: number; props: object; id?: string }][]) {
      const props = new Map(Object.entries(def.props).map(([n, [key, field]]) => [n, { key, field }]));
      classes.set(kind, { typeKey: def.type, parent: def.id === 'slot' ? 'Component' : 'Core', props });
    }
    classes.get('Artboard')!.claims = 'false';
    expect(checkDefs(classes)).toEqual([]);
    classes.get('SolidColor')!.props.set('colorValue', { key: 38, field: 'color' });
    classes.get('Fill')!.parent = 'Core';
    classes.get('KeyedObject')!.parent = 'UserInput'; // not a Component, but its override claims a slot
    delete classes.get('Artboard')!.claims;
    classes.get('Stroke')!.claims = 'ScriptInput::takesArtboardSlot(this)';
    expect(checkDefs(classes)).toEqual(['Artboard: claims an artboard slot', 'Fill: does not claim an artboard slot',
      'Stroke: claims (ScriptInput::takesArtboardSlot(this)) an artboard slot',
      'SolidColor.colorValue: 37 color, headers 38 color',
      'KeyedObject: claims an artboard slot']);
  });

  it('reads type keys, parents, property fields and claimsArtboardSlot overrides from a header tree', () => {
    const classes = readHeaders(fileURLToPath(new URL('fixtures/rive-headers', import.meta.url)));
    const plain = Object.fromEntries([...classes].map(([name, c]) => [name, { ...c, props: Object.fromEntries(c.props) }]));
    expect(plain).toEqual({
      Artboard: { typeKey: 1, parent: 'Component', props: { originX: { key: 11, field: 'double' } }, claims: 'false' },
      FinalThing: { typeKey: 900, parent: 'Component', props: {}, claims: 'false' }, // `class FinalThing final :`
      Component: { typeKey: 10, parent: 'Core', claims: 'true', props: { name: { key: 4, field: 'string' },
        parentId: { key: 5, field: 'uint' } } },
      KeyboardInput: { typeKey: 664, parent: 'UserInput', props: { keyType: { key: 971, field: 'uint' } } },
      UserInput: { typeKey: 663, parent: 'Core', props: {}, claims: 'true' },
      SolidColor: { typeKey: 18, parent: 'Component', props: { colorValue: { key: 37, field: 'color' } } },
    });
  });
});

describe('kitgen effects', () => {
  // Every effect in one artboard: the runtime in Node loads it (nothing is drawn: no renderer) and keeps every object.
  const effects = () => {
    const f = new RivFile();
    f.add('Backboard');
    const ab = f.add('Artboard', { name: 'Effects', width: 200, height: 100 });
    const box = rectangle(80, 40, [8, 8, 0, 0]);
    shadow(f, ab, box, 0x80000000, { blur: 12, dy: 4 });
    glow(f, ab, ellipse(40, 40), 0xff00ccff, 10);
    filled(f, ab, box, { kind: 'linear', from: [0, 0], to: [0, 40], stops: [[0, 0xffffffff], [1, 0xff808080]] });
    innerShadow(f, ab, box, 0x40000000, { blur: 6, dy: 2 });
    filled(f, ab, ellipse(30, 30), { kind: 'radial', from: [15, 15], to: [30, 15], stops: [[0, 0xffff0000], [1, 0xff000000]] });
    stroked(f, ab, rectangle(60, 30, 4), { kind: 'linear', from: [0, 0], to: [60, 0], stops: [[0, 0xffff0000], [1, 0xff0000ff]] }, 2,
      { dash: [4, 3], dashOffset: 1 });
    clipped(f, ab, ellipse(50, 50));
    f.add('StateMachine', { name: 'SM' });
    return f;
  };

  it('writes every effect kind and the runtime opens the file', async () => {
    const f = effects();
    const kinds = new Set(f.objects.map((o) => o.kind));
    for (const k of ['LinearGradient', 'RadialGradient', 'GradientStop', 'Feather', 'DashPath', 'Dash', 'Rectangle', 'Ellipse',
      'ClippingShape'] as const) expect(kinds.has(k), k).toBe(true);
    const file = await (await riveNode()).load(new Uint8Array(f.bytes()));
    const ab = file.artboardByName('Effects')!;
    expect(ab.bounds.maxX).toBe(200);
    expect(ab.advance(0.016)).toBeDefined();
    ab.delete();
    file.unref();
  });

  it('refuses a gradient stop outside a gradient and a clip whose source is not a Shape', () => {
    const f = effects();
    f.add('GradientStop', { parentId: 1, colorValue: 0, position: 0 });
    f.add('ClippingShape', { parentId: 0, sourceId: 0 });
    expect(f.check()).toEqual([expect.stringContaining('GradientStop: parentId 1'),
      expect.stringContaining('ClippingShape: sourceId 0')]);
  });

  it('blurs fills by the clockwise rule and refuses a Feather on a Fill of another rule', () => {
    const f = effects();
    expect(f.objects.filter((o) => o.kind === 'Fill' && o.props.fillRule === CLOCKWISE)).toHaveLength(3); // shadow, glow, inner
    const ab = f.add('Artboard', { name: 'Bare', width: 10, height: 10 });
    const shape = f.add('Shape', { parentId: ab });
    f.add('Rectangle', { parentId: shape, width: 10, height: 10 });
    const fills = [f.add('Fill', { parentId: shape }), f.add('Fill', { parentId: shape, fillRule: 1 }),
      f.add('Fill', { parentId: shape, fillRule: CLOCKWISE })];
    for (const parentId of fills) f.add('Feather', { parentId, strength: 4 });
    f.add('Feather', { parentId: f.add('Stroke', { parentId: shape, thickness: 2 }), strength: 4 });
    expect(f.check()).toEqual([expect.stringContaining(`Feather: feathers Fill ${fills[0]} of fillRule 0`),
      expect.stringContaining(`Feather: feathers Fill ${fills[1]} of fillRule 1`)]);
  });

  it('does not change the manifest: effects are not artboards, view models or tokens', () => {
    expect(manifest(effects())).toEqual({ artboards: { Effects: { sm: 'SM' } } });
  });
});

describe('kitgen output', () => {
  it('committed kit files are exactly what `npm run kitgen` writes', () => {
    const files = kitFiles();
    expect(files.size).toBeGreaterThan(0);
    for (const [file, bytes] of files) expect(Buffer.from(readFileSync(file)).equals(Buffer.from(bytes)), file).toBe(true);
  });

  it('manifest is read from the objects and passes kit-lint', () => {
    const f = new RivFile();
    const vm = f.add('ViewModel', { name: 'TagVM' });
    f.add('ViewModelPropertyString', { name: 'label' });
    f.add('ViewModel', { name: 'Tokens', viewModelType: 2 });
    f.add('ViewModelPropertyNumber', { name: 'space' });
    f.add('Artboard', { name: 'Tag', viewModelId: vm });
    f.add('StateMachine', { name: 'SM' });
    expect(manifest(f)).toEqual({
      artboards: { Tag: { vm: 'TagVM', sm: 'SM', props: { label: 'string' } } },
      tokens: { space: 'number' },
    });

    const contract = parseKitMd(readFileSync(new URL('../../kits/KIT.md', import.meta.url), 'utf8'));
    expect(lintManifest(buttonKit(readFileSync(FONT)).manifest, contract, false)).toEqual([]);
  });

  it('Blueprint (the base kit): all 21 primitives and Tokens pass kit-lint in full mode, metrics cover their text styles', () => {
    const contract = parseKitMd(readFileSync(new URL('../../kits/KIT.md', import.meta.url), 'utf8'));
    const kit = themeKit(BLUEPRINT, readFileSync(themeFont(BLUEPRINT.font!.file)));
    const interactive = ['Button', 'Input', 'Toggle', 'Slider', 'Select', 'MenuItem', 'Tab'];
    expect(Object.keys(kit.manifest.artboards)).toEqual(['Surface', 'Text', 'Divider', 'Tag', 'Progress', 'Bar', 'Dot',
      'Segment', 'Scrim', 'Fallback', ...interactive, 'Number', 'Arc', 'Ghost', 'Image', 'Icon']);
    expect(Object.keys(kit.manifest.artboards).sort()).toEqual([...Object.keys(contract), 'Icon'].sort());
    // Full mode: every artboard, hover/pressed/focused/disabled on the interactive ones, Image.src an image, Tokens.
    expect(lintManifest(kit.manifest, contract, true)).toEqual([]);
    expect(interactive.filter((name) => contract[name]?.interactive)).toEqual(interactive);
    // chart1…chartN: ADR-0019; slider…: the bent Slider (KIT.md Slider.bent)
    expect(Object.keys(kit.manifest.tokens ?? {}).filter((k) => !/^(chart(\d+|Area|Grid|Line|Glow)|slider\w+)$/.test(k) && !(k in PAGE))).toEqual(TOKEN_FIELDS);
    expect(kit.manifest.tokens).toMatchObject(SLIDER);
    expect(kit.manifest.tokens).toMatchObject(PAGE); // the page under the canvas: ADR-0021 п.4
    expect(Object.keys(kit.metrics.styles)).toEqual(['h1', 'h2', 'h3', 'body', 'caption', 'label', 'code', 'Tag',
      'Fallback', 'Number', ...interactive]);
  });

  it('themes: all 21 primitives and Tokens pass kit-lint in full mode, Tokens and type of their own', () => {
    const contract = parseKitMd(readFileSync(new URL('../../kits/KIT.md', import.meta.url), 'utf8'));
    const font = readFileSync(FONT);
    // the base kit without chart colors and without its page
    const base = themeKit({ ...BLUEPRINT, chart: undefined, bg: undefined, backdrop: undefined, backdropInk: undefined, chartArea: undefined, chartGrid: undefined, chartLine: undefined, slider: undefined }, font);
    expect(Object.keys(base.manifest.tokens ?? {})).toEqual(TOKEN_FIELDS);
    expect(Object.keys(THEMES)).toEqual(['blueprint', 'atelier', 'hardware']);
    expect(Object.values(THEMES).map((t) => t.backdrop)).toEqual(['grid', 'dots', 'metal']);
    const own = { tokens: new Set<string>(), styles: new Set<string>() };
    for (const [name, theme] of Object.entries(THEMES)) {
      const kit = themeKit(theme, font, theme.mono ? readFileSync(themeFont(theme.mono.file)) : undefined);
      expect(lintManifest(kit.manifest, contract, true), name).toEqual([]);
      // same names and props as the base kit; a theme with `chart` adds the color fields chart1…chartN to Tokens, one with a
      // chart style the string fields chartArea/chartGrid (ADR-0021 п.4)
      const chart = Object.fromEntries((theme.chart ?? []).map((_, i) => [`chart${i + 1}`, 'color']));
      const style = Object.fromEntries([...(['chartArea', 'chartGrid'] as const).filter((k) => theme[k]).map((k) => [k, 'string']),
        ...(['chartLine', 'chartGlow'] as const).filter((k) => theme[k]).map((k) => [k, 'number'])]); // and the numbers chartLine/chartGlow (x6j)
      // and one with `bg` adds the page: bg, backdropInk and the enum backdrop (ADR-0021 п.4), one with `slider` the look
      // of the bent Slider (KIT.md Slider.bent)
      expect(kit.manifest, name).toEqual({ ...base.manifest, tokens: { ...base.manifest.tokens, ...chart,
        ...(theme.bg === undefined ? {} : PAGE), ...style, ...(theme.slider ? SLIDER : {}) } });
      expect(Object.keys(theme.tokens), name).toEqual(TOKEN_FIELDS);
      expect(Object.keys(kit.metrics.styles), name).toEqual(Object.keys(base.metrics.styles));
      // measure() reads the theme's own type scale: same styles, other sizes.
      expect(kit.metrics.styles.h1!.size, name).toBe(theme.type.h1!.size);
      own.tokens.add(JSON.stringify(theme.tokens));
      own.styles.add(JSON.stringify(kit.metrics.styles));
    }
    expect([own.tokens.size, own.styles.size]).toEqual([3, 3]); // Tokens and type of their own: no two themes share them
  });

  it('metrics carry the font advances and the text styles the kit draws with', () => {
    const m = buttonKit(readFileSync(FONT)).metrics;
    expect(m.unitsPerEm).toBe(1000);
    expect(m.advances[' ']).toBe(260);
    expect(m.advances['—']).toBe(1000); // em dash = 1 em
    expect(m.advances.A).toBeGreaterThan(m.advances.l!);
    expect(Object.keys(m.styles)).toEqual(['h1', 'h2', 'h3', 'body', 'caption', 'label', 'code', 'Button']);
    expect(m.advances['Ж']).toBeGreaterThan(0);
    expect(m.fallback).toBe(Math.max(...Object.values(m.advances)));
    expect(m.notdef).toBe(600); // advance of glyph 0 (.notdef) in Noto Sans, the box for a missing character
    // One line: size * A / upm + L * D / (A + D), A = 1069, D = 293 (rive-runtime line_breaker.cpp).
    expect(m.styles.h1!.firstLine).toBeCloseTo(42.8, 1);
    expect(m.styles.Button).toEqual({ size: 16, lineHeight: 20, firstLine: expect.closeTo(21.4, 1) });
    expect(m.styles.body!.firstLine).toBeCloseTo(22.3, 1);
  });
});

describe('kitgen: a kit draws primitives its own way (ADR-0021 p.3)', () => {
  /** The bytes of a .riv cut before each Artboard: the file head, then one slice per artboard. */
  const artboards = (riv: Uint8Array): Buffer[] => {
    const fields = new Map(Object.values(defs).flatMap((d): [number, string][] => Object.values(d.props)));
    const size: Record<string, number> = { double: 4, color: 4, bool: 1 };
    let i = 4; // "RIVE"
    const varuint = () => {
      let n = 0;
      for (let shift = 1; ; shift *= 128) {
        const b = riv[i++]!;
        n += (b & 127) * shift;
        if (b < 128) return n;
      }
    };
    for (let k = 0; k < 4; k++) varuint(); // major, minor, file id, the empty ToC
    const cuts = [0];
    while (i < riv.length) {
      const start = i;
      if (varuint() === defs.Artboard.type) cuts.push(start);
      for (let key = varuint(); key; key = varuint()) {
        const field = fields.get(key) ?? 'unknown';
        if (field === 'uint') varuint();
        else if (field === 'string' || field === 'bytes') {
          const n = varuint();
          i += n;
        } else i += size[field] ?? expect.fail(`key ${key}: ${field}`);
      }
    }
    return cuts.map((at, n) => Buffer.from(riv.subarray(at, cuts[n + 1])));
  };

  it('a primitive the kit draws changes only its artboard; the rest is the shared drawing', () => {
    const font = readFileSync(themeFont(BLUEPRINT.font!.file));
    // Blueprint without its own drawing: every artboard is the shared one, then only Divider is the kit's.
    const shared = { ...BLUEPRINT, draw: {} };
    const base = artboards(themeKit(shared, font).riv);
    const red = 0xffff0000;
    const kit = themeKit({ ...shared, draw: { Divider: ({ toned }) => toned('Divider', () => red) } }, font);
    const own = artboards(kit.riv);
    expect(own.length).toBe(1 + PRIMITIVES.length);
    expect(['head', ...PRIMITIVES].filter((_, n) => !own[n]!.equals(base[n]!))).toEqual(['Divider']);
    expect(kit.manifest).toEqual(themeKit(BLUEPRINT, font).manifest);
  });

  it('blueprint Select: open shows its own rim, the later layer invalid does not key it back', () => {
    let look: Look | undefined;
    const Select: Draw = (c) => (look = BLUEPRINT.draw!.Select!(c));
    themeKit({ ...BLUEPRINT, draw: { ...BLUEPRINT.draw, Select } }, readFileSync(themeFont(BLUEPRINT.font!.file)));
    const { open, invalid } = look!.switches!;
    const keyed = (keys: Key[]) => keys.map(([object, key]) => `${object}:${key}`);
    expect(open!('true')).not.toEqual(open!('false'));
    expect(keyed(open!('true')).filter((k) => keyed(invalid!('false')).includes(k))).toEqual([]);
  });

  it('refuses a drawing that does not make its own artboard', () => {
    const font = readFileSync(themeFont(BLUEPRINT.font!.file));
    expect(() => themeKit({ ...BLUEPRINT, draw: { Divider: DRAW.Dot } }, font)).toThrow('the drawing of Divider made the artboard Dot');
  });
});
