// kit-lint v0: checks a kit name manifest against kits/KIT.md.
// Reading the structure of a .riv is deferred until the S5 probe (AC-0.5); until then a kit `x.riv` is described by
// `x.manifest.json` next to it: { artboards: { Name: { vm, sm, props: { name: type } } }, tokens: { name: type } }.
// `type` is string | number | boolean | enum | image | trigger.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';

/** props: name → type (`enum(...)` reduced to `enum`); enums: name → values of each enum prop. */
export type Contract = Record<string, { props: Record<string, string>; enums: Record<string, string[]>; interactive: boolean }>;
export interface Manifest {
  artboards: Record<string, { vm?: string; sm?: string; props?: Record<string, string> }>;
  tokens?: Record<string, string>;
  stream?: Record<string, string>;
  /** Values of `Stream.phase`, when the manifest lists them. */
  streamPhases?: string[];
}

/** The global view model `Stream` (KIT.md): required by the base kit, optional elsewhere. */
export const STREAM_FIELDS: Record<string, string> = { phase: 'enum', tokenRate: 'number', stalledMs: 'number' };
/** Values of `Stream.phase` (KIT.md), in the order kitgen writes them. */
export const STREAM_PHASES = ['idle', 'streaming', 'stalled', 'settled', 'error'];
/** Values of the optional `Tokens.backdrop` (`KitTokens.backdrop`, ADR-0021), in the order kitgen writes them. */
export const BACKDROPS = ['dots', 'grid', 'metal'] as const;
/** Stream telemetry props of artboards, Surface's `pulse` and Slider's `bent`: optional (a kit without them is valid), but
 *  typed when present. */
const TELEMETRY: Record<string, string> = { patched: 'trigger', reveal: 'number', pulse: 'trigger', bent: 'boolean' };
/** The bent Slider's look (KIT.md `Slider.bent`, `KitTokens.slider`): optional Tokens fields `slider<Key>`, all or none. */
export const SLIDER_TOKENS = { track: 'color', fill: 'color', tick: 'color', knob: 'color', ink: 'color', line: 'number',
  knobW: 'number', knobH: 'number' } as const;
export const sliderToken = (key: string) => `slider${key[0]!.toUpperCase()}${key.slice(1)}`;
export const TOKEN_FIELDS = ['space', 'radius', 'textScale', 'springStiffness', 'springDamping', 'enterStagger'];
const OPTIONAL_ARTBOARDS = ['Backdrop', 'Overlay'];

// ponytail: enum values are not checked (only the type `enum`); value checks come after the S5 probe reads real .riv files.
const BASE_KIT = 'blueprint.riv';
const kitsDir = new URL('.', import.meta.url);

/** The base Blueprint kit is linted in full mode, picked by file name. */
export const isFullKit = (file: string): boolean => basename(file) === BASE_KIT;

/** OpenUI library component names (`components` keys of spec/openui-library.json); artboards may be named after them. */
const readLibrary = (): string[] =>
  Object.keys((JSON.parse(readFileSync(fileURLToPath(new URL('../spec/openui-library.json', import.meta.url)), 'utf8')) as { components: object }).components);

const kitMdUrl = new URL('./KIT.md', import.meta.url);

