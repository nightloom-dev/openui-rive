import type { ComponentFn, Ctx, El, Len, VNode } from '../types';

export const isEl = (x: unknown): x is El => typeof x === 'object' && x !== null && typeof (x as El).typeName === 'string';
export const obj = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
/** Normalize a prop value to an array: wrap single values, map undefined to empty array. */
export const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined ? [] : [v]);
/** Extract data elements matching `typeName` from a prop value, skipping everything else. */
export const elsOf = (v: unknown, typeName: string): El[] =>
  asArray(v).filter((x): x is El => typeof x === 'object' && x !== null && (x as El).typeName === typeName);
export const divider = (id: string): VNode => ({ id, primitive: 'Divider', props: { tone: 'neutral' }, style: { h: '1px' } });
/** Equal-width column text cell. */
export const cell = (id: string, style: string, text: string): VNode => ({ ...textLeaf(id, style, text), style: { grow: 1, w: 0 } });

/** Stable node key for a data element: prefers `componentId` (stable as forward refs resolve), falling back to index. */
export const keyOf = (e: El, i: number) => e.componentId ?? String(i);
/** Sibling-unique keys for an element list: duplicates get occurrence suffixes (`~2`) rather than positional indices so keys stay stable as forward refs resolve. */
export const keysOf = (els: El[]): string[] => {
  const seen = new Map<string, number>();
  return els.map((e, i) => {
    const k = keyOf(e, i), n = (seen.get(k) ?? 0) + 1;
    seen.set(k, n);
    return n > 1 ? `${k}~${n}` : k;
  });
};

/** Extract string prop; returns empty string for non-string or incomplete streaming values. */
export const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** Allowlist lookup: rejects partial streaming values (e.g. "cen") and prototype keys like "constructor". */
export const look = <T>(table: Record<string, T>, key: unknown): T | undefined =>
  typeof key === 'string' && Object.hasOwn(table, key) ? table[key] : undefined;

/** Text leaf: `props.text` goes to the scene, `text` drives layout measurement. */
export const textLeaf = (id: string, style: string, text: string): VNode =>
  ({ id, primitive: 'Text', props: { text, style, tone: 'neutral' }, text: { style, text } });

/** Click handler of the first Button with an action in DFS order (used for form submit on Enter). */
export const FORM = Symbol('form');
export const firstClick = (nodes: VNode[]): (() => void) | undefined => {
  for (const n of nodes) {
    if ((n as { [FORM]?: true })[FORM]) continue; // nested form owns its own submit button
    const c = n.primitive === 'Button' ? n.on?.click : undefined;
    if (c) return c;
    const d = n.children && firstClick(n.children);
    if (d) return d;
  }
};

/** Layout-only container without a primitive. */
export const column = (id: string, children: VNode[], gap: Len = 1): VNode => ({ id, style: { dir: 'column', gap }, children });
export const row = (id: string, children: VNode[], gap: Len = 1): VNode => ({ id, style: { dir: 'row', gap }, children });

const fallback = (name: string): VNode =>
  ({ id: '', primitive: 'Fallback', props: { text: name }, text: { style: 'Fallback', text: name } });

const MAX_EL_DEPTH = 200; // matches MAX_DEPTH in layout.ts: caps JS recursion stack while layout clamps VNode depth
let depth = 0;

/** Render an element to a VNode. Unknown components, thrown exceptions, and depth > MAX_EL_DEPTH render as Fallback without crashing; errors are reported via `ctx.report`. */
export function renderElement(el: El, ctx: Ctx, components: Record<string, ComponentFn>): VNode {
  const fn = Object.hasOwn(components, el.typeName) ? components[el.typeName] : undefined;
  let node: VNode;
  depth++;
  try {
    if (depth > MAX_EL_DEPTH) {
      ctx.report?.({ code: 'max-depth', message: 'nesting too deep: subtree replaced with Fallback' });
      node = fallback('nesting too deep');
    } else node = fn ? fn(el, ctx) : fallback(el.typeName);
  } catch (e) {
    ctx.report?.({ code: 'render-error', statementId: el.statementId ?? el.componentId?.split('.')[0], message: e instanceof Error ? e.message : typeof e === 'string' ? e : 'component threw' });
    node = fallback(el.typeName);
  } finally {
    depth--;
  }
  return { ...node, owner: el.componentId ?? el.statementId };
}
