import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { coverage, statusLine } from '../../playground/gallery/coverage';
import { createCore } from '../../src/index';
import library from '../../spec/openui-library.json';

const gallery = fs.readFileSync('spec/gallery.oui', 'utf8');
const names = Object.keys(library.components);

describe('gallery coverage', () => {
  it('the real gallery calls all 82 library components (tests/core/gallery.test.ts has no exclusions)', () => {
    const c = coverage(gallery, names);
    expect(c.total).toBe(82);
    expect(c.missing).toEqual([]);
    expect(c.used).toHaveLength(82);
  });

  it('counts calls to known components once, ignores unknown names and names inside strings', () => {
    const c = coverage('root = Stack([Card([TextContent("Button(1)")]), Card([]), Nope("x")])', ['Stack', 'Card', 'TextContent', 'Button']);
    expect(c.used.sort()).toEqual(['Card', 'Stack', 'TextContent']);
    expect(c.missing).toEqual(['Button']);
  });

  it('comments (// and #) and single-quoted strings are not calls', () => {
    const c = coverage("root = Stack([t]) // Button(\n# Card(\nt = Text('Tag(x)')", ['Stack', 'Text', 'Button', 'Card', 'Tag']);
    expect(c.used.sort()).toEqual(['Stack', 'Text']);
  });

  it('an empty program renders nothing: everything is missing', () => {
    expect(coverage('', ['A', 'B'])).toEqual({ used: [], missing: ['A', 'B'], total: 2 });
  });

  it('status line', () => {
    expect(statusLine(82, 82, 0)).toBe('82 of 82 library components used by the gallery program (spec/openui-library.json) · errors: 0');
  });
});

describe('gallery in Core', () => {
  // The e2e walks the tabs the same way: tab labels are the nodes with role 'tab' (as the DOM mirror takes them).
  it('six tabs, each scene without Fallback and Ghost, no errors', () => {
    const core = createCore();
    core.push(gallery);
    core.end();
    const tabs = core.layout(1280).nodes.filter((n) => n.role === 'tab');
    expect(tabs).toHaveLength(6);
    for (const t of tabs) {
      core.dispatch({ type: 'click', key: t.key });
      const prims = core.layout(1280).nodes.map((n) => n.primitive);
      expect(prims).not.toContain('Fallback');
      expect(prims).not.toContain('Ghost');
      expect(prims.length).toBeGreaterThan(20);
    }
    expect(core.errors()).toEqual([]);
  });

  // Modal, Image and ImageBlock are in the program text but drawn only once the dialog is open ($open).
  it('"Open dialog" opens the modal: scrim, surface and images, no Fallback or Ghost', () => {
    const core = createCore();
    core.push(gallery);
    core.end();
    const closed = core.layout(1280);
    const open = closed.nodes.find((n) => n.role === 'button' && n.label === 'Open dialog')!;
    expect(open).toBeDefined();
    expect(closed.nodes.some((n) => n.key.startsWith('demoModal'))).toBe(false);
    core.dispatch({ type: 'click', key: open.key });
    const s = core.layout(1280);
    const modal = s.nodes.filter((n) => n.key.startsWith('demoModal'));
    const prims = s.nodes.map((n) => n.primitive);
    expect(prims).not.toContain('Fallback');
    expect(prims).not.toContain('Ghost');
    expect(s.nodes.length).toBeGreaterThan(closed.nodes.length);
    expect(modal.map((n) => n.primitive)).toEqual(expect.arrayContaining(['Scrim', 'Surface']));
    expect(modal.filter((n) => n.primitive === 'Image')).toHaveLength(2); // Image and ImageBlock
    expect(core.errors()).toEqual([]);
  });
});
