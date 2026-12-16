// Checks `defs` (riv.ts) against rive-runtime's generated headers: type keys, property keys, field types and the
// artboard slot rule. Run after bumping @rive-app/webgl2-advanced, on the rive-runtime commit it builds (README.md):
//   node kits/kitgen/check-keys.ts <rive-runtime checkout>
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { defs } from './riv.ts';

export type Class = { typeKey?: number; parent: string; props: Map<string, { key: number; field?: string }> };

const FIELD: Record<string, string> = { Uint: 'uint', Id: 'uint', Double: 'double', String: 'string', Bytes: 'bytes',
  Bool: 'bool', Color: 'color', Int: 'int (zigzag, not written by riv.ts)' };

/** Parses include/rive/generated/**\/*_base.hpp into class → type key, parent class, properties. */
export function readHeaders(runtime: string): Map<string, Class> {
  const classes = new Map<string, Class>();
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('_base.hpp')) parse(readFileSync(p, 'utf8'));
    }
  };
  const parse = (src: string) => {
    const m = src.match(/class (\w+)Base\s*:\s*public (\w+)/);
    if (!m) return;
    const props = new Map<string, { key: number; field?: string }>();
    for (const [, name, key] of src.matchAll(/static const uint16_t (\w+)PropertyKey = (\d+);/g)) {
      const body = src.split(new RegExp(`case ${name}PropertyKey:`))[1];
      props.set(name!, { key: Number(key), field: FIELD[body?.match(/Core(\w+)Type::/)?.[1] ?? ''] });
    }
    const typeKey = src.match(/static const uint16_t typeKey = (\d+);/);
    classes.set(m[1]!, { typeKey: typeKey ? Number(typeKey[1]) : undefined, parent: m[2]!, props });
  };
  walk(join(runtime, 'include/rive/generated'));
  return classes;
}

/** Mismatches between `defs` and the headers; empty = the table is right for this runtime. */
export function checkDefs(classes: Map<string, Class>): string[] {
  const errors: string[] = [];
  const chain = (name: string) => {
    const out: string[] = [];
    for (let c: string | undefined = name; c && classes.has(c); c = classes.get(c)!.parent) out.push(c);
    return out;
  };
  for (const [kind, def] of Object.entries(defs) as [string, { type: number; props: Record<string, readonly [number, string]>; id?: string }][]) {
    const cls = classes.get(kind);
    if (!cls) {
      errors.push(`${kind}: no ${kind}Base in the headers`);
      continue;
    }
    if (cls.typeKey !== def.type) errors.push(`${kind}: typeKey ${def.type}, headers ${cls.typeKey}`);
    const ancestors = chain(kind);
    for (const [name, [key, field]] of Object.entries(def.props)) {
      const found = ancestors.map((c) => classes.get(c)!.props.get(name)).find(Boolean);
      if (!found) errors.push(`${kind}.${name}: not a property of ${ancestors.join(' > ')}`);
      else if (found.key !== key || found.field !== field) {
        errors.push(`${kind}.${name}: ${key} ${field}, headers ${found.key} ${found.field}`);
      }
    }
    // Core::claimsArtboardSlot: true for Component and KeyFrameInterpolator (script inputs are not written).
    const claims = ancestors.includes('Component') || ancestors.includes('KeyFrameInterpolator');
    if (claims !== (def.id === 'slot')) errors.push(`${kind}: ${claims ? 'claims' : 'does not claim'} an artboard slot`);
  }
  return errors;
}

if (import.meta.main) {
  const runtime = process.argv[2];
  if (!runtime) {
    console.error('usage: node kits/kitgen/check-keys.ts <rive-runtime checkout>');
    process.exit(2);
  }
  const errors = checkDefs(readHeaders(runtime));
  for (const e of errors) console.error(e);
  console.log(errors.length ? `${errors.length} mismatches` : `ok: ${Object.keys(defs).length} kinds match`);
  process.exit(errors.length ? 1 : 0);
}
