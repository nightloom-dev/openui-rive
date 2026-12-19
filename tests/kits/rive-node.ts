// The real Rive runtime (webgl2-advanced, wasm) in plain Node: no canvas, no WebGL, so nothing is drawn, but a file
// loads, a state machine runs, pointers go in and view model values come out.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

import type { RiveCanvas } from '@rive-app/webgl2-advanced';

type Rive = RiveCanvas;
type Handle = { delete?: () => void };

let runtime: Promise<Rive> | undefined;

/** The runtime, started once per process. */
export function riveNode(): Promise<Rive> {
  runtime ??= (async () => {
    const dir = createRequire(import.meta.url).resolve('@rive-app/webgl2-advanced/package.json').replace(/package\.json$/, '');
    const init = (await import(`${dir}webgl2_advanced.mjs`)).default;
    return init({ wasmBinary: readFileSync(`${dir}rive.wasm`) });
  })();
  return runtime;
}

/** Loads `bytes`, opens the artboard with its state machine `SM` (else the first) and its own view model instance. */
export async function openArtboard(rive: Rive, bytes: Uint8Array, artboardName: string) {
  const file = await rive.load(new Uint8Array(bytes));
  const ab = file.artboardByName(artboardName);
  if (!ab) throw new Error(`no artboard ${artboardName}`);
  let def = ab.stateMachineByIndex(0);
  for (let i = 0; i < ab.stateMachineCount(); i++) {
    const d = ab.stateMachineByIndex(i);
    if (d.name === 'SM') def = d;
  }
  const sm = new rive.StateMachineInstance(def, ab);
  const vm = file.defaultArtboardViewModel(ab);
  const vmi = vm.instance();
  sm.bindViewModelInstance(vmi);
  const step = (dt = 0.016) => {
    sm.advance(dt);
    ab.advance(dt);
  };
  step();
  const dispose = () => {
    for (const h of [vmi, vm, sm, ab, file] as Handle[]) h.delete?.();
  };
  return { file, ab, sm, vm, vmi, step, dispose };
}
