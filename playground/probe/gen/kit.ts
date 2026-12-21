// Loads a generated kit in the real runtime: window.kit is kits/atelier.riv, window.loadKit(name) kits/<name>.riv.
// A kit opens one artboard at a time the way a host does (its own SM and VM instance, rect set from outside) and
// reports frames (e2e ac-15-kitgen, ac-15-themes).
import RiveCanvas from '@rive-app/webgl2-advanced';
import wasmUrl from '@rive-app/webgl2-advanced/rive.wasm?url';
import { stage, type Frame } from './stage.ts';

/** Kit name (kits/<name>.riv) → its URL. */
const rivUrls = Object.fromEntries(Object.entries(import.meta.glob<string>('../../../kits/*.riv',
  { query: '?url', import: 'default', eager: true })).map(([file, url]) => [file.replace(/^.*\/|\.riv$/g, ''), url]));
const runtime = RiveCanvas({ locateFile: () => wasmUrl });

const canvas = document.querySelector<HTMLCanvasElement>('#stage')!;
const frame = ({ painted, box, hash }: Frame) => ({ painted, box, hash });
// Frames to settle: longer than every kit animation but the Ghost pulse (switches up to 15; enter up to 30, after the 6
// frames the tests draw with the trigger); Number gets more: its count-up (up to 36), and Atelier's enter (the digits
// land with the count-up and cool to ink 0.7 s later: 78).
const settleFrames = (artboard: string) => (artboard === 'Number' ? 90 : 30);

async function load(kit: string) {
  const rive = await runtime;
  const url = rivUrls[kit];
  if (!url) throw new Error(`no kits/${kit}.riv`);
  const file = await rive.load(new Uint8Array(await (await fetch(url)).arrayBuffer()));
  const names = Array.from({ length: file.artboardCount() }, (_, i) => file.artboardByIndex(i).name);

  function open(name: string, w: number, h: number) {
    const SETTLE = settleFrames(name);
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
    let last: Frame | undefined;
    const draw = (frames: number) => frame((last = view.step(frames)));
    return {
      structure: { stateMachine: smDef.name, viewModel: vm.name, props: vm.getProperties() },
      settle: () => draw(SETTLE),
      /** Sets a VM property the way the host does, by its type, then draws `frames` frames (settles by default). */
      set(prop: string, value: string | number | boolean, frames = SETTLE) {
        const t = types[prop];
        if (t === 'enumType') vmi.enum(prop).value = String(value);
        else if (t === 'string') vmi.string(prop).value = String(value);
        else if (t === 'number') vmi.number(prop).value = Number(value);
        else if (t === 'boolean') vmi.boolean(prop).value = Boolean(value);
        else throw new Error(`${name}.${prop}: ${t}`);
        return draw(frames);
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
        return draw(SETTLE);
      },
      /** `frames` more frames, nothing set. */
      step: draw,
      /** The RGBA data of the last frame drawn. */
      pixels: () => last!.px,
      /** [r, g, b, a] at canvas pixel (x, y) of the last frame drawn. */
      pixel: (x: number, y: number) => Array.from(last!.px.subarray((y * canvas.width + x) * 4, (y * canvas.width + x) * 4 + 4)),
      /** Sets the VM image `prop` to a w × h PNG, left half `left`, right half `right` (CSS colors), or clears it with
       * null; settles once the browser has decoded it. */
      async image(prop: string, picture: { w: number; h: number; left: string; right: string } | null) {
        if (!picture) {
          vmi.image(prop).value(null);
          return draw(SETTLE);
        }
        const c = document.createElement('canvas');
        [c.width, c.height] = [picture.w, picture.h];
        const g = c.getContext('2d')!;
        g.fillStyle = picture.left;
        g.fillRect(0, 0, picture.w / 2, picture.h);
        g.fillStyle = picture.right;
        g.fillRect(picture.w / 2, 0, picture.w / 2, picture.h);
        const blob = await new Promise<Blob>((done) => c.toBlob((b) => done(b!), 'image/png'));
        const bytes = new Uint8Array(await blob.arrayBuffer());
        await new Promise<void>((done, fail) => rive.decodeImage(bytes, (img) => vmi.image(prop).value(img as never),
          null, (ok) => (ok ? done() : fail(new Error('not an image')))));
        return draw(SETTLE);
      },
      fire(trigger: string, frames: number) {
        vmi.trigger(trigger).trigger();
        return draw(frames);
      },
      /** Sets a field of the global `Tokens` instance this SM reads. */
      token(field: string, value: number) {
        sm.globalViewModelInstance('Tokens')!.number(field).value = value;
        return draw(SETTLE);
      },
      resize(width: number) {
        artboard.width = width;
        return draw(SETTLE);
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
    /** The default values of the numeric Tokens fields (not the chart1… colors, not the chartArea/chartGrid strings). */
    tokenValues: (() => {
      const vmi = file.viewModelByName('Tokens').defaultInstance();
      return Object.fromEntries(vmi.getProperties().filter((p) => String(p.type) === 'number').map((p) => [p.name, vmi.number(p.name).value]));
    })(),
    open,
  };
}

declare global {
  interface Window { kit: ReturnType<typeof load>; loadKit: typeof load }
}
window.kit = load('atelier');
window.loadKit = load;