/** Parses the "Primitives" table of KIT.md, or another section with the same table (`Optional artboards`). */
export function parseKitMd(md: string, heading = 'Primitives'): Contract {
  const out: Contract = {};
  const section = md.split(new RegExp(`^## ${heading}$`, 'm'))[1]?.split(/^## /m)[0] ?? '';
  for (const line of section.split('\n')) {
    const cells = line.split('|').map((c) => c.trim());
    if (cells.length !== 5 || cells[1] === 'Artboard' || !/^[A-Z]\w*$/.test(cells[1] ?? '')) continue;
    const props: Record<string, string> = {};
    const enums: Record<string, string[]> = {};
    // split on commas outside parentheses (enum lists)
    for (const p of (cells[2] ?? '').split(/,(?![^(]*\))/)) {
      const [name, type] = p.trim().split(':');
      if (!name || !type) continue;
      props[name] = type.replace(/\(.*\)/, '');
      const values = type.match(/^enum\((.*)\)$/)?.[1];
      if (values) enums[name] = values.split(',');
    }
    out[cells[1] as string] = { props, enums, interactive: cells[3] === 'yes' };
  }
  return out;
}

/** The "Optional artboards" table of KIT.md (`Icon`): checked like a primitive when the kit has it, never required. */
export const readOptional = (): Contract => parseKitMd(readFileSync(kitMdUrl, 'utf8'), 'Optional artboards');

/** Returns error strings; `full` demands every primitive and Tokens (the base Blueprint kit). */
export function lintManifest(m: Manifest, contract: Contract, full: boolean, library: string[] = readLibrary(),
  optional: Contract = readOptional()): string[] {
  const errors: string[] = [];
  if (typeof m?.artboards !== 'object' || m.artboards === null) return ['malformed manifest: "artboards" object is required'];
  for (const [name, spec] of [...Object.entries(contract), ...Object.entries(optional)]) {
    const ab = m.artboards[name];
    if (!ab) {
      if (full && name in contract) errors.push(`missing artboard ${name}`);
      continue;
    }
    if (ab.vm !== `${name}VM`) errors.push(`artboard ${name}: view model must be ${name}VM, found ${ab.vm ?? 'none'}`);
    if (ab.sm !== 'SM') errors.push(`artboard ${name}: state machine must be SM, found ${ab.sm ?? 'none'}`);
    for (const [prop, type] of Object.entries(TELEMETRY)) {
      const found = ab.props?.[prop];
      if (found !== undefined && found !== type) errors.push(`artboard ${name}: property ${prop} must be ${type}, found ${found}`);
    }
    const expected: Record<string, string> = { ...spec.props, enter: 'trigger', exit: 'trigger' };
    if (spec.interactive) for (const b of ['hover', 'pressed', 'focused', 'disabled']) expected[b] = 'boolean';
    for (const [prop, type] of Object.entries(expected)) {
      const found = ab.props?.[prop];
      if (found === undefined) errors.push(`artboard ${name}: missing property ${prop} (${type})`);
      else if (found !== type) errors.push(`artboard ${name}: property ${prop} must be ${type}, found ${found}`);
    }
  }
  for (const name of Object.keys(m.artboards)) {
    if (!(name in contract) && !(name in optional) && !OPTIONAL_ARTBOARDS.includes(name) && !library.includes(name)) {
      errors.push(`unknown artboard ${name} (not a primitive or an OpenUI library component)`);
    }
  }
  if (full) {
    for (const f of TOKEN_FIELDS) {
      if (m.tokens?.[f] !== 'number') errors.push(`Tokens: missing number field ${f}`);
    }
  }
  // ADR-0019: chart1…chart6 are colors, all six or none (the host takes the palette only when it is complete).
  const chartFields = Object.keys(m.tokens ?? {}).filter((f) => /^chart\d+$/.test(f));
  for (const f of chartFields) if (m.tokens?.[f] !== 'color') errors.push(`Tokens: ${f} must be color, found ${m.tokens?.[f]}`);
  if (chartFields.length > 0 && !([1, 2, 3, 4, 5, 6].every((i) => `chart${i}` in (m.tokens ?? {})) && chartFields.length === 6)) {
    errors.push('Tokens: chart colors must be all of chart1…chart6 or none');
  }
  const slider = Object.entries(SLIDER_TOKENS).map(([k, type]) => [sliderToken(k), type] as const);
  const sliderFields = slider.filter(([f]) => f in (m.tokens ?? {}));
  for (const [f, type] of sliderFields) if (m.tokens?.[f] !== type) errors.push(`Tokens: ${f} must be ${type}, found ${m.tokens?.[f]}`);
  if (sliderFields.length > 0 && sliderFields.length < slider.length) {
    errors.push(`Tokens: slider fields must be all of ${slider.map(([f]) => f).join(', ')} or none`);
  }
  for (const [f, found] of Object.entries(m.stream ?? {})) {
    if (STREAM_FIELDS[f] && STREAM_FIELDS[f] !== found) errors.push(`Stream: field ${f} must be ${STREAM_FIELDS[f]}, found ${found}`);
  }
  if (m.streamPhases && m.streamPhases.join() !== STREAM_PHASES.join()) {
    errors.push(`Stream: phase values must be ${STREAM_PHASES.join(', ')}, found ${m.streamPhases.join(', ')}`);
  }
  if (full) {
    for (const [f, type] of Object.entries(STREAM_FIELDS)) {
      if (m.stream?.[f] !== type) errors.push(`Stream: missing ${type} field ${f}`);
    }
  }
  return errors;
}

// Russian Cyrillic with Ё/ё (kitgen/metrics.ts keeps it out of REQUIRED; this file stands alone, so no import).
const CYRILLIC = [[0x401, 0x401], [0x410, 0x44f], [0x451, 0x451]] as const;

/** True when the kit's metrics file lists all of Russian Cyrillic (a kit without metrics is not judged). */
export function hasCyrillic(metricsPath: string): boolean {
  if (!existsSync(metricsPath)) return true;
  const { advances } = JSON.parse(readFileSync(metricsPath, 'utf8')) as { advances: Record<string, number> };
  return CYRILLIC.every(([from, to]) => Array.from({ length: to - from + 1 }, (_, i) => String.fromCodePoint(from + i)).every((c) => c in advances));
}

// Usage: kit-lint [--full] [kit.riv | manifest.json]...   (no args = every kits/*.riv; blueprint.riv or --full = all 21 primitives and Tokens)
function main(args: string[]): number {
  const forceFull = args.includes('--full');
  let files = args.filter((a) => a !== '--full');
  if (files.length === 0) files = readdirSync(kitsDir).filter((f) => f.endsWith('.riv')).map((f) => fileURLToPath(new URL(f, kitsDir)));
  if (files.length === 0) {
    console.log('kit-lint: no kits/*.riv, nothing to check');
    return 0;
  }
  const contract = parseKitMd(readFileSync(kitMdUrl, 'utf8'));
  const library = readLibrary();
  let bad = 0;
  for (const f of files) {
    const path = f.endsWith('.riv') ? f.replace(/\.riv$/, '.manifest.json') : f;
    if (!existsSync(path)) {
      console.error(`${f}: no manifest at ${path}`);
      bad++;
      continue;
    }
    let manifest: Manifest;
    try {
      manifest = JSON.parse(readFileSync(path, 'utf8')) as Manifest;
    } catch {
      console.error(`${f}: invalid JSON`);
      bad++;
      continue;
    }
    const errors = lintManifest(manifest, contract, forceFull || isFullKit(f), library);
    for (const e of errors) console.error(`${f}: ${e}`);
    if (errors.length) bad++;
    else console.log(`${f}: ok`);
    if (!errors.length && !hasCyrillic(path.replace(/\.manifest\.json$/, '.metrics.json'))) {
      console.warn(`${f}: warning: the font has no Russian Cyrillic, Russian text draws as boxes (optional, ADR-0016)`);
    }
  }
  return bad ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)));
