// b49.160 (AC-30, ADR-0021): Blueprint's own sheet, title rule and divider lie where the reference draws them, in the
// real runtime: the contour stops 8 px short of the corner crosses and is drawn clockwise on enter; a title's rule
// adds nothing to the height the text hugs.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { themeFont } from '../../kits/kitgen/build.ts';
import { RivFile } from '../../kits/kitgen/riv.ts';
import { themeKit } from '../../kits/kitgen/theme.ts';
import { BLUEPRINT } from '../../kits/kitgen/themes.ts';
import { openArtboard, riveNode } from './rive-node.ts';

const riv = new Uint8Array(readFileSync(new URL('../../kits/blueprint.riv', import.meta.url)));

async function open(name: string, width: number, height: number, bytes = riv) {
  const o = await openArtboard(await riveNode(), bytes, name);
  o.ab.width = width;
  o.ab.height = height;
  const settle = () => {
    for (let i = 0; i < 10; i++) o.step(0.1); // switch layers blend over their first steps
  };
  settle();
  const at = (node: string) => {
    const t = o.ab.node(node).worldTransform();
    return [t.tx, t.ty];
  };
  return { ...o, at, settle };
}

describe('Blueprint materials (real runtime)', () => {
  it('Surface: crosses on the corners, the contour 8 px short of them, drawn clockwise on enter', async () => {
    const o = await open('Surface', 240, 160);
    expect(['tl', 'tr', 'br', 'bl'].map(o.at)).toEqual([[0, 0], [239, 0], [239, 159], [0, 159]]);
    // The bottom edge grows from its right end, the left one from its bottom end: where they start shows their length.
    const edges = ['edge-top', 'edge-right', 'edge-bottom', 'edge-left'];
    expect(edges.map(o.at)).toEqual([[8, 0], [239, 8], [8, 159], [0, 8]]);
    o.vmi.trigger('enter').trigger();
    for (let i = 0; i < 15; i++) o.step(1 / 60);
    const [bottom = 0] = o.at('edge-bottom');
    expect(bottom).toBeGreaterThan(8 + 224 / 4); // the pen is on the bottom edge, past a quarter of it
    expect(bottom).toBeLessThan(232 - 224 / 4);
    expect(o.at('edge-left')).toEqual([0, 152]); // not begun
    o.settle();
    expect(edges.map(o.at)).toEqual([[8, 0], [239, 8], [8, 159], [0, 8]]);
    // A header rules off its whole bottom, between the hidden corners.
    o.vmi.enum('variant').value = 'header';
    o.settle();
    expect(o.at('edge-bottom')).toEqual([1, 159]);
    o.dispose();
  });

  // b49.180: the runtime clips an artboard to its bounds unless told not to, which cut a cross down to the quarter inside
  // the sheet. The runtime in Node draws nothing, so the flag is read from what the generator writes.
  it('Surface: the artboard does not clip, a cross stands whole past the corner', () => {
    const artboards: Record<string, unknown>[] = [];
    const add = RivFile.prototype.add;
    const spy = vi.spyOn(RivFile.prototype, 'add').mockImplementation(function (this: RivFile, kind, props) {
      if (kind === 'Artboard') artboards.push(props ?? {});
      return add.call(this, kind, props);
    });
    try { themeKit(BLUEPRINT, readFileSync(themeFont(BLUEPRINT.font!.file))); } finally { spy.mockRestore(); }
    expect(artboards.find((p) => p.name === 'Surface')?.clip).toBe(false);
  });

  it('Text: a title is ruled off on the last pixel row of its line box, and keeps its height', async () => {
    // The same text in Blueprint drawn by the shared Text: the height the rule must not change.
    const shared = themeKit({ ...BLUEPRINT, draw: {} }, readFileSync(themeFont(BLUEPRINT.font!.file))).riv;
    const [ruled, plain] = await Promise.all([riv, new Uint8Array(shared)].map(async (bytes) => {
      const o = await open('Text', 240, 24, bytes);
      o.vmi.string('text').value = 'Revenue by quarter';
      o.vmi.enum('style').value = 'h3';
      o.settle();
      const height = o.ab.bounds.maxY - o.ab.bounds.minY;
      const at = bytes === riv ? [o.at('rule'), o.at('end')] : [];
      o.dispose();
      return { height, at };
    }));
    expect(ruled!.height).toBeGreaterThan(0);
    expect(ruled!.height).toBe(plain!.height);
    expect(ruled!.at).toEqual([[0, ruled!.height - 1], [239, ruled!.height - 1]]);
  });

  it('Divider: the line spans the rect, a tick at each end', async () => {
    const o = await open('Divider', 240, 1);
    expect([o.at('rule'), o.at('end')]).toEqual([[0, 0], [239, 0]]);
    o.dispose();
  });
});
