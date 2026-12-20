// Телеметрия Query/Mutation в props узлов (b49.23): loading, refetching у узлов, читающих Query; mutationStatus у Button с @Run(Mutation).
import { parseExpression, split, tokenize, type ASTNode } from '@openuidev/lang-core';
import type { LibrarySpec } from '../../../contracts/index.js';
import { RESERVED } from '../runtime/library.js';

type Call = Extract<ASTNode, { k: 'Comp' }>;
/** Запросы и мутации, которые компонент читает сам: напрямую или через значения-statements; вложенные компоненты и ссылки на компоненты — их собственные. */
export type Deps = { q: Set<string>; m: Set<string> };

/** Прямые потомки узла любого вида: массивы и пары `Obj.entries` обходятся рекурсивно. */
const kids = (node: ASTNode, f: (n: ASTNode) => void): void => {
  const go = (v: unknown): void => {
    if (Array.isArray(v)) v.forEach(go);
    else if (v && typeof v === 'object' && 'k' in v) f(v as ASTNode);
  };
  Object.values(node).forEach(go);
};

/**
 * componentId → Deps для компонентов, которые читают Query/Mutation. id как у lang-core: корень statement — его имя, остальные `имя.n` в preorder.
 * ponytail: полный разбор текста на каждый вызов; зовётся только если в программе есть Query/Mutation; апгрейд — кеш по statement.
 */
export function dependencies(text: string, queries: string[], mutations: string[], schema: LibrarySpec['schema']): Map<string, Deps> {
  const out = new Map<string, Deps>(), q = new Set(queries), m = new Set(mutations);
  const isComp = (n: ASTNode): n is Call => n.k === 'Comp' && !RESERVED.has(n.name); // как isComponentCall в lang-core: считает и неизвестные компоненты
  const stmts = new Map<string, ASTNode>();
  for (const st of split(tokenize(text))) { try { stmts.set(st.id, parseExpression(st.tokens)); } catch { /* недописанный statement */ } }
  const scan = (node: ASTNode, into: Deps, seen: Set<string>, root: boolean): void => {
    if (!root && isComp(node)) return; // вложенный компонент считается отдельно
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
