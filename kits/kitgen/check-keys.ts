// Checks `defs` (riv.ts) against rive-runtime's headers: type keys, property keys and field types from the generated
// ones, the artboard slot rule from the claimsArtboardSlot overrides. Run after bumping @rive-app/webgl2-advanced,
// on the rive-runtime commit it builds (README.md):
//   node kits/kitgen/check-keys.ts <rive-runtime checkout>
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { defs } from './riv.ts';

/** `claims`: what the class's own `claimsArtboardSlot` override returns ('true', 'false' or an expression); unset =
 * inherited. */
export type Class = { typeKey?: number; parent: string; props: Map<string, { key: number; field?: string }>;
  claims?: string };

const FIELD: Record<string, string> = { Uint: 'uint', Id: 'uint', Double: 'double', String: 'string', Bytes: 'bytes',
  Bool: 'bool', Color: 'color', Int: 'int (zigzag, not written by riv.ts)' };

/**
 * Parses include/rive/generated/**\/*_base.hpp into class → type key, parent class, properties, and the other
 * include/rive headers into each class's `claimsArtboardSlot` override.
 */
export function readHeaders(runtime: string): Map<string, Class> {
  const classes = new Map<string, Class>();
  const overrides = new Map<string, string>();
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('_base.hpp')) parse(readFileSync(p, 'utf8'));
      else if (e.name.endsWith('.hpp')) parseOverrides(readFileSync(p, 'utf8'));
    }
  };
  // An override belongs to the last class declared before it in its header.
  const parseOverrides = (src: string) => {
    const decls = [...src.matchAll(/class (\w+)(?:\s+final)?\s*:\s*public/g)];
    for (const m of src.matchAll(/claimsArtboardSlot\([^)]*\)\s*const\s+override\s*\{\s*return ([^;]+);/g)) {
      const owner = decls.filter((d) => d.index < m.index).at(-1)?.[1];
      if (owner) overrides.set(owner, m[1]!.trim());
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
  walk(join(runtime, 'include/rive'));
  for (const [name, claims] of overrides) {
    const cls = classes.get(name);
    if (cls) cls.claims = claims;
  }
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
  for (const [kind, def] of Object.entries(defs) as [string, { type: number; props: Record<string, readonly [number, string]>;
    id?: string; resets?: readonly string[] }][]) {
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
    // The nearest claimsArtboardSlot override up the chain decides (Core's is false). In d729d2a3 Component,
    // KeyFrameInterpolator and UserInput (keyboard, gamepad, semantic inputs: not written) claim one; Artboard and
    // ScrollPhysics do not; script inputs decide per object (not written). An Artboard is slot 0 of the list it starts.
    const claims = ancestors.map((c) => classes.get(c)!.claims).find((x) => x !== undefined) ?? 'false';
    const slot = def.id === 'slot' && !def.resets?.includes('slot');
    if (claims !== String(slot)) {
      errors.push(`${kind}: ${{ true: 'claims', false: 'does not claim' }[claims] ?? `claims (${claims})`} an artboard slot`);
    }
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
