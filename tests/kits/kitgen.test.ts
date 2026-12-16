import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { lintManifest, parseKitMd } from '../../kits/kit-lint.ts';
import { buttonKit } from '../../kits/kitgen/button.ts';
import { FONT, kitFiles } from '../../kits/kitgen/build.ts';
import { checkDefs, type Class } from '../../kits/kitgen/check-keys.ts';
import { defs, encodeRiv, manifest, path, RivFile } from '../../kits/kitgen/riv.ts';

// Byte layout of the runtime .riv format (rive-runtime runtime_header.hpp, runtime_object_reader.cpp).
describe('kitgen riv writer', () => {
  it('writes the header, then objects as typeKey, (key, value)*, 0', () => {
    const f = new RivFile();
    f.add('Backboard');
    f.add('Artboard', { name: 'B', width: 1, viewModelId: 300 });
    f.add('SolidColor', { parentId: 2, colorValue: 0xff102030 });
    f.add('ViewModelInstanceBoolean', { propertyValue: true });
    expect([...f.bytes()]).toEqual([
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
    // Headers as check-keys reads them, built to agree with defs; then one key and one parent are changed.
    const classes = new Map<string, Class>([['Component', { parent: 'Core', props: new Map() }]]);
    for (const [kind, def] of Object.entries(defs) as [string, { type: number; props: object; id?: string }][]) {
      const props = new Map(Object.entries(def.props).map(([n, [key, field]]) => [n, { key, field }]));
      classes.set(kind, { typeKey: def.type, parent: def.id === 'slot' ? 'Component' : 'Core', props });
    }
    expect(checkDefs(classes)).toEqual([]);
    classes.get('SolidColor')!.props.set('colorValue', { key: 38, field: 'color' });
    classes.get('Fill')!.parent = 'Core';
    expect(checkDefs(classes)).toEqual(['Fill: does not claim an artboard slot',
      'SolidColor.colorValue: 37 color, headers 38 color']);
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

  it('metrics carry the font advances and the text styles the kit draws with', () => {
    const m = buttonKit(readFileSync(FONT)).metrics;
    expect(m.unitsPerEm).toBe(1000);
    expect(m.advances[' ']).toBe(260);
    expect(m.advances['—']).toBe(1000); // em dash = 1 em
    expect(m.advances.A).toBeGreaterThan(m.advances.l!);
    expect(Object.keys(m.styles)).toEqual(['h1', 'h2', 'h3', 'body', 'caption', 'label', 'code', 'Button']);
    expect(m.advances['Ж']).toBeGreaterThan(0);
    expect(m.fallback).toBe(Math.max(...Object.values(m.advances)));
    // One line: size * A / upm + L * D / (A + D), A = 1069, D = 293 (rive-runtime line_breaker.cpp).
    expect(m.styles.h1!.firstLine).toBeCloseTo(42.8, 1);
    expect(m.styles.Button).toEqual({ size: 16, lineHeight: 20, firstLine: expect.closeTo(21.4, 1) });
    expect(m.styles.body!.firstLine).toBeCloseTo(22.3, 1);
  });
});
