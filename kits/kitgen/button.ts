// Probe kit: artboard `Button` on Layouts with view model ButtonVM, global view model Tokens and state machine SM,
// written from code (spike openui_rive-ejy.11). Run: node kits/kitgen/button.ts [font.ttf]
// → playground/probe/gen/button.riv
import { readFileSync, writeFileSync } from 'node:fs';
import { encodeRiv, obj, path, type RivObject } from './riv.ts';

const W = 200;
const H = 60;
const IDLE = 0xff3b6cf6;
const HOVER = 0xffe8590c;
const COLOR_KEY = 37; // SolidColor.colorValue
const OPACITY_KEY = 18; // WorldTransformComponent.opacity
const TEXT_KEY = 268; // TextValueRun.text
const RADIUS_KEY = 640; // LayoutComponentStyle.cornerRadiusTL
const BOOL_KEY = 634; // BindablePropertyBoolean.propertyValue
const TRIGGER_KEY = 686; // BindablePropertyTrigger.propertyValue
const TO_SOURCE = 1;

// View models in file order and their property ids (index in the view model). Bind path = [vm, property].
const VM = { button: 0, tokens: 1 };
const P = { hover: 0, label: 1, variant: 2, enter: 3, radius: 0 };

export function buttonRiv(font: Uint8Array): Uint8Array {
  const out: RivObject[] = [];
  let slot = 0;
  // Components take the next index of the artboard object list (0 = the artboard); ids point there.
  const c = (o: RivObject) => (out.push(o), slot++);
  const x = (...o: RivObject[]) => void out.push(...o);

  x(obj('Backboard'));
  x(obj('FontAsset', { name: 'Label', assetId: 0 }), obj('FileAssetContents', { bytes: font }));
  x(obj('DataEnumCustom', { name: 'ButtonVariant' }),
    ...['primary', 'secondary', 'tertiary', 'danger'].map((key) => obj('DataEnumValue', { key })));
  x(
    obj('ViewModel', { name: 'ButtonVM' }),
    obj('ViewModelPropertyBoolean', { name: 'hover' }),
    obj('ViewModelPropertyString', { name: 'label' }),
    obj('ViewModelPropertyEnumCustom', { name: 'variant', enumId: 0 }),
    obj('ViewModelPropertyTrigger', { name: 'enter' }),
    obj('ViewModel', { name: 'Tokens', viewModelType: 2 }),
    obj('ViewModelPropertyNumber', { name: 'radius' }),
    obj('ViewModelInstance', { name: 'Default', viewModelId: VM.button }),
    obj('ViewModelInstanceBoolean', { viewModelPropertyId: P.hover, propertyValue: false }),
    obj('ViewModelInstanceString', { viewModelPropertyId: P.label, propertyValue: 'Button' }),
    obj('ViewModelInstanceEnum', { viewModelPropertyId: P.variant, propertyValue: 0 }),
    obj('ViewModelInstanceTrigger', { viewModelPropertyId: P.enter }),
    obj('ViewModelInstance', { name: 'Default', viewModelId: VM.tokens }),
    obj('ViewModelInstanceNumber', { viewModelPropertyId: P.radius, propertyValue: 12 }),
  );

  c(obj('Artboard', { name: 'Button', width: W, height: H, styleId: 1, viewModelId: VM.button }));
  c(obj('LayoutComponentStyle', { parentId: 0 }));
  const bg = c(obj('LayoutComponent', { name: 'bg', parentId: 0, width: W, height: H, styleId: slot + 1 }));
  c(obj('LayoutComponentStyle', { parentId: bg, layoutWidthScaleType: 1, layoutHeightScaleType: 1,
    layoutAlignmentType: 4, linkCornerRadius: true, cornerRadiusTL: 12 }));
  x(obj('DataBindContext', { propertyKey: RADIUS_KEY, sourcePathIds: path(VM.tokens, P.radius) }));
  const bgFill = c(obj('Fill', { parentId: bg }));
  const bgColor = c(obj('SolidColor', { parentId: bgFill, colorValue: IDLE }));
  const text = c(obj('Text', { name: 'label', parentId: bg, alignValue: 2, verticalAlignValue: 2 }));
  const style = c(obj('TextStylePaint', { parentId: text, fontSize: 20, fontAssetId: 0 }));
  const textFill = c(obj('Fill', { parentId: style }));
  c(obj('SolidColor', { parentId: textFill, colorValue: 0xffffffff }));
  c(obj('TextValueRun', { parentId: text, styleId: style, text: 'Button' }));
  x(obj('DataBindContext', { propertyKey: TEXT_KEY, sourcePathIds: path(VM.button, P.label) }));

  // Animations: 0 idle, 1 hover (one color key each), 2 enter (bg opacity 0 → 1 in 30 frames).
  for (const [name, color] of [['idle', IDLE], ['hover', HOVER]] as const) {
    x(
      obj('LinearAnimation', { name, fps: 60, duration: 1 }),
      obj('KeyedObject', { objectId: bgColor }),
      obj('KeyedProperty', { propertyKey: COLOR_KEY }),
      obj('KeyFrameColor', { frame: 0, value: color }),
    );
  }
  x(
    obj('LinearAnimation', { name: 'enter', fps: 60, duration: 30 }),
    obj('KeyedObject', { objectId: bg }),
    obj('KeyedProperty', { propertyKey: OPACITY_KEY }),
    obj('KeyFrameDouble', { frame: 0, value: 0, interpolationType: 1 }), // 0 hold, 1 linear
    obj('KeyFrameDouble', { frame: 30, value: 1 }),
  );

  // A view model value as the left side of a transition condition, through a BindableProperty.
  const vmValue = (bindable: RivObject, key: number, property: number) => [
    bindable,
    obj('DataBindContext', { propertyKey: key, sourcePathIds: path(VM.button, property) }),
    obj('TransitionPropertyViewModelComparator'),
  ];
  const hoverIs = (value: boolean) => [
    obj('TransitionViewModelCondition', { opValue: 0 }),
    ...vmValue(obj('BindablePropertyBoolean'), BOOL_KEY, P.hover),
    obj('TransitionValueBooleanComparator', { value }),
  ];
  // Pointer listener on bg that writes hover = value to the view model.
  const setHoverOn = (listenerTypeValue: number, value: boolean) => [
    obj('StateMachineListenerSingle', { targetId: bg, listenerTypeValue }),
    obj('BindablePropertyBoolean', { propertyValue: value }),
    obj('DataBindContext', { propertyKey: BOOL_KEY, flags: TO_SOURCE, sourcePathIds: path(VM.button, P.hover) }),
    obj('ListenerViewModelChange'),
  ];
  // Layer states by index: 0 entry, 1 any, 2 exit, 3 idle, 4 hover, 5 enter. Transitions follow their state.
  x(
    obj('StateMachine', { name: 'SM' }),
    obj('StateMachineLayer', { name: 'main' }),
    obj('EntryState'),
    obj('StateTransition', { stateToId: 3 }),
    obj('AnyState'),
    obj('StateTransition', { stateToId: 5 }),
    obj('TransitionViewModelCondition', { opValue: 0 }),
    ...vmValue(obj('BindablePropertyTrigger'), TRIGGER_KEY, P.enter),
    obj('TransitionValueTriggerComparator'),
    obj('ExitState'),
    obj('AnimationState', { animationId: 0 }),
    obj('StateTransition', { stateToId: 4 }),
    ...hoverIs(true),
    obj('AnimationState', { animationId: 1 }),
    obj('StateTransition', { stateToId: 3 }),
    ...hoverIs(false),
    obj('AnimationState', { animationId: 2 }),
    obj('StateTransition', { stateToId: 3, flags: 4 | 8, exitTime: 100 }),
    ...setHoverOn(0, true),
    ...setHoverOn(1, false),
  );
  return encodeRiv(out);
}

if (import.meta.main) {
  const font = process.argv[2] ?? '/usr/share/fonts/truetype/noto/NotoMono-Regular.ttf';
  const target = new URL('../../playground/probe/gen/button.riv', import.meta.url);
  writeFileSync(target, buttonRiv(readFileSync(font)));
  console.log(`wrote ${target.pathname}`);
}
