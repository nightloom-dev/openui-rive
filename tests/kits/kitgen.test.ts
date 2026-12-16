import { describe, expect, it } from 'vitest';
import { encodeRiv, obj, path } from '../../kits/kitgen/riv.ts';

// Byte layout of the runtime .riv format (rive-runtime runtime_header.hpp, runtime_object_reader.cpp).
describe('kitgen riv writer', () => {
  it('writes the header, then objects as typeKey, (key, value)*, 0', () => {
    const bytes = encodeRiv([
      obj('Backboard'),
      obj('Artboard', { name: 'B', width: 1, viewModelId: 300 }),
      obj('SolidColor', { parentId: 2, colorValue: 0xff102030 }),
      obj('ViewModelInstanceBoolean', { propertyValue: true }),
    ]);
    expect([...bytes]).toEqual([
      ...'RIVE'.split('').map((c) => c.charCodeAt(0)), 7, 6, 0, 0, // version 7.6, file id 0, empty ToC
      23, 0, // Backboard
      1, 4, 1, 66, 7, 0, 0, 0x80, 0x3f, 0xc7, 0x04, 0xac, 0x02, 0, // Artboard: name "B", width 1f, viewModelId 300
      18, 5, 2, 37, 0x30, 0x20, 0x10, 0xff, 0, // SolidColor: parentId, color uint32 LE
      0xc1, 0x03, 0xd1, 0x04, 1, 0, // ViewModelInstanceBoolean (449): propertyValue (593) true
    ]);
  });

  it('packs bind paths as varuints and rejects unknown properties', () => {
    expect([...path(0, 200)]).toEqual([0, 0xc8, 0x01]);
    expect(() => encodeRiv([{ kind: 'Shape', props: { colorValue: 1 } } as never])).toThrow('Shape.colorValue');
  });
});
