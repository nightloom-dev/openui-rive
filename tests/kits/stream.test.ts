import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { openArtboard, riveNode } from './rive-node.ts';

const kit = new Uint8Array(readFileSync(new URL('../../kits/editorial.riv', import.meta.url)));

describe('stream telemetry in the real runtime', () => {
  it('global Stream: phase enum, tokenRate and stalledMs', async () => {
    const rive = await riveNode();
    const file = await rive.load(new Uint8Array(kit));
    const vm = file.viewModelByName('Stream')!;
    expect(Object.fromEntries(vm.getProperties().map((p) => [p.name, p.type]))).toEqual({
      phase: 'enumType', tokenRate: 'number', stalledMs: 'number' });
    const vmi = vm.defaultInstance();
    expect(vmi.enum('phase').value).toBe('idle');
    vmi.number('tokenRate').value = 0.5;
    expect(vmi.number('tokenRate').value).toBe(0.5);
    vmi.unref();
    file.unref();
  });

  it('patched plays the flash on every artboard, then returns to idle; nothing plays without it', async () => {
    const rive = await riveNode();
    for (const name of ['Text', 'Surface', 'Button']) {
      const o = await openArtboard(rive, kit, name);
      const played = () => {
        const names: string[] = [];
        for (let i = 0; i < o.sm.stateChangedCount(); i++) names.push(o.sm.stateChangedNameByIndex(i));
        return names;
      };
      o.step();
      expect(played(), name).not.toContain('patched');
      o.vmi.trigger('patched').trigger();
      o.step();
      expect(played(), name).toContain('patched');
      for (let i = 0; i < 60; i++) o.step();
      o.step();
      expect(played(), name).not.toContain('patched');
      o.dispose();
    }
  });

  it('reveal is a number view model prop of Text and Surface (the default instance shows 1; a new one is 0: the host sets it)', async () => {
    const rive = await riveNode();
    for (const name of ['Text', 'Surface']) {
      const o = await openArtboard(rive, kit, name);
      const fresh = o.file.defaultArtboardViewModel(o.ab).defaultInstance();
      expect(fresh.number('reveal').value, name).toBe(1);
      fresh.unref();
      o.vmi.number('reveal').value = 0.25;
      o.step();
      expect(o.vmi.number('reveal').value, name).toBe(0.25);
      o.dispose();
    }
  });
});
