// Kit loader (SPEC §6.3): base + active kit, per-primitive artboard choice, Tokens, measure from metrics.json.
import type { File, RiveCanvas } from '@rive-app/webgl2-advanced';
import { PRIMITIVES, type Kit, type KitTokens, type Primitive } from '../../../contracts';
import { createDrawable } from './glyphs';
import { createMeasure, createRunWidth, type KitMetrics } from './measure';
import { pickArtboard, type Pick } from './select';

export { createDrawable } from './glyphs';
export { createMeasure, createRunWidth, imageReady, type KitMetrics } from './measure';
export { pickArtboard, type Pick, type Source } from './select';

/** `<kit>.icons.json` (KIT.md): icon name -> glyph of the kit's icon font; an unknown name takes `neutral`. */
export interface KitIcons { neutral: string; names: Record<string, string> }

export interface KitSource { riv: Uint8Array; metrics?: KitMetrics; icons?: KitIcons }

export interface LoadedKit {
  kit: Kit;
  files: { base: File; active: File | null };
  /** Artboard names in each file (a user kit may carry names KIT.md does not know: they are never drawn). */
  artboards: { base: ReadonlySet<string>; active: ReadonlySet<string> };
  /** A string prop of `primitive` as the font that draws it can draw it (`glyphs.ts`): a primitive the user kit leaves
   * to the base kit gets the base kit's coverage. `kit.measure` measures the same string. */
  drawable(text: string, primitive: Primitive): string;
  /** The glyph the `Icon` artboard draws for an icon name (active kit's table, else base's; unknown name: neutral). */
  icon(name: string): string;
  /** Width in px of `text` on one line in a run style, spaces included (`measure.ts`): the Input caret's x. */
  runWidth(style: string, text: string, primitive: Primitive): number;
  /** Where a primitive is drawn from, or null: skip the node. */
  resolve(primitive: Primitive): (Pick & { file: File }) | null;
  /** Releases both files; call once no host draws with it (destroyed, or `setKit` to another kit). */
  dispose(): void;
}

const DEFAULT_TOKENS = { space: 8, radius: 4, textScale: 1, springStiffness: 200, springDamping: 20, enterStagger: 40 } satisfies KitTokens; // enterStagger in ms, as the kits carry it
const BACKDROPS = ['dots', 'grid', 'metal'] as const satisfies readonly NonNullable<KitTokens['backdrop']>[];

function artboardNames(file: File): Set<string> {
  const names = new Set<string>();
  for (let i = 0; i < file.artboardCount(); i++) {
    const ab = file.artboardByIndex(i);
    names.add(ab.name);
    ab.delete();
  }
  return names;
}

const pick = <T extends string>(v: string | undefined, of: readonly T[]) => (of as readonly string[]).includes(v ?? '') ? (v as T) : undefined;
const SLIDER_COLORS = ['track', 'fill', 'tick', 'knob', 'ink'] as const;
const SLIDER_SIZES = ['line', 'knobW', 'knobH'] as const;

