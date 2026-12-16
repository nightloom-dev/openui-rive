import Rive, { type File, type RiveCanvas, type ViewModel, type ViewModelProperty } from '@rive-app/webgl2-advanced';
import wasmUrl from '@rive-app/webgl2-advanced/rive.wasm?url';

export type { File, RiveCanvas };

let runtime: Promise<RiveCanvas> | undefined;
export const getRive = (): Promise<RiveCanvas> => (runtime ??= Rive({ locateFile: () => wasmUrl }));

const bytes = new Map<string, Uint8Array>();
export async function loadFile(name: string): Promise<{ rive: RiveCanvas; file: File; ms: number }> {
  const rive = await getRive();
  let buf = bytes.get(name);
  if (!buf) {
    buf = new Uint8Array(await (await fetch(new URL(`./assets/${name}`, import.meta.url))).arrayBuffer());
    bytes.set(name, buf);
  }
  const t = performance.now();
  const file = await rive.load(buf);
  return { rive, file, ms: performance.now() - t };
}

const props = (vm: ViewModel): ViewModelProperty[] => vm.getProperties();

// Structure of a .riv: artboards (with SMs, animations), view models (props, instances), enums (AC-0.5, kit-lint basis).
export async function describe(name: string) {
  const { file } = await loadFile(name);
  const artboards = [];
  for (let i = 0; i < file.artboardCount(); i++) {
    const ab = file.artboardByIndex(i);
    const sms = Array.from({ length: ab.stateMachineCount() }, (_, k) => ab.stateMachineByIndex(k).name);
    const vm = file.defaultArtboardViewModel(ab);
    artboards.push({
      name: ab.name,
      w: ab.width,
      h: ab.height,
      stateMachines: sms,
      animations: ab.animationCount(),
      viewModel: vm?.name ?? null,
    });
    ab.delete();
  }
  const viewModels = [];
  for (let i = 0; i < file.viewModelCount(); i++) {
    const vm = file.viewModelByIndex(i);
    viewModels.push({ name: vm.name, props: props(vm).map((p) => `${p.name}:${p.type}`), instances: vm.getInstanceNames() });
  }
  const enums = file.enums().map((e) => ({ name: e.name, values: e.values }));
  const globals = file.globalViewModelNames();
  file.unref();
  return { name, artboards, viewModels, enums, globals };
}
