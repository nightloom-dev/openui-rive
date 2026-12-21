// b49.158 (ADR-0021 п.5): Surface.pulse in the real runtime — the answer's layer lies over the whole card and takes no
// room from it, the trigger plays the answer and returns to idle. How it looks: kit-compare (frames in the task).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { openArtboard, riveNode } from './rive-node.ts';

const kit = (name: string) => new Uint8Array(readFileSync(new URL(`../../kits/${name}.riv`, import.meta.url)));

describe.each(['atelier', 'blueprint', 'hardware'])('%s Surface.pulse (real runtime)', (name) => {
  it('the layer covers the card from its top left corner; the card keeps its width', async () => {
    const o = await openArtboard(await riveNode(), kit(name), 'Surface');
    o.ab.width = 300;
    o.ab.height = 200;
    for (let i = 0; i < 10; i++) o.step(0.1);
    const at = (n: string) => { const t = o.ab.node(n).worldTransform(); return [t.tx, t.ty]; };
    expect(at('pulse')).toEqual([0, 0]);
    expect(at('plate')).toEqual(name === 'blueprint' ? [0.5, 0.5] : [0, 0]);
    if (name === 'blueprint') expect(at('tr')).toEqual([299, 0]); // the plate still spans the card
    o.dispose();
  });

  it('the trigger plays the answer once, then the layer is idle again', async () => {
    const o = await openArtboard(await riveNode(), kit(name), 'Surface');
    const played = () => Array.from({ length: o.sm.stateChangedCount() }, (_, i) => o.sm.stateChangedNameByIndex(i));
    o.step();
    expect(played()).not.toContain('pulse');
    o.vmi.trigger('pulse').trigger();
    o.step();
    expect(played()).toContain('pulse');
    const after: string[] = [];
    for (let i = 0; i < 61; i++) { o.step(); after.push(...played()); }
    expect(after).toContain('idle');
    expect(after).not.toContain('pulse');
    o.dispose();
  });
});