// Tokens merge per field: active kit, then base kit, then defaults.
// ponytail: values are read once at load; re-read on a token change if the host animates them.
function readTokens(...files: (File | null)[]): KitTokens {
  const out: KitTokens = { ...DEFAULT_TOKENS };
  const seen = new Set<string>();
  for (const f of files) {
    const inst = f?.viewModelByName('Tokens')?.defaultInstance();
    if (!inst) continue;
    for (const k of Object.keys(DEFAULT_TOKENS) as (keyof typeof DEFAULT_TOKENS)[]) { // the number fields
      const v = seen.has(k) ? undefined : inst.number(k)?.value;
      if (v !== undefined) { out[k] = v; seen.add(k); }
    }
    // ADR-0021: the page under the canvas comes whole from the first file with `bg`: a user kit's own colour never gets
    // the base kit's pattern. ARGB as unsigned (the runtime gives a signed int).
    const bg = out.bg === undefined ? inst.color('bg')?.value : undefined;
    if (bg !== undefined) {
      out.bg = bg >>> 0;
      const ink = inst.color('backdropInk')?.value;
      if (ink !== undefined) out.backdropInk = ink >>> 0;
      const pattern = inst.enum('backdrop')?.value;
      const known = BACKDROPS.find((b) => b === pattern); // an unknown value: no pattern, the colour alone
      if (known) out.backdrop = known;
    }
    // ADR-0019: chart1…chart6 colours (ARGB); a kit with some of them but not all gets no palette from this file.
    if (!out.chart) {
      const c = Array.from({ length: 6 }, (_, i) => inst.color(`chart${i + 1}`)?.value);
      if (c.every((v) => v !== undefined)) out.chart = c.map((v) => v! >>> 0);
    }
    // ADR-0021 п.4: the chart style, string fields; a value the host does not know is no style.
    out.chartArea ??= pick(inst.string('chartArea')?.value, ['gradient', 'hatch'] as const);
    out.chartGrid ??= pick(inst.string('chartGrid')?.value, ['dashed', 'dotted'] as const);
    // ADR-0021 п.4 (x6j): the line width and phosphor glow, CSS px; zero, negative or absent: not the kit's
    for (const k of ['chartLine', 'chartGlow'] as const) {
      const v = inst.number(k)?.value;
      if (out[k] === undefined && v !== undefined && v > 0) out[k] = v;
    }
    // KIT.md Slider.bent: the bent Slider's look comes whole from the first file that has all of its fields.
    if (!out.slider) {
      const look = [...SLIDER_COLORS, ...SLIDER_SIZES].map((k, i) => {
        const name = `slider${k[0]!.toUpperCase()}${k.slice(1)}`;
        return [k, i < SLIDER_COLORS.length ? inst.color(name)?.value : inst.number(name)?.value] as const;
      });
      if (look.every(([, v]) => v !== undefined)) {
        out.slider = Object.fromEntries(look.map(([k, v], i) => [k, i < SLIDER_COLORS.length ? v! >>> 0 : v!])) as NonNullable<KitTokens['slider']>;
      }
    }
    inst.unref();
  }
  return out;
}

// The runtime resolves null for bytes that are not a .riv (and logs "Bad header").
async function open(rive: RiveCanvas, riv: Uint8Array): Promise<File> {
  const file = (await rive.load(riv)) as File | null;
  if (!file) throw new Error('not a .riv file');
  return file;
}

/** A user kit may carry unknown artboards and lack primitives: both are fine. Bytes that are not a .riv throw. */
export async function loadKit(rive: RiveCanvas, base: KitSource, active?: KitSource): Promise<LoadedKit> {
  const metrics = active?.metrics ?? base.metrics;
  if (!metrics) throw new Error('kit loader: metrics.json is required for measure');
  const baseFile = await open(rive, base.riv);
  let activeFile: File | null = null;
  try {
    activeFile = active ? await open(rive, active.riv) : null;
  } catch (e) {
    baseFile.unref();
    throw e;
  }
  const icons = active?.icons ?? base.icons ?? { neutral: '', names: {} };
  const names = { base: artboardNames(baseFile), active: activeFile ? artboardNames(activeFile) : new Set<string>() };
  // One metrics file per source: the user kit's for what it draws, the base kit's for what it leaves to the base.
  const baseMetrics = base.metrics ?? metrics;
  const per = (m: KitMetrics) => ({ drawable: createDrawable(m.advances), runWidth: createRunWidth(m), measure: createMeasure(m) });
  const own = per(metrics);
  const baseOwn = baseMetrics === metrics ? own : per(baseMetrics);
  const via = (primitive: Primitive) => (pickArtboard(primitive, names.active, names.base)?.source === 'active' ? own : baseOwn);
  // Core measures a primitive other than Text in a style named after it (measure.ts).
  const measure: Kit['measure'] = (style, text, maxWidth) =>
    ((PRIMITIVES as readonly string[]).includes(style) ? via(style as Primitive) : own).measure(style, text, maxWidth);
  return {
    kit: { tokens: readTokens(activeFile, baseFile), measure },
    files: { base: baseFile, active: activeFile },
    artboards: names,
    drawable: (text, primitive) => via(primitive).drawable(text),
    runWidth: (style, text, primitive) => via(primitive).runWidth(style, text),
    icon: (name) => (icons.names[name] ?? icons.neutral),
    resolve(primitive) {
      const p = pickArtboard(primitive, names.active, names.base);
      return p && { ...p, file: p.source === 'active' ? activeFile! : baseFile };
    },
    dispose() {
      activeFile?.unref();
      baseFile.unref();
    },
  };
}
