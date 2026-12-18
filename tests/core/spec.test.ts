import { createStreamingParser, type LibraryJSONSchema } from '@openuidev/lang-core';
import { describe, expect, it } from 'vitest';
import spec from '../../spec/openui-library.json';

// Core tier: 17 essential components present in openuiLibrary with expected names.
const T1 = [
  'Stack', 'Card', 'CardHeader', 'TextContent', 'Button', 'Buttons', 'Form', 'FormControl', 'Input',
  'Select', 'SelectItem', 'Tabs', 'TabItem', 'Table', 'Col', 'BarChart', 'Series',
];

describe('spec/openui-library.json', () => {
  it('root = Stack and includes all core tier components', () => {
    expect(spec.root).toBe('Stack');
    for (const name of T1) expect(spec.components, name).toHaveProperty(name);
  });

  it('streaming parser accepts the spec and parses a program without errors', () => {
    const parser = createStreamingParser(spec.schema as LibraryJSONSchema, spec.root);
    const src = 'root = Stack([h, b])\nh = CardHeader("Title")\nb = Button("Go")\n';
    const res = parser.push(src, true);
    expect(res.root).not.toBeNull();
    expect(res.meta.errors).toEqual([]);
    expect(res.root?.typeName).toBe('Stack');
  });
});
