// Loads the generated Editorial kit in the real runtime; window.kit opens one artboard at a time the way a host does
// (its own SM and VM instance, rect set from outside) and reports frames (e2e ac-15-editorial).
import RiveCanvas from '@rive-app/webgl2-advanced';
import wasmUrl from '@rive-app/webgl2-advanced/rive.wasm?url';
import rivUrl from '../../../kits/editorial-wip.riv?url';
import { stage, type Frame } from './stage.ts';

const canvas = document.querySelector<HTMLCanvasElement>('#stage')!;
const frame = ({ painted, box, hash }: Frame) => ({ painted, box, hash });
const SETTLE = 30; // frames: longer than every kit animation (enter 24, switches 9)

async function main() {
  const rive = await RiveCanvas({ locateFile: () => wasmUrl });
  const file = await rive.load(new Uint8Array(await (await fetch(rivUrl)).arrayBuffer()));
  const names = Array.from({ length: file.artboardCount() }, (_, i) => file.artboardByIndex(i).name);

  function open(name: string, w: number, h: number) {
    const artboard = file.artboardByName(name);
    const smDef = artboard.stateMachineByName('SM');
    const sm = new rive.StateMachineInstance(smDef, artboard);
    const vm = file.defaultArtboardViewModel(artboard);
    const vmi = vm.defaultInstance();
    sm.bindViewModelInstance(vmi);
    const view = stage(rive, canvas, artboard, sm);
    artboard.width = w;
    artboard.height = h;
    const types = Object.fromEntries(vm.getProperties().map((p) => [p.name, p.type]));
    return {
      structure: { stateMachine: smDef.name, viewModel: vm.name, props: vm.getProperties() },
      settle: () => frame(view.step(SETTLE)),
      /** Sets a VM property the way the host does, by its type, then settles. */
      set(prop: string, value: string | number | boolean) {
        const t = types[prop];
        if (t === 'enumType') vmi.enum(prop).value = String(value);
        else if (t === 'string') vmi.string(prop).value = String(value);
        else if (t === 'number') vmi.number(prop).value = Number(value);
        else if (t === 'boolean') vmi.boolean(prop).value = Boolean(value);
        else throw new Error(`${name}.${prop}: ${t}`);
        return frame(view.step(SETTLE));
      },
      /** A VM property's current value (hover and pressed are written by the artboard's pointer listeners). */
      get(prop: string) {
        const t = types[prop];
        if (t === 'enumType') return vmi.enum(prop).value;
        if (t === 'string') return vmi.string(prop).value;
        if (t === 'number') return vmi.number(prop).value;
        if (t === 'boolean') return vmi.boolean(prop).value;
        throw new Error(`${name}.${prop}: ${t}`);
      },
      /** A pointer event at (x, y) in artboard coordinates, sent to the SM as a host does (SPEC §6.2), then settles. */
      pointer(event: 'pointerMove' | 'pointerDown' | 'pointerUp', x: number, y: number) {
        sm[event](x, y, 0);
        return frame(view.step(SETTLE));
      },
      fire(trigger: string, frames: number) {
        vmi.trigger(trigger).trigger();
        return frame(view.step(frames));
      },
      /** Sets a field of the global `Tokens` instance this SM reads. */
      token(field: string, value: number) {
        sm.globalViewModelInstance('Tokens')!.number(field).value = value;
        return frame(view.step(SETTLE));
      },
      resize(width: number) {
        artboard.width = width;
        return frame(view.step(SETTLE));
      },
      /** The artboard's laid out size (Text hugs its height). */
      size: () => ({ w: artboard.bounds.maxX - artboard.bounds.minX, h: artboard.bounds.maxY - artboard.bounds.minY }),
    };
  }

  return {
    names,
    enums: file.enums().map((e) => ({ name: e.name, values: e.values })),
    globals: file.globalViewModelNames(),
    tokens: (() => {
      const vm = file.viewModelByName('Tokens');
      return vm.getProperties().map((p) => p.name);
    })(),
    open,
  };
}

declare global {
  interface Window { kit: ReturnType<typeof main> }
}
window.kit = main();
