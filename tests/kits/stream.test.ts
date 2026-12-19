import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { themeKit } from '../../kits/kitgen/theme.ts';
import { BLUEPRINT } from '../../kits/kitgen/themes.ts';
import { FONT } from '../../kits/kitgen/build.ts';
import { path, RivFile } from '../../kits/kitgen/riv.ts';
import { openArtboard, riveNode } from './rive-node.ts';

const kit = new Uint8Array(readFileSync(new URL('../../kits/blueprint.riv', import.meta.url)));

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
      const after: string[] = [];
      for (let i = 0; i < 61; i++) {
        o.step();
        after.push(...played());
      }
      expect(after, name).toContain('idle');
      expect(after.at(-1), name).toBe('idle');
      o.dispose();
    }
  });

  it('reveal is a number view model prop of Text and Surface (the default instance shows 1)', async () => {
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

  // The runtime in Node has no opacity getter and no renderer, so the bind is read from what the generator writes:
  // the objects of the Blueprint kit, as RivFile.add receives them.
  it('reveal drives the opacity of the text box in Text and of the plate in Surface, not of the root', () => {
    const OPACITY = 18; // WorldTransformComponent.opacity
    const seen: { kind: string; props: Record<string, unknown>; id: number }[] = [];
    const add = RivFile.prototype.add;
    const spy = vi.spyOn(RivFile.prototype, 'add').mockImplementation(function (this: RivFile, kind, props) {
      const id = add.call(this, kind, props);
      seen.push({ kind, props: (props ?? {}) as Record<string, unknown>, id });
      return id;
    });
    try { themeKit(BLUEPRINT, readFileSync(FONT)); } finally { spy.mockRestore(); }
    const at = (kind: string, name: string) => seen.findIndex((o) => o.kind === kind && o.props.name === name);
    for (const [name, owner] of [['Text', { kind: 'Text', name: 'text' }], ['Surface', { kind: 'LayoutComponent', name: 'plate' }]] as const) {
      const vm = seen[at('ViewModel', `${name}VM`)]!;
      const vmEnd = seen.findIndex((o, i) => i > seen.indexOf(vm) && o.kind === 'ViewModel');
      const reveal = seen.slice(seen.indexOf(vm), vmEnd < 0 ? undefined : vmEnd).find((o) => o.props.name === 'reveal')!;
      const binds = seen.map((o, i) => ({ o, i })).filter(({ o }) => o.kind === 'DataBindContext' && o.props.propertyKey === OPACITY
        && `${o.props.sourcePathIds}` === `${path(vm.id, reveal.id)}`);
      expect(binds, name).toHaveLength(1);
      const target = seen[binds[0]!.i - 1]!;
      expect({ kind: target.kind, name: target.props.name }, name).toEqual(owner);
    }
  });

  // No opacity getter in the Node runtime: read the flash keys as the generator writes them. The dip must sit
  // mid-flash on the artboard's own opacity (an artboard has no id of its own: the KeyedObject after 'patched').
  it('patched dips the artboard opacity to FLASH_DIP in the middle of the flash and is back at 1 at its end', () => {
    const OPACITY = 18; // WorldTransformComponent.opacity
    const seen: { kind: string; props: Record<string, unknown> }[] = [];
    const add = RivFile.prototype.add;
    const spy = vi.spyOn(RivFile.prototype, 'add').mockImplementation(function (this: RivFile, kind, props) {
      seen.push({ kind, props: (props ?? {}) as Record<string, unknown> });
      return add.call(this, kind, props);
    });
    try { themeKit(BLUEPRINT, readFileSync(FONT)); } finally { spy.mockRestore(); }
    const starts = seen.flatMap((o, i) => (o.kind === 'LinearAnimation' && o.props.name === 'patched' ? [i] : []));
    expect(starts.length).toBeGreaterThan(0);
    for (const at of starts) {
      const dur = seen[at]!.props.duration as number;
      const rest = seen.slice(at + 1);
      const end = rest.findIndex((o) => o.kind === 'LinearAnimation');
      const keys = rest.slice(0, end < 0 ? undefined : end);
      expect(keys.find((o) => o.kind === 'KeyedProperty')!.props.propertyKey).toBe(OPACITY);
      const frames = keys.filter((o) => o.kind === 'KeyFrameDouble').map((o) => [o.props.frame, o.props.value]);
      expect(frames).toEqual([[0, 1], [dur / 2, 0.55], [dur, 1]]);
    }
  });

  // Runtime in Node has no opacity getter and no renderer (the webgl2 build has no CanvasRenderer), so what shows on
  // screen (the artboard's opacity reaching the children) is covered in browser e2e; here we verify the state machine
  // and the objects the generator keys.
  it('patched during enter or exit does not restart, cut short or undo the root fade (layer `patch` is independent)', async () => {
    const rive = await riveNode();
    for (const name of ['Text', 'Surface', 'Button']) {
      const run = async (first: string) => {
        const o = await openArtboard(rive, kit, name);
        const seen: string[] = [];
        const step = () => {
          o.step();
          for (let i = 0; i < o.sm.stateChangedCount(); i++) seen.push(o.sm.stateChangedNameByIndex(i));
        };
        o.vmi.trigger(first).trigger();
        step();
        for (let i = 0; i < 3; i++) step();
        o.vmi.trigger('patched').trigger();
        for (let i = 0; i < 90; i++) step();
        o.dispose();
        return seen;
      };
      const entered = await run('enter');
      expect(entered, name).toContain('patched');
      expect(entered.filter((n) => n.startsWith('enter')), name).toHaveLength(1);
      expect(entered, name).toContain('idle');
      expect(entered.indexOf('shown', entered.findIndex((n) => n.startsWith('enter'))), name).toBeGreaterThan(-1);
      expect(entered, name).not.toContain('exit');
      const exited = await run('exit');
      expect(exited, name).toContain('patched');
      expect(exited.filter((n) => n === 'exit'), name).toHaveLength(1);
      // `shown` is the state that sets the root back to 1: it must not come after the exit began
      expect(exited.slice(exited.indexOf('exit')), name).not.toContain('shown');
    }
  });

  it('the patched flash keys the artboard\'s opacity; enter and exit key another object (the root)', () => {
    const OPACITY = 18; // WorldTransformComponent.opacity
    const seen: { kind: string; props: Record<string, unknown> }[] = [];
    const add = RivFile.prototype.add;
    const spy = vi.spyOn(RivFile.prototype, 'add').mockImplementation(function (this: RivFile, kind, props) {
      seen.push({ kind, props: (props ?? {}) as Record<string, unknown> });
      return add.call(this, kind, props);
    });
    try { themeKit(BLUEPRINT, readFileSync(FONT)); } finally { spy.mockRestore(); }
    // opacity targets of each animation, per artboard
    const targets = new Map<string, Set<unknown>>();
    let anim = '';
    let object: unknown;
    let artboard = '';
    for (const o of seen) {
      if (o.kind === 'Artboard') artboard = String(o.props.name);
      else if (o.kind === 'LinearAnimation') anim = `${artboard}/${o.props.name}`;
      else if (o.kind === 'KeyedObject') object = o.props.objectId;
      else if (o.kind === 'KeyedProperty' && o.props.propertyKey === OPACITY) {
        targets.set(anim, (targets.get(anim) ?? new Set()).add(object));
      }
    }
    const patched = [...targets].filter(([k]) => k.endsWith('/patched'));
    expect(patched.length).toBeGreaterThan(10);
    for (const [key, ids] of patched) {
      const [ab] = key.split('/');
      const life = [...targets].filter(([k]) => k.startsWith(`${ab}/`) && /\/(enter\d*|exit)$/.test(k));
      expect(life.length, key).toBeGreaterThan(0);
      for (const [k, other] of life) expect([...ids].filter((id) => other.has(id)), `${key} vs ${k}`).toEqual([]);
    }
  });
});
