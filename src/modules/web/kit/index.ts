// Kit loader (SPEC §6.3): base + active kit, per-primitive artboard choice, Tokens, measure from metrics.json.
import type { File, RiveCanvas } from '@rive-app/webgl2-advanced';
import type { Kit, KitTokens, Primitive } from '../../../contracts';
import { createMeasure, type KitMetrics } from './measure';
import { pickArtboard, type Pick } from './select';

export { createMeasure, imageReady, type KitMetrics } from './measure';
export { pickArtboard, type Pick, type Source } from './select';

export interface KitSource { riv: Uint8Array; metrics?: KitMetrics }

export interface LoadedKit {
  kit: Kit;
  files: { base: File; active: File | null };
  /** Where a primitive is drawn from, or null: skip the node. */
  resolve(primitive: Primitive): (Pick & { file: File }) | null;
  /** Releases both files; call after the host is destroyed. */
  dispose(): void;
}

const DEFAULT_TOKENS: KitTokens = { space: 8, radius: 4, textScale: 1, springStiffness: 200, springDamping: 20, enterStagger: 0.04 };

function artboardNames(file: File): Set<string> {
  const names = new Set<string>();
  for (let i = 0; i < file.artboardCount(); i++) {
    const ab = file.artboardByIndex(i);
    names.add(ab.name);
    ab.delete();
  }
  return names;
}

// Tokens merge per field: active kit, then base kit, then defaults.
// ponytail: values are read once at load; re-read on a token change if the host animates them.
function readTokens(...files: (File | null)[]): KitTokens {
  const out = { ...DEFAULT_TOKENS };
  const seen = new Set<keyof KitTokens>();
  for (const f of files) {
    const inst = f?.viewModelByName('Tokens')?.defaultInstance();
    if (!inst) continue;
    for (const k of Object.keys(out) as (keyof KitTokens)[]) {
      const v = seen.has(k) ? undefined : inst.number(k)?.value;
      if (v !== undefined) { out[k] = v; seen.add(k); }
    }
    inst.unref();
  }
  return out;
}

/** A user kit may carry unknown artboards and lack primitives: both are fine (nothing here throws on them). */
export async function loadKit(rive: RiveCanvas, base: KitSource, active?: KitSource): Promise<LoadedKit> {
  const metrics = active?.metrics ?? base.metrics;
  if (!metrics) throw new Error('kit loader: metrics.json is required for measure');
  const baseFile = await rive.load(base.riv);
  let activeFile: File | null = null;
  try {
    activeFile = active ? await rive.load(active.riv) : null;
  } catch (e) {
    baseFile.unref();
    throw e;
  }
  const names = { base: artboardNames(baseFile), active: activeFile ? artboardNames(activeFile) : new Set<string>() };
  return {
    kit: { tokens: readTokens(activeFile, baseFile), measure: createMeasure(metrics) },
    files: { base: baseFile, active: activeFile },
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
