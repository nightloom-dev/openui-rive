import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { openArtboard, riveNode } from './rive-node.ts';

// Input.selX / Input.selW (KIT.md): the selection bar's start and width in px. The real runtime in Node draws nothing,
// so this proves the kit file carries both number properties and takes values; the pixels are e2e ac-15-editorial.
describe.each(['editorial', 'arcade', 'blueprint', 'hud'])('%s Input selection', (kit) => {
  it('has number view model props selX and selW that hold what the host writes', async () => {
    const rive = await riveNode();
    const o = await openArtboard(rive, new Uint8Array(readFileSync(new URL(`../../kits/${kit}.riv`, import.meta.url))), 'Input');
    o.ab.width = 240;
    o.ab.height = 36;
    const props = Object.fromEntries(o.vm.getProperties().map((p: { name: string; type: string }) => [p.name, p.type]));
    expect(props).toMatchObject({ selX: 'number', selW: 'number' });
    o.vmi.number('selX').value = 12;
    o.vmi.number('selW').value = 40;
    o.step();
    expect([o.vmi.number('selX').value, o.vmi.number('selW').value]).toEqual([12, 40]);
    o.dispose();
  });
});
