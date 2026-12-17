// Query/Mutation telemetry in node props: `loading`/`refetching` on nodes reading a Query; `mutationStatus` on Buttons running a Mutation.
import { parseExpression, split, tokenize, type ASTNode } from '@openuidev/lang-core';
import { RESERVED } from '../runtime/library.js';

type Call = Extract<ASTNode, { k: 'Comp' }>;
/** Queries and mutations read directly by a component (or via value statements); nested components track their own dependencies. */
export type Deps = { q: Set<string>; m: Set<string> };

/** Direct child AST nodes of any node kind, walking arrays and `Obj.entries` recursively. */
const kids = (node: ASTNode, f: (n: ASTNode) => void): void => {
  const go = (v: unknown): void => {
    if (Array.isArray(v)) v.forEach(go);
    else if (v && typeof v === 'object' && 'k' in v) f(v as ASTNode);
  };
  Object.values(node).forEach(go);
};

/**
 * Maps `componentId -> Deps` for components reading any Query or Mutation.
 * IDs match lang-core numbering: statement root uses its statement ID, nested calls use `id.n` in preorder.
 * Parses the program text when called (only invoked if the program declares at least one Query or Mutation).
 */
export function dependencies(text: string, queries: string[], mutations: string[]): Map<string, Deps> {
  const out = new Map<string, Deps>(), q = new Set(queries), m = new Set(mutations);
  const isComp = (n: ASTNode): n is Call => n.k === 'Comp' && !n.fn && !RESERVED.has(n.name); // matches lang-core isComponentCall: unknown components count, @Fn(...) calls do not
  const stmts = new Map<string, ASTNode>();
  for (const st of split(tokenize(text))) { try { stmts.set(st.id, parseExpression(st.tokens)); } catch { /* incomplete statement */ } }
  const scan = (node: ASTNode, into: Deps, seen: Set<string>, root: boolean): void => {
    if (!root && isComp(node)) return; // nested component is tracked separately
    if (node.k === 'Ref') {
      if (q.has(node.n)) into.q.add(node.n);
      else if (m.has(node.n)) into.m.add(node.n);
      else if (!seen.has(node.n) && stmts.has(node.n) && !isComp(stmts.get(node.n)!)) { seen.add(node.n); scan(stmts.get(node.n)!, into, seen, false); }
      return;
    }
    kids(node, (c) => scan(c, into, seen, false));
  };
  for (const [id, top] of stmts) {
    if (q.has(id) || m.has(id)) continue;
    let n = 0;
    const walk = (node: ASTNode): void => {
      if (isComp(node)) {
        const into: Deps = { q: new Set(), m: new Set() };
        kids(node, (c) => scan(c, into, new Set([id]), false));
        if (into.q.size || into.m.size) out.set(node === top ? id : `${id}.${n}`, into);
        if (node !== top) n++;
      }
      kids(node, walk);
    };
    walk(top);
  }
  return out;
}
