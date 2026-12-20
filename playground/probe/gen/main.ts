// Loads the generated button.riv in the real runtime and reports what it sees (window.gen, read by e2e).
import RiveCanvas from '@rive-app/webgl2-advanced';
import wasmUrl from '@rive-app/webgl2-advanced/rive.wasm?url';
import rivUrl from './button.riv?url';
import { stage } from './stage.ts';

/** edge: '#rrggbb' at EDGE, inside the background's left edge at both sizes. */
type Frame = { painted: number; hash: number; edge: string };
const EDGE = { x: 102, y: 60 };

const canvas = document.querySelector<HTMLCanvasElement>('#stage')!;

async function main() {
  const rive = await RiveCanvas({ locateFile: () => wasmUrl });
  const file = await rive.load(new Uint8Array(await (await fetch(rivUrl)).arrayBuffer()));
  const artboard = file.artboardByName('Button');
  const smDef = artboard.stateMachineByName('SM');
  const sm = new rive.StateMachineInstance(smDef, artboard);
  const vm = file.defaultArtboardViewModel(artboard);
  const vmi = vm.defaultInstance();
  sm.bindViewModelInstance(vmi);
  const tokens = sm.globalViewModelInstance('Tokens');

  const view = stage(rive, canvas, artboard, sm);
  function step(frames: number): Frame {
    const { painted, hash, px } = view.step(frames);
    const e = 4 * (EDGE.y * canvas.width + EDGE.x);
    const edge = `#${[px[e]!, px[e + 1]!, px[e + 2]!].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
    return { painted, hash, edge };
  }
  const settle = () => step(60);

  return {
    structure: {
      artboard: artboard.name,
      stateMachine: smDef.name,
      viewModel: vm.name,
      vmProperties: vm.getProperties(),
      enums: file.enums().map((e) => ({ name: e.name, values: e.values })),
      globals: file.globalViewModelNames(),
      tokens: tokens ? tokens.number('radius').value : null,
    },
    first: settle(),
    // Fit.layout: the host sizes the artboard to its rect and the Layouts reflow.
    resize(w: number, h: number) {
      artboard.width = w;
      artboard.height = h;
      return settle();
    },
    setHover(v: boolean) {
      vmi.boolean('hover').value = v;
      return settle();
    },
    hover: () => vmi.boolean('hover').value,
    setLabel(v: string) {
      vmi.string('label').value = v;
      return settle();
    },
    setVariant(v: string) {
      vmi.enum('variant').value = v;
      return vmi.enum('variant').value;
    },
    setRadius(v: number) {
      tokens!.number('radius').value = v;
      return settle();
    },
    fireEnter(frames: number) {
      vmi.trigger('enter').trigger();
      return step(frames);
    },
    settle,
    pointerMove(x: number, y: number) {
      sm.pointerMove(x, y, 0);
      return settle();
    },
  };
}

declare global {
  interface Window { gen: ReturnType<typeof main> }
}
window.gen = main();
