// Probe kit: artboard `Button` on Layouts with view model ButtonVM, global view model Tokens and state machine SM.
import type { Manifest } from '../kit-lint.ts';
import { manifest, path, RivFile } from './riv.ts';
import { fontMetrics, type Metrics, type TextStyle } from './metrics.ts';

export type KitOutput = { riv: Uint8Array; manifest: Manifest; metrics: Metrics };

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
const TOKENS = { space: 8, radius: 12, textScale: 1, springStiffness: 170, springDamping: 26, enterStagger: 30 };
const STYLES: Record<string, TextStyle> = {
  h1: { size: 32, lineHeight: 40 }, h2: { size: 24, lineHeight: 32 }, h3: { size: 20, lineHeight: 28 },
  body: { size: 16, lineHeight: 24 }, caption: { size: 12, lineHeight: 16 }, label: { size: 14, lineHeight: 20 },
  code: { size: 14, lineHeight: 20 }, Button: { size: 16, lineHeight: 20 },
};

export function buttonKit(font: Uint8Array): KitOutput {
  const f = new RivFile();
  f.add('Backboard');
  const fontId = f.add('FontAsset', { name: 'NotoSans', assetId: 0 });
  f.add('FileAssetContents', { bytes: font });
  const variantEnum = f.add('DataEnumCustom', { name: 'ButtonVariant' });
  for (const key of ['primary', 'secondary', 'tertiary', 'danger']) f.add('DataEnumValue', { key });

  const vm = f.add('ViewModel', { name: 'ButtonVM' });
  const P = {
    hover: f.add('ViewModelPropertyBoolean', { name: 'hover' }),
    pressed: f.add('ViewModelPropertyBoolean', { name: 'pressed' }),
    focused: f.add('ViewModelPropertyBoolean', { name: 'focused' }),
    disabled: f.add('ViewModelPropertyBoolean', { name: 'disabled' }),
    label: f.add('ViewModelPropertyString', { name: 'label' }),
    variant: f.add('ViewModelPropertyEnumCustom', { name: 'variant', enumId: variantEnum }),
    enter: f.add('ViewModelPropertyTrigger', { name: 'enter' }),
    exit: f.add('ViewModelPropertyTrigger', { name: 'exit' }),
  };
  const tokens = f.add('ViewModel', { name: 'Tokens', viewModelType: 2 });
  const T = Object.fromEntries(Object.keys(TOKENS).map((name) => [name, f.add('ViewModelPropertyNumber', { name })]));

  f.add('ViewModelInstance', { name: 'Default', viewModelId: vm });
  for (const b of ['hover', 'pressed', 'focused', 'disabled'] as const) {
    f.add('ViewModelInstanceBoolean', { viewModelPropertyId: P[b], propertyValue: false });
  }
  f.add('ViewModelInstanceString', { viewModelPropertyId: P.label, propertyValue: 'Button' });
  f.add('ViewModelInstanceEnum', { viewModelPropertyId: P.variant, propertyValue: 0 });
  f.add('ViewModelInstanceTrigger', { viewModelPropertyId: P.enter });
  f.add('ViewModelInstanceTrigger', { viewModelPropertyId: P.exit });
  f.add('ViewModelInstance', { name: 'Default', viewModelId: tokens });
  for (const [name, value] of Object.entries(TOKENS)) {
    f.add('ViewModelInstanceNumber', { viewModelPropertyId: T[name], propertyValue: value });
  }

  // A layout's style is the object right after it. The artboard is slot 0 of its own list, so its style is 1.
  const artboard = f.add('Artboard', { name: 'Button', width: W, height: H, styleId: 1, viewModelId: vm });
  f.add('LayoutComponentStyle', { parentId: artboard });
  const bg = f.add('LayoutComponent', { name: 'bg', parentId: artboard, width: W, height: H,
    styleId: f.peek('slot') + 1 });
  f.add('LayoutComponentStyle', { parentId: bg, layoutWidthScaleType: 1, layoutHeightScaleType: 1,
    layoutAlignmentType: 4, linkCornerRadius: true, cornerRadiusTL: TOKENS.radius });
  f.add('DataBindContext', { propertyKey: RADIUS_KEY, sourcePathIds: path(tokens, T.radius!) });
  const bgFill = f.add('Fill', { parentId: bg });
  const bgColor = f.add('SolidColor', { parentId: bgFill, colorValue: IDLE });
  // The text box fills bg (stretch), so the line is centered by vertical alignment.
  const text = f.add('Text', { name: 'label', parentId: bg, alignValue: 2, verticalAlignValue: 2 });
  const style = f.add('TextStylePaint', { parentId: text, fontSize: STYLES.Button!.size,
    lineHeight: STYLES.Button!.lineHeight, fontAssetId: fontId });
  const textFill = f.add('Fill', { parentId: style });
  f.add('SolidColor', { parentId: textFill, colorValue: 0xffffffff });
  f.add('TextValueRun', { parentId: text, styleId: style, text: 'Button' });
  f.add('DataBindContext', { propertyKey: TEXT_KEY, sourcePathIds: path(vm, P.label) });
  const ease = f.add('CubicEaseInterpolator', { x1: 0.25, y1: 0.1, x2: 0.25, y2: 1 });

  const anim: Record<string, number> = {};
  for (const [name, color] of [['idle', IDLE], ['hover', HOVER]] as const) {
    anim[name] = f.add('LinearAnimation', { name, fps: 60, duration: 1 });
    f.add('KeyedObject', { objectId: bgColor });
    f.add('KeyedProperty', { propertyKey: COLOR_KEY });
    f.add('KeyFrameColor', { frame: 0, value: color });
  }
  anim.enter = f.add('LinearAnimation', { name: 'enter', fps: 60, duration: 30 });
  f.add('KeyedObject', { objectId: bg });
  f.add('KeyedProperty', { propertyKey: OPACITY_KEY });
  f.add('KeyFrameDouble', { frame: 0, value: 0, interpolationType: 2, interpolatorId: ease }); // 2 cubic
  f.add('KeyFrameDouble', { frame: 30, value: 1 });

  // A view model value as the left side of a transition condition, through a BindableProperty.
  const vmValue = (bindable: 'BindablePropertyBoolean' | 'BindablePropertyTrigger', key: number, prop: number) => {
    f.add(bindable);
    f.add('DataBindContext', { propertyKey: key, sourcePathIds: path(vm, prop) });
    f.add('TransitionPropertyViewModelComparator');
  };
  const hoverIs = (value: boolean) => {
    f.add('TransitionViewModelCondition', { opValue: 0 });
    vmValue('BindablePropertyBoolean', BOOL_KEY, P.hover);
    f.add('TransitionValueBooleanComparator', { value });
  };
  // Layer states by id; a transition follows its source state and names its target by id.
  const S = { entry: 0, any: 1, exit: 2, idle: 3, hover: 4, enter: 5 };
  const state = (id: number, expected: number) => {
    if (id !== expected) throw new Error(`state id ${id}, expected ${expected}`);
  };
  const transition = (to: number, props = {}) => f.add('StateTransition', { stateToId: to, ...props });
  f.add('StateMachine', { name: 'SM' });
  f.add('StateMachineLayer', { name: 'main' });
  state(f.add('EntryState'), S.entry);
  transition(S.idle);
  state(f.add('AnyState'), S.any);
  transition(S.enter);
  f.add('TransitionViewModelCondition', { opValue: 0 });
  vmValue('BindablePropertyTrigger', TRIGGER_KEY, P.enter);
  f.add('TransitionValueTriggerComparator');
  state(f.add('ExitState'), S.exit);
  state(f.add('AnimationState', { animationId: anim.idle }), S.idle);
  transition(S.hover);
  hoverIs(true);
  state(f.add('AnimationState', { animationId: anim.hover }), S.hover);
  transition(S.idle);
  hoverIs(false);
  state(f.add('AnimationState', { animationId: anim.enter }), S.enter);
  transition(S.idle, { flags: 4 | 8, exitTime: 100 });
  // Pointer enter/exit on bg write hover to the view model.
  for (const [listenerTypeValue, value] of [[0, true], [1, false]] as const) {
    f.add('StateMachineListenerSingle', { targetId: bg, listenerTypeValue });
    f.add('BindablePropertyBoolean', { propertyValue: value });
    f.add('DataBindContext', { propertyKey: BOOL_KEY, flags: TO_SOURCE, sourcePathIds: path(vm, P.hover) });
    f.add('ListenerViewModelChange');
  }

  return { riv: f.bytes(), manifest: manifest(f), metrics: fontMetrics(font, 'NotoSans-Regular', STYLES) };
}
